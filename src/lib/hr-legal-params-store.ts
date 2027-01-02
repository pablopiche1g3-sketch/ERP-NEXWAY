/**
 * Almacén compartido en memoria + constantes base de Parámetros Laborales SV 2026.
 * Sin dependencias circulares para que tanto `payroll-helpers.ts` como `hr-sv-2026.ts`
 * lean siempre los valores actualizados desde `system_config('hr_legal_params_sv')`.
 */
export const HR_LEGAL_PARAMS_CONFIG_KEY = 'hr_legal_params_sv';

export interface MinimumWageSectorEntry {
  label: string;
  monthly: number;
  daily: number;
}

export interface HrLegalParamsConfig {
  minimumWages: {
    COMERCIO_SERVICIOS: MinimumWageSectorEntry;
    MAQUILA: MinimumWageSectorEntry;
    CANA_CAFE: MinimumWageSectorEntry;
    AGROPECUARIO: MinimumWageSectorEntry;
  };
  isssEmployeeRate: number;
  isssEmployerRate: number;
  isssMonthlyCapSalary: number;
  isssMaxEmployeeMonthly: number;
  isssMaxEmployerMonthly: number;
  afpEmployeeRate: number;
  afpEmployerRate: number;
  incafEmployerRate: number;
  incafMinEmployeesThreshold: number;
  isrMonthlyExemptThreshold: number;
  isrTramo2MaxMonthly?: number;
  isrTramo2Rate?: number;
  isrTramo2FixedMonthly?: number;
  isrTramo3MaxMonthly?: number;
  isrTramo3Rate?: number;
  isrTramo3FixedMonthly?: number;
  isrTramo4Rate?: number;
  isrTramo4FixedMonthly?: number;
  aguinaldoWindowLabel: string;
  aguinaldoReferenceMonthDay: string;
  aguinaldoIsrExemptCap: number;
  vacationDaysPerYear: number;
  vacationBonusRate: number;
  vigenciaDesde?: string;
  vigenciaHasta?: string | null;
}

declare global {
  // eslint-disable-next-line no-var
  var __nexwayHrLegalParamsCache: HrLegalParamsConfig | undefined;
}

export const SV_2026_LEGAL_PARAMS: HrLegalParamsConfig = {
  minimumWages: {
    COMERCIO_SERVICIOS: { label: 'Comercio, Servicios e Industria', monthly: 408.8, daily: 13.44 },
    MAQUILA: { label: 'Maquila Textil y Confección', monthly: 402.32, daily: 13.23 },
    CANA_CAFE: { label: 'Caña de Azúcar y Beneficios de Café', monthly: 305.23, daily: 10.04 },
    AGROPECUARIO: { label: 'Agropecuario, Pesca y Recolección Café', monthly: 272.53, daily: 8.96 },
  },
  isssEmployeeRate: 0.03,
  isssEmployerRate: 0.075,
  isssMonthlyCapSalary: 1000.0,
  isssMaxEmployeeMonthly: 30.0,
  isssMaxEmployerMonthly: 75.0,
  afpEmployeeRate: 0.0725,
  afpEmployerRate: 0.0875,
  incafEmployerRate: 0.01,
  incafMinEmployeesThreshold: 10,
  isrMonthlyExemptThreshold: 550.0,
  isrTramo2MaxMonthly: 895.24,
  isrTramo2Rate: 0.1,
  isrTramo2FixedMonthly: 17.67,
  isrTramo3MaxMonthly: 2038.1,
  isrTramo3Rate: 0.2,
  isrTramo3FixedMonthly: 60.0,
  isrTramo4Rate: 0.3,
  isrTramo4FixedMonthly: 288.57,
  aguinaldoWindowLabel: '1 de octubre al 20 de diciembre',
  aguinaldoReferenceMonthDay: '12-12',
  aguinaldoIsrExemptCap: 1500.0,
  vacationDaysPerYear: 15,
  vacationBonusRate: 0.3,
  vigenciaDesde: '2026-01-01',
  vigenciaHasta: null,
};

function getInitialCache(): HrLegalParamsConfig {
  return {
    ...SV_2026_LEGAL_PARAMS,
    minimumWages: { ...SV_2026_LEGAL_PARAMS.minimumWages },
  };
}

export function mergeHrLegalParams(overrides?: Partial<Record<string, any>> | null): HrLegalParamsConfig {
  if (!overrides || typeof overrides !== 'object') {
    return getInitialCache();
  }
  const merged: HrLegalParamsConfig = {
    ...SV_2026_LEGAL_PARAMS,
    ...(overrides as any),
    minimumWages: {
      ...SV_2026_LEGAL_PARAMS.minimumWages,
      ...((overrides as any).minimumWages || {}),
    },
  };
  merged.isssMaxEmployeeMonthly = Number(
    (Number(merged.isssMonthlyCapSalary || 1000) * Number(merged.isssEmployeeRate || 0.03)).toFixed(2)
  );
  merged.isssMaxEmployerMonthly = Number(
    (Number(merged.isssMonthlyCapSalary || 1000) * Number(merged.isssEmployerRate || 0.075)).toFixed(2)
  );
  return merged;
}

export function setActiveHrLegalParamsCache(overrides?: Partial<Record<string, any>> | null): HrLegalParamsConfig {
  const next = mergeHrLegalParams(overrides);
  globalThis.__nexwayHrLegalParamsCache = next;
  return next;
}

export function getActiveHrLegalParams(): HrLegalParamsConfig {
  if (!globalThis.__nexwayHrLegalParamsCache) {
    globalThis.__nexwayHrLegalParamsCache = getInitialCache();
  }
  return globalThis.__nexwayHrLegalParamsCache;
}
