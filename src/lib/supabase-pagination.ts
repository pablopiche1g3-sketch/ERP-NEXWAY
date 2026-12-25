import { supabase } from '@/supabase/client';

export interface FetchAllRowsOptions {
  orderBy?: string;
  ascending?: boolean;
  pageSize?: number;
  maxPages?: number;
  eq?: Record<string, string | number | boolean>;
  gt?: { column: string; value: number };
}

/**
 * Descarga todas las filas de una tabla de Supabase paginando con .range()
 * para evitar el tope silencioso de 1,000 filas de PostgREST.
 */
export async function fetchAllSupabaseRows<T = any>(
  table: string,
  columns = '*',
  options: FetchAllRowsOptions = {}
): Promise<T[]> {
  const pageSize = Math.min(1000, Math.max(100, options.pageSize ?? 1000));
  const maxPages = options.maxPages ?? 50; // Hasta 50,000 filas por defecto
  const allRows: T[] = [];

  for (let page = 0; page < maxPages; page++) {
    const from = page * pageSize;
    const to = from + pageSize - 1;

    let query: any = supabase.from(table).select(columns).range(from, to);

    if (options.eq) {
      for (const [col, val] of Object.entries(options.eq)) {
        query = query.eq(col, val);
      }
    }
    if (options.gt) {
      query = query.gt(options.gt.column, options.gt.value);
    }
    if (options.orderBy) {
      query = query.order(options.orderBy, { ascending: options.ascending ?? true });
    }

    let { data, error } = await query;

    if (error && /JWT expired/i.test(error.message || '')) {
      try {
        await supabase.auth.refreshSession();
        const retry = await query;
        data = retry.data;
        error = retry.error;
      } catch {
        // ignore refresh error
      }
    }

    if (error) {
      console.warn(`[fetchAllSupabaseRows] Error leyendo ${table} (página ${page + 1}):`, error.message);
      break;
    }

    if (Array.isArray(data) && data.length > 0) {
      allRows.push(...(data as T[]));
    }

    if (!Array.isArray(data) || data.length < pageSize) {
      break;
    }
  }

  return allRows;
}
