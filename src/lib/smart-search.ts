/**
 * Motor unificado de búsqueda inteligente por coincidencia para ERP-NEXWAY.
 * - Normaliza acentos y mayúsculas.
 * - Soporta coincidencia exacta por código/SKU (prioridad máxima) y búsqueda multi-palabra en cualquier orden.
 * - Pensado para modo bajo demanda: sin texto no despliega tablas ni listas automáticamente.
 */

export function normalizeSearchText(value: unknown): string {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeSearchQuery(query: string): string[] {
  const norm = normalizeSearchText(query);
  if (!norm) return [];
  return norm.split(' ').filter(Boolean);
}

/**
 * Calcula un puntaje de relevancia (> 0 si coincide, 0 si no coincide).
 * Prioriza coincidencia exacta de código/SKU, luego prefijo de código/nombre,
 * luego coincidencia multi-palabra en todos los tokens.
 */
export function scoreSmartMatch(
  query: string,
  primaryCode: unknown,
  primaryName: unknown,
  extraFields: unknown[] = []
): number {
  const normQuery = normalizeSearchText(query);
  if (!normQuery) return 0;

  const code = normalizeSearchText(primaryCode);
  const name = normalizeSearchText(primaryName);
  const extras = extraFields.map(normalizeSearchText).filter(Boolean);
  const haystack = [code, name, ...extras].join(' ');

  if (!haystack) return 0;

  // Coincidencia exacta de código
  if (code && code === normQuery) return 1000;
  // Prefijo exacto de código
  if (code && code.startsWith(normQuery)) return 800;
  // Código contiene la consulta completa
  if (code && code.includes(normQuery)) return 650;
  // Nombre exacto o prefijo
  if (name && name === normQuery) return 600;
  if (name && name.startsWith(normQuery)) return 500;

  // Multi-palabra: TODAS las palabras deben aparecer en el registro
  const tokens = normQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return 0;
  const allMatch = tokens.every((tok) => haystack.includes(tok));
  if (!allMatch) return 0;

  let score = 300;
  if (name.includes(normQuery)) score += 120;
  if (tokens.every((tok) => name.includes(tok))) score += 60;
  if (tokens.some((tok) => code.includes(tok))) score += 40;
  return score;
}

/**
 * Filtra y ordena un arreglo de registros por relevancia usando `scoreSmartMatch`.
 * Si `query` está vacío: devuelve `[]` salvo que `allowEmpty` sea `true`.
 */
export function smartFilterAndSort<T>(
  items: T[],
  query: string,
  extractors: {
    code?: (item: T) => unknown;
    name: (item: T) => unknown;
    extra?: (item: T) => unknown[];
  },
  options?: { allowEmpty?: boolean; limit?: number }
): T[] {
  const norm = normalizeSearchText(query);
  if (!norm) {
    if (!options?.allowEmpty) return [];
    return options?.limit ? items.slice(0, options.limit) : items;
  }

  const scored: Array<{ item: T; score: number }> = [];
  for (const item of items) {
    const score = scoreSmartMatch(
      norm,
      extractors.code ? extractors.code(item) : '',
      extractors.name(item),
      extractors.extra ? extractors.extra(item) : []
    );
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const result = scored.map((s) => s.item);
  return options?.limit ? result.slice(0, options.limit) : result;
}
