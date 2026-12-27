import { supabase } from '@/supabase/client';

export const APPROVAL_MATRIX_CONFIG_KEY = 'approval_matrix_rules';

export type ApprovalOperationType =
  | 'DESCUENTO_ESPECIAL'
  | 'ANULACION_FACTURA'
  | 'NOTA_CREDITO'
  | 'AJUSTE_INVENTARIO'
  | 'COMPRA_EXTRAORDINARIA'
  | 'AMPLIACION_CREDITO'
  | 'DEVOLUCION'
  | 'CAMBIO_PRECIO'
  | 'CIERRE_CAJA';

export type ApprovalLevel = 'AUTO' | 'ENCARGADO' | 'ADMIN';

export interface ApprovalMatrixRule {
  operation: ApprovalOperationType;
  label: string;
  description: string;
  enabled: boolean;
  /** Hasta este monto (USD) puede autorizar un Encargado con PIN; por encima exige Administrador/Gerencia */
  maxAmountEncargado: number;
  /** Monto mínimo a partir del cual exige autorización (0 = siempre) */
  thresholdAmount: number;
  requireReason: boolean;
  branchScope: string; // 'TODAS' o branch_id
}

export const DEFAULT_APPROVAL_MATRIX: ApprovalMatrixRule[] = [
  {
    operation: 'DESCUENTO_ESPECIAL',
    label: 'Descuentos Especiales',
    description: 'Descuentos por debajo del piso de margen o fuera de promoción vigente.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 150,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'ANULACION_FACTURA',
    label: 'Anulación de Facturas',
    description: 'Invalidación de documentos emitidos en POS o módulo Institucional.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 500,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'NOTA_CREDITO',
    label: 'Notas de Crédito',
    description: 'Emisión de DTE-05 por devolución o rebaja posterior a facturación.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 500,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'AJUSTE_INVENTARIO',
    label: 'Ajustes de Inventario',
    description: 'Ajustes manuales de existencias, tomas físicas y descargos por merma.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 250,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'COMPRA_EXTRAORDINARIA',
    label: 'Compras Extraordinarias / Sin OC',
    description: 'Ingresos urgentes sin Orden de Compra previa o montos extraordinarios.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 300,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'AMPLIACION_CREDITO',
    label: 'Ampliaciones de Crédito',
    description: 'Habilitación de líneas de crédito, aumento de límite o despachos en sobregiro.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 1000,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'DEVOLUCION',
    label: 'Devoluciones de Mercadería',
    description: 'Reingreso de productos devueltos por clientes.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 300,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'CAMBIO_PRECIO',
    label: 'Modificaciones de Precios',
    description: 'Cambios de PVP o listas especiales por debajo del precio regular.',
    enabled: true,
    thresholdAmount: 0,
    maxAmountEncargado: 200,
    requireReason: true,
    branchScope: 'TODAS',
  },
  {
    operation: 'CIERRE_CAJA',
    label: 'Cierres de Caja con Diferencia',
    description: 'Arqueos con faltante o sobrante respecto al sistema.',
    enabled: true,
    thresholdAmount: 5,
    maxAmountEncargado: 50,
    requireReason: true,
    branchScope: 'TODAS',
  },
];

export async function loadApprovalMatrixRules(): Promise<ApprovalMatrixRule[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', APPROVAL_MATRIX_CONFIG_KEY)
      .maybeSingle();

    const saved = Array.isArray(data?.value) ? (data.value as ApprovalMatrixRule[]) : [];
    const byOp = new Map<string, ApprovalMatrixRule>();
    DEFAULT_APPROVAL_MATRIX.forEach((r) => byOp.set(r.operation, { ...r }));
    saved.forEach((r) => {
      if (r?.operation && byOp.has(r.operation)) {
        byOp.set(r.operation, { ...byOp.get(r.operation)!, ...r });
      }
    });
    return Array.from(byOp.values());
  } catch {
    return [...DEFAULT_APPROVAL_MATRIX];
  }
}

export async function saveApprovalMatrixRules(
  rules: ApprovalMatrixRule[]
): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase
    .from('system_config')
    .upsert({ key: APPROVAL_MATRIX_CONFIG_KEY, value: rules }, { onConflict: 'key' });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export function evaluateApprovalMatrix(params: {
  rules: ApprovalMatrixRule[];
  operation: ApprovalOperationType;
  amount: number;
  branchId?: string | null;
}): {
  requiredLevel: ApprovalLevel;
  requireReason: boolean;
  rule: ApprovalMatrixRule | null;
} {
  const rule = params.rules.find((r) => r.operation === params.operation) || null;
  if (!rule || !rule.enabled) {
    return { requiredLevel: 'AUTO', requireReason: false, rule };
  }
  if (rule.branchScope && rule.branchScope !== 'TODAS' && params.branchId && rule.branchScope !== params.branchId) {
    return { requiredLevel: 'AUTO', requireReason: false, rule };
  }
  const absAmt = Math.abs(Number(params.amount) || 0);
  if (absAmt < Number(rule.thresholdAmount || 0)) {
    return { requiredLevel: 'AUTO', requireReason: false, rule };
  }
  if (absAmt > Number(rule.maxAmountEncargado || 0)) {
    return { requiredLevel: 'ADMIN', requireReason: rule.requireReason, rule };
  }
  return { requiredLevel: 'ENCARGADO', requireReason: rule.requireReason, rule };
}
