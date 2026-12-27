import { supabase } from '@/supabase/client';

export const ACCOUNTING_CATALOG_CONFIG_KEY = 'accounting_chart_of_accounts';

export type AccountGroup = 'Activo' | 'Pasivo' | 'Patrimonio' | 'Ingresos' | 'Costos' | 'Gastos';

export interface AccountingAccount {
  code: string;
  name: string;
  group: AccountGroup;
  active?: boolean;
  isCustom?: boolean;
}

export const DEFAULT_SV_ACCOUNTING_CATALOG: AccountingAccount[] = [
  // 1 - ACTIVO
  { code: '1101', name: 'Efectivo y Equivalentes de Efectivo', group: 'Activo', active: true },
  { code: '1101.02', name: 'Remesas en Tránsito', group: 'Activo', active: true },
  { code: '1102', name: 'Bancos e Instituciones Financieras', group: 'Activo', active: true },
  { code: '1102.09', name: 'Cheques Pendientes de Cobro', group: 'Activo', active: true },
  { code: '1103', name: 'Cuentas por Cobrar Clientes', group: 'Activo', active: true },
  { code: '1104', name: 'IVA Crédito Fiscal (13%)', group: 'Activo', active: true },
  { code: '1105', name: 'Inventarios de Mercadería', group: 'Activo', active: true },
  { code: '1105.09', name: 'Mercadería en Tránsito', group: 'Activo', active: true },
  { code: '1201', name: 'Propiedad, Planta y Equipo', group: 'Activo', active: true },
  { code: '1202', name: 'Depreciación Acumulada de PPE (-)', group: 'Activo', active: true },
  // 2 - PASIVO
  { code: '2101', name: 'Proveedores Locales C/P', group: 'Pasivo', active: true },
  { code: '2101.09', name: 'Provisiones de Compras sin DTE', group: 'Pasivo', active: true },
  { code: '2102', name: 'IVA Débito Fiscal (13%)', group: 'Pasivo', active: true },
  { code: '2103', name: 'Retenciones de IVA por Pagar (1%)', group: 'Pasivo', active: true },
  { code: '2104', name: 'Pago a Cuenta por Pagar', group: 'Pasivo', active: true },
  { code: '2105', name: 'Retención Renta por Pagar', group: 'Pasivo', active: true },
  { code: '2106', name: 'Cuotas Patronales y Laborales por Pagar (ISSS/AFP/INCAF)', group: 'Pasivo', active: true },
  // 3 - PATRIMONIO
  { code: '3101', name: 'Capital Social Capitalizado', group: 'Patrimonio', active: true },
  { code: '3102', name: 'Reserva Legal Obligatoria', group: 'Patrimonio', active: true },
  { code: '3103', name: 'Utilidades Acumuladas', group: 'Patrimonio', active: true },
  // 4 - INGRESOS
  { code: '4101', name: 'Ventas de Mercadería Gravadas', group: 'Ingresos', active: true },
  { code: '4102', name: 'Ventas de Mercadería Exentas', group: 'Ingresos', active: true },
  { code: '4103', name: 'Otros Ingresos Operacionales', group: 'Ingresos', active: true },
  { code: '4103.01', name: 'Sobrantes de Caja y Ajustes de Inventario', group: 'Ingresos', active: true },
  // 5 - COSTOS
  { code: '5101', name: 'Costo de Ventas', group: 'Costos', active: true },
  { code: '5205', name: 'Pérdidas, Mermas y Ajustes de Inventario', group: 'Gastos', active: true },
  { code: '5205.01', name: 'Faltantes y Diferencias de Caja', group: 'Gastos', active: true },
  // 6 - GASTOS
  { code: '6101', name: 'Gastos de Administración', group: 'Gastos', active: true },
  { code: '6102', name: 'Gastos de Venta y Distribución', group: 'Gastos', active: true },
  { code: '6103', name: 'Sueldos y Prestaciones (Planilla)', group: 'Gastos', active: true },
  { code: '6104', name: 'Servicios Básicos', group: 'Gastos', active: true },
  { code: '6105', name: 'Arrendamientos y Alquileres', group: 'Gastos', active: true },
  { code: '6106', name: 'Gasto por Depreciación', group: 'Gastos', active: true },
];

export function inferAccountGroupFromCode(code: string): AccountGroup {
  const first = String(code || '').trim()[0];
  if (first === '1') return 'Activo';
  if (first === '2') return 'Pasivo';
  if (first === '3') return 'Patrimonio';
  if (first === '4') return 'Ingresos';
  if (first === '5') return 'Costos';
  return 'Gastos';
}

export async function loadAccountingCatalog(): Promise<AccountingAccount[]> {
  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', ACCOUNTING_CATALOG_CONFIG_KEY)
      .maybeSingle();

    const savedList: AccountingAccount[] = Array.isArray(data?.value) ? (data.value as AccountingAccount[]) : [];
    const mergedMap = new Map<string, AccountingAccount>();

    DEFAULT_SV_ACCOUNTING_CATALOG.forEach((acc) => {
      mergedMap.set(acc.code, { ...acc, active: acc.active !== false });
    });

    savedList.forEach((acc) => {
      const cleanCode = String(acc?.code || '').trim();
      if (!cleanCode) return;
      const isBase = DEFAULT_SV_ACCOUNTING_CATALOG.some((d) => d.code === cleanCode);
      mergedMap.set(cleanCode, {
        code: cleanCode,
        name: String(acc.name || '').trim() || cleanCode,
        group: acc.group || inferAccountGroupFromCode(cleanCode),
        active: acc.active !== false,
        isCustom: !isBase,
      });
    });

    return Array.from(mergedMap.values()).sort((a, b) => a.code.localeCompare(b.code));
  } catch {
    return [...DEFAULT_SV_ACCOUNTING_CATALOG];
  }
}

export async function saveAccountingCatalog(
  accounts: AccountingAccount[]
): Promise<{ ok: boolean; error?: string }> {
  const cleaned = accounts
    .filter((a) => String(a.code || '').trim().length > 0 && String(a.name || '').trim().length > 0)
    .map((a) => ({
      code: String(a.code).trim(),
      name: String(a.name).trim(),
      group: a.group || inferAccountGroupFromCode(a.code),
      active: a.active !== false,
      isCustom: Boolean(a.isCustom),
    }))
    .sort((a, b) => a.code.localeCompare(b.code));

  const { error } = await supabase
    .from('system_config')
    .upsert({ key: ACCOUNTING_CATALOG_CONFIG_KEY, value: cleaned }, { onConflict: 'key' });

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}
