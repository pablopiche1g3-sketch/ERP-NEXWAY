import { supabase } from '@/supabase/client';

export interface JournalLineItem {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
}

export interface PostDoubleEntryParams {
  description: string;
  amount: number;
  type?: 'Avanzado' | 'Ingreso' | 'Egreso';
  branchId?: string | null;
  costCenterId?: string | null;
  reversesJournalId?: string | null;
  lines: JournalLineItem[];
  createdAt?: string;
}

/**
 * Inserta de manera atómica y compatible una partida contable de doble entrada (Libro Diario y sus líneas).
 * Guarda en `journal` con su tipo 'Avanzado', amount y description,
 * y luego en `journal_lines` con cada una de las cuentas involucradas.
 */
export async function postDoubleEntryJournal(params: PostDoubleEntryParams) {
  const {
    description,
    amount,
    type = 'Avanzado',
    branchId = null,
    costCenterId = null,
    reversesJournalId = null,
    lines,
    createdAt
  } = params;

  try {
    // 1. Validación estricta de Partida Doble (Debe === Haber)
    if (Array.isArray(lines) && lines.length > 0) {
      let totalDebit = 0;
      let totalCredit = 0;
      for (const l of lines) {
        const d = Number(l.debit || 0);
        const c = Number(l.credit || 0);
        if (d < 0 || c < 0) {
          return {
            success: false,
            error: new Error('Las líneas contables no pueden contener montos negativos.'),
          };
        }
        totalDebit += d;
        totalCredit += c;
      }
      if (Math.abs(totalDebit - totalCredit) > 0.02) {
        return {
          success: false,
          error: new Error(
            `Partida descuadrada bloqueada: Debe ($${totalDebit.toFixed(2)}) ≠ Haber ($${totalCredit.toFixed(2)}).`
          ),
        };
      }
    }

    // 2. Validar bloqueo de período contable cerrado
    try {
      const targetDate = createdAt ? new Date(createdAt) : new Date();
      if (!Number.isNaN(targetDate.getTime())) {
        const periodKey = `${targetDate.getFullYear()}-${String(targetDate.getMonth() + 1).padStart(2, '0')}`;
        const { data: closedCfg } = await supabase
          .from('system_config')
          .select('value')
          .eq('key', 'accounting_closed_periods')
          .maybeSingle();
        const closedMap =
          closedCfg?.value && typeof closedCfg.value === 'object' ? (closedCfg.value as Record<string, any>) : {};
        if (Boolean(closedMap[periodKey])) {
          return {
            success: false,
            error: new Error(`El período contable ${periodKey} está cerrado y bloqueado contra nuevos asientos.`),
          };
        }
      }
    } catch {
      // Si no se puede leer system_config, no bloquear flujo operativo
    }

    // 2.5 Intentar ejecución atómica en Postgres vía RPC (con respaldo retrocompatible si el cliente tiene firma previa)
    try {
      const mappedLines = (lines || []).map((l) => ({
        account_code: l.account_code,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
      }));
      let { data: rpcData, error: rpcErr } = await supabase.rpc('fn_post_double_entry_atomic', {
        p_description: description,
        p_amount: amount,
        p_type: type,
        p_branch_id: branchId || null,
        p_lines: mappedLines,
        p_created_at: createdAt || new Date().toISOString(),
        p_cost_center_id: costCenterId || null,
        p_reverses_journal_id: reversesJournalId || null,
      });
      if (rpcErr && /could not find the function|function .* does not exist/i.test(rpcErr.message || '')) {
        const legacyRpc = await supabase.rpc('fn_post_double_entry_atomic', {
          p_description: description,
          p_amount: amount,
          p_type: type,
          p_branch_id: branchId || null,
          p_lines: mappedLines,
          p_created_at: createdAt || new Date().toISOString(),
        });
        rpcData = legacyRpc.data;
        rpcErr = legacyRpc.error;
      }
      if (!rpcErr && rpcData?.ok) {
        return { success: true, journalId: rpcData.journal_id };
      }
      if (rpcErr && /PERIODO_CERRADO|PARTIDA_DESCUADRADA|PARTIDA_INMUTABLE/i.test(rpcErr.message || '')) {
        return { success: false, error: new Error(rpcErr.message) };
      }
    } catch {
      // Fallback al flujo validado cliente + rollback
    }

    const journalPayload: any = {
      description,
      amount,
      type,
      branch_id: branchId || null
    };

    if (costCenterId) {
      journalPayload.cost_center_id = costCenterId;
    }

    if (reversesJournalId) {
      journalPayload.reverses_journal_id = reversesJournalId;
    }

    if (createdAt) {
      journalPayload.created_at = createdAt;
    }

    const { data: insertedJ, error: jErr } = await supabase
      .from('journal')
      .insert(journalPayload)
      .select('id')
      .single();

    if (jErr) {
      console.warn('Error insertando cabecera de journal:', jErr);
      return { success: false, error: jErr };
    }

    if (insertedJ && lines && lines.length > 0) {
      const linesToInsert = lines.map(l => ({
        journal_id: insertedJ.id,
        account_code: l.account_code,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0)
      }));

      const { error: linesErr } = await supabase
        .from('journal_lines')
        .insert(linesToInsert);

      if (linesErr) {
        console.warn('Error insertando líneas de journal_lines, revirtiendo cabecera:', linesErr);
        // Rollback atómico de la cabecera para no dejar partidas huérfanas sin líneas
        await supabase.from('journal').delete().eq('id', insertedJ.id);
        return { success: false, error: linesErr };
      }
    }

    return { success: true, journalId: insertedJ?.id };
  } catch (err: any) {
    console.error('Excepción en postDoubleEntryJournal:', err);
    return { success: false, error: err };
  }
}

/**
 * Reversa contable formal (contra-asiento enlazado):
 * Nunca elimina ni modifica la partida original; crea un asiento espejo invirtiendo Debe y Haber.
 */
export async function reverseDoubleEntryJournal(params: {
  journalId: string;
  reason: string;
  operatorEmail?: string;
}): Promise<{ success: boolean; reversalJournalId?: string; error?: string }> {
  try {
    const { data: orig, error: origErr } = await supabase
      .from('journal')
      .select('id, description, amount, type, branch_id, cost_center_id, created_at')
      .eq('id', params.journalId)
      .maybeSingle();

    if (origErr || !orig) {
      return { success: false, error: 'No se encontró la partida original a revertir.' };
    }

    const { data: origLines } = await supabase
      .from('journal_lines')
      .select('account_code, debit, credit')
      .eq('journal_id', params.journalId);

    const reversedLines: JournalLineItem[] = (origLines || []).map((l: any) => ({
      account_code: String(l.account_code || '9999'),
      account_name: `Reversa ${l.account_code || ''}`,
      debit: Number(l.credit || 0),
      credit: Number(l.debit || 0),
    }));

    const amount = Number(orig.amount || 0);
    const res = await postDoubleEntryJournal({
      description: `REVERSA [${String(orig.id).slice(0, 8)}] ${orig.description || ''} · Motivo: ${params.reason}`,
      amount,
      type: reversedLines.length > 0 ? 'Avanzado' : orig.type === 'Ingreso' ? 'Egreso' : 'Ingreso',
      branchId: orig.branch_id || null,
      costCenterId: orig.cost_center_id || null,
      reversesJournalId: orig.id,
      lines: reversedLines,
    });

    if (!res.success) {
      return { success: false, error: (res.error as any)?.message || 'No se pudo generar el contra-asiento.' };
    }
    return { success: true, reversalJournalId: res.journalId };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Error generando reversa contable.' };
  }
}
