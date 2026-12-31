import { GoogleGenerativeAI } from '@google/generative-ai';
import type { Page } from '@playwright/test';

export type EmployeeId =
  | 'carlos_vendedor'
  | 'sofia_cajera'
  | 'marcos_bodeguero'
  | 'elena_compras'
  | 'torres_contador';

export interface AiEmployeePersona {
  id: EmployeeId;
  name: string;
  roleLabel: string;
  module: string;
  primaryRoute: string;
  forbiddenRoutes: string[];
  envEmailKey: string;
  envPasswordKey: string;
  mission: string;
  personaPrompt: string;
}

export interface ScreenSnapshot {
  url: string;
  route: string;
  title: string;
  elapsedMs: number;
  visibleButtons: string[];
  visibleInputs: string[];
  visibleAlerts: string[];
  bodySnippet: string;
  httpErrors: string[];
  pageErrors: string[];
  extraContext?: string;
}

export interface LlmEmployeeFinding {
  severity: 'ALTA' | 'MEDIA' | 'BAJA';
  category:
    | 'Error / Proceso'
    | 'Botones o Funciones Duplicadas'
    | 'Acortar Proceso / UX'
    | 'Seguridad / Permisos'
    | 'Criterio Empleado IA';
  title: string;
  description: string;
  recommendation: string;
}

export interface LlmEmployeeEvaluation {
  engine: 'gemini' | 'fallback';
  thought: string;
  uxScore: number;
  summary: string;
  findings: LlmEmployeeFinding[];
}

export const AI_EMPLOYEES: Record<EmployeeId, AiEmployeePersona> = {
  carlos_vendedor: {
    id: 'carlos_vendedor',
    name: 'Carlos',
    roleLabel: 'Vendedor de Mostrador',
    module: 'Facturación y POS',
    primaryRoute: '/billing?tab=cotizacion',
    forbiddenRoutes: ['/management', '/accounting', '/superadmin'],
    envEmailKey: 'E2E_VENDEDOR_EMAIL',
    envPasswordKey: 'E2E_VENDEDOR_PASSWORD',
    mission:
      'Atender clientes en mostrador de repuestos, cotizar rápido, aplicar precios/promos y enviar pre-facturas a Caja sin fricción.',
    personaPrompt:
      'Eres Carlos, vendedor de mostrador en una tienda de repuestos automotrices en El Salvador. Necesitas buscar repuestos por nombre o SKU en segundos, armar una cotización clara y mandarla a caja sin que la pantalla te confunda con demasiados botones.',
  },
  sofia_cajera: {
    id: 'sofia_cajera',
    name: 'Sofía',
    roleLabel: 'Cajera POS',
    module: 'Facturación y POS',
    primaryRoute: '/billing',
    forbiddenRoutes: ['/management', '/accounting', '/superadmin'],
    envEmailKey: 'E2E_CAJERO_EMAIL',
    envPasswordKey: 'E2E_CAJERO_PASSWORD',
    mission:
      'Cobrar rápido en caja, cargar cotizaciones de mostrador, pedir faltantes a bodega y respetar controles de crédito sin equivocarse.',
    personaPrompt:
      'Eres Sofía, cajera POS en una tienda de repuestos. Recibes las cotizaciones que manda Carlos, verificas existencias en sala de venta, pides a bodega si falta un producto y cuidas de no dar crédito sin autorización.',
  },
  marcos_bodeguero: {
    id: 'marcos_bodeguero',
    name: 'Marcos',
    roleLabel: 'Bodeguero',
    module: 'Logística e Inventario',
    primaryRoute: '/logistica',
    forbiddenRoutes: ['/management', '/accounting', '/finanzas', '/superadmin'],
    envEmailKey: 'E2E_BODEGUERO_EMAIL',
    envPasswordKey: 'E2E_BODEGUERO_PASSWORD',
    mission:
      'Consultar existencias reales por bodega, despachar solicitudes de traslado de sala de venta y mantener ordenado el inventario sin perder tiempo buscando pestañas.',
    personaPrompt:
      'Eres Marcos, encargado de bodega en una tienda de repuestos automotrices. Trabajas rápido con existencias por bodega, traslados y despacho. Señala si una herramienta cuesta encontrarla o si ves opciones ajenas a tu puesto.',
  },
  elena_compras: {
    id: 'elena_compras',
    name: 'Elena',
    roleLabel: 'Encargada de Compras',
    module: 'Compras y Proveedores',
    primaryRoute: '/compras',
    forbiddenRoutes: ['/superadmin'],
    envEmailKey: 'E2E_COMPRAS_EMAIL',
    envPasswordKey: 'E2E_COMPRAS_PASSWORD',
    mission:
      'Recibir facturas electrónicas DTE-03 CCF de proveedores, verificar autocompletado en Registro de Compra y gestionar órdenes de compra sin pasos repetitivos.',
    personaPrompt:
      'Eres Elena, encargada de compras y abastecimiento en una tienda de repuestos en El Salvador. Validas DTEs recibidos de proveedores y órdenes de compra. Reporta cualquier paso lento, botón confuso o fallo en la bandeja DTE.',
  },
  torres_contador: {
    id: 'torres_contador',
    name: 'Lic. Torres',
    roleLabel: 'Contador y Finanzas',
    module: 'Finanzas y Contabilidad',
    primaryRoute: '/finanzas',
    forbiddenRoutes: ['/superadmin'],
    envEmailKey: 'E2E_CONTADOR_EMAIL',
    envPasswordKey: 'E2E_CONTADOR_PASSWORD',
    mission:
      'Auditar cuentas por cobrar/pagar, cierres de caja, libros contables, IVA y salud financiera del día sin errores de datos ni pantallas saturadas.',
    personaPrompt:
      'Eres el Lic. Torres, contador general en El Salvador. Revisas Finanzas (/finanzas) y Contabilidad (/accounting) al cierre del día buscando errores de carga, descuadres visibles, consultas rotas o reportes poco claros.',
  },
};

export function resolveEmployeeCredentials(employee: AiEmployeePersona): {
  email: string;
  password: string;
  isDedicatedRoleAccount: boolean;
} {
  const dedicatedEmail = (process.env[employee.envEmailKey] || '').trim();
  const dedicatedPass = (process.env[employee.envPasswordKey] || '').trim();
  if (dedicatedEmail && dedicatedPass) {
    return {
      email: dedicatedEmail,
      password: dedicatedPass,
      isDedicatedRoleAccount: true,
    };
  }
  return {
    email: (process.env.E2E_EMAIL || '').trim(),
    password: (process.env.E2E_PASSWORD || '').trim(),
    isDedicatedRoleAccount: false,
  };
}

export async function captureScreenSnapshot(
  page: Page,
  meta: {
    route: string;
    elapsedMs: number;
    httpErrors: string[];
    pageErrors: string[];
    extraContext?: string;
  }
): Promise<ScreenSnapshot> {
  const dom = await page.evaluate(() => {
    const isVisible = (el: Element): boolean => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) return false;
      const st = window.getComputedStyle(el);
      return st.display !== 'none' && st.visibility !== 'hidden' && st.opacity !== '0';
    };

    const buttons = Array.from(document.querySelectorAll('button, [role="tab"], [role="button"]'))
      .filter(isVisible)
      .map((el) => (el.textContent || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim())
      .filter((t) => t.length > 0 && t.length <= 60);

    const inputs = Array.from(document.querySelectorAll('input, textarea, select'))
      .filter(isVisible)
      .map((el) => {
        const ph = el.getAttribute('placeholder') || '';
        const aria = el.getAttribute('aria-label') || '';
        const name = el.getAttribute('name') || '';
        return (ph || aria || name || el.tagName).trim().slice(0, 60);
      })
      .filter(Boolean);

    const alerts = Array.from(document.querySelectorAll('[role="alert"], [role="status"], [data-sonner-toast]'))
      .filter(isVisible)
      .map((el) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140))
      .filter(Boolean);

    return {
      title: document.title || '',
      visibleButtons: Array.from(new Set(buttons)).slice(0, 40),
      visibleInputs: Array.from(new Set(inputs)).slice(0, 20),
      visibleAlerts: Array.from(new Set(alerts)).slice(0, 8),
      bodySnippet: (document.body.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 2200),
    };
  });

  return {
    url: page.url(),
    route: meta.route,
    title: dom.title,
    elapsedMs: meta.elapsedMs,
    visibleButtons: dom.visibleButtons,
    visibleInputs: dom.visibleInputs,
    visibleAlerts: dom.visibleAlerts,
    bodySnippet: dom.bodySnippet,
    httpErrors: meta.httpErrors.slice(0, 10),
    pageErrors: meta.pageErrors.slice(0, 10),
    extraContext: meta.extraContext,
  };
}

function buildDeterministicFallback(
  employee: AiEmployeePersona,
  snapshot: ScreenSnapshot
): LlmEmployeeEvaluation {
  const findings: LlmEmployeeFinding[] = [];
  if (snapshot.httpErrors.length > 0) {
    findings.push({
      severity: 'ALTA',
      category: 'Error / Proceso',
      title: `[${employee.name}] ${snapshot.httpErrors.length} error(es) de servidor/BD en ${snapshot.route}`,
      description: snapshot.httpErrors.join(' | ').slice(0, 500),
      recommendation: 'Corregir las consultas o permisos que devolvieron 4xx/5xx durante el flujo del puesto.',
    });
  }
  if (snapshot.pageErrors.length > 0) {
    findings.push({
      severity: 'ALTA',
      category: 'Error / Proceso',
      title: `[${employee.name}] Excepción JavaScript en ${snapshot.route}`,
      description: snapshot.pageErrors.join(' | ').slice(0, 500),
      recommendation: 'Revisar la traza de consola y proteger valores nulos en el componente.',
    });
  }
  if (snapshot.elapsedMs > 5500) {
    findings.push({
      severity: 'MEDIA',
      category: 'Acortar Proceso / UX',
      title: `[${employee.name}] Carga lenta en ${snapshot.route} (${(snapshot.elapsedMs / 1000).toFixed(1)}s)`,
      description: `El puesto de ${employee.roleLabel} tardó ${(snapshot.elapsedMs / 1000).toFixed(1)}s en quedar operable.`,
      recommendation: 'Diferir consultas secundarias hasta abrir pestañas o modales bajo demanda.',
    });
  }

  const score = Math.max(
    4,
    10 - snapshot.httpErrors.length * 2 - snapshot.pageErrors.length * 3 - (snapshot.elapsedMs > 5500 ? 1 : 0)
  );
  return {
    engine: 'fallback',
    thought: `Revisé ${snapshot.route} como ${employee.roleLabel}: vi ${snapshot.visibleButtons.length} botones y ${snapshot.visibleInputs.length} campos (${(snapshot.elapsedMs / 1000).toFixed(1)}s). ${snapshot.extraContext || ''}`.trim(),
    uxScore: score,
    summary:
      findings.length === 0
        ? `${employee.name} completó su flujo operativo sin incidentes.`
        : `${employee.name} detectó ${findings.length} observación(es) en ${snapshot.route}.`,
    findings,
  };
}

function parseJsonResponse(raw: string): any | null {
  const cleaned = raw
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export async function evaluateWithEmployeeLlm(
  employee: AiEmployeePersona,
  snapshot: ScreenSnapshot
): Promise<LlmEmployeeEvaluation> {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return buildDeterministicFallback(employee, snapshot);
  }

  const modelCandidates = Array.from(
    new Set(
      [
        (process.env.QA_GEMINI_MODEL || '').trim(),
        'gemini-flash-lite-latest',
        'gemini-flash-latest',
      ].filter(Boolean)
    )
  );
  const prompt = `
${employee.personaPrompt}

Misión del puesto: ${employee.mission}

Acabas de operar la pantalla "${snapshot.route}" de NexWay ERP (entorno de pruebas Studio).
Datos reales capturados del navegador:
- Tiempo de carga: ${snapshot.elapsedMs} ms
- Resultado de la tarea ejecutada: ${snapshot.extraContext || 'Navegación y verificación del puesto'}
- Errores HTTP 4xx/5xx observados: ${snapshot.httpErrors.length > 0 ? snapshot.httpErrors.join(' ; ') : 'Ninguno'}
- Errores JavaScript observados: ${snapshot.pageErrors.length > 0 ? snapshot.pageErrors.join(' ; ') : 'Ninguno'}
- Botones visibles (${snapshot.visibleButtons.length}): ${snapshot.visibleButtons.join(' | ')}
- Campos visibles (${snapshot.visibleInputs.length}): ${snapshot.visibleInputs.join(' | ')}
- Alertas/toasts visibles: ${snapshot.visibleAlerts.length > 0 ? snapshot.visibleAlerts.join(' | ') : 'Ninguno'}
- Extracto real de la pantalla:
"""
${snapshot.bodySnippet}
"""

Responde ÚNICAMENTE con un JSON válido (sin markdown ni texto extra) con esta estructura exacta:
{
  "thought": "Frase corta en primera persona (máx. 200 caracteres) contando cómo sentiste la pantalla y si lograste tu tarea.",
  "uxScore": 8,
  "summary": "Resumen ejecutivo de 1 línea sobre el puesto.",
  "findings": [
    {
      "severity": "ALTA | MEDIA | BAJA",
      "category": "Error / Proceso | Botones o Funciones Duplicadas | Acortar Proceso / UX | Seguridad / Permisos | Criterio Empleado IA",
      "title": "Título breve y concreto (máx. 110 chars)",
      "description": "Qué ocurrió o qué confundió al empleado (evidencia real de la pantalla, cero inventos).",
      "recommendation": "Mejora concreta y práctica para este puesto."
    }
  ]
}

Reglas estrictas:
- Sé honesto y práctico: reporta entre 0 y 2 hallazgos REALES basados únicamente en la evidencia de arriba (si todo funcionó bien y la pantalla está limpia, devuelve "findings": []).
- Nunca inventes errores que no aparezcan en el extracto ni menciones marcas de otros ERPs.
- Si hubo errores HTTP 4xx/5xx o JS, inclúyelos como severidad ALTA.
- Si el texto de la pantalla indica que la tarea principal falló, repórtalo como ALTA o MEDIA.
`.trim();

  let lastErr: unknown = null;
  const genAI = new GoogleGenerativeAI(apiKey);
  for (const modelName of modelCandidates) {
    try {
      const model = genAI.getGenerativeModel({
        model: modelName,
        generationConfig: {
          temperature: 0.25,
          maxOutputTokens: 900,
          responseMimeType: 'application/json',
        },
      });

      const result = await Promise.race([
        model.generateContent(prompt),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Gemini QA timeout (22s · ${modelName})`)), 22_000)
        ),
      ]);

      const rawText = result.response.text();
      const parsed = parseJsonResponse(rawText);
      if (!parsed || typeof parsed !== 'object') {
        lastErr = new Error(`Invalid JSON from ${modelName}`);
        continue;
      }

      const validFindings: LlmEmployeeFinding[] = Array.isArray(parsed.findings)
        ? parsed.findings
            .filter((f: any) => f && f.title && f.description)
            .slice(0, 3)
            .map((f: any) => ({
              severity:
                f.severity === 'ALTA' || f.severity === 'MEDIA' || f.severity === 'BAJA'
                  ? f.severity
                  : 'MEDIA',
              category:
                f.category === 'Error / Proceso' ||
                f.category === 'Botones o Funciones Duplicadas' ||
                f.category === 'Acortar Proceso / UX' ||
                f.category === 'Seguridad / Permisos'
                  ? f.category
                  : 'Criterio Empleado IA',
              title: `[${employee.name} · ${employee.roleLabel}] ${String(f.title).slice(0, 120)}`,
              description: String(f.description).slice(0, 600),
              recommendation: String(f.recommendation || 'Revisar flujo del puesto en rama test.').slice(0, 450),
            }))
        : [];

      if (snapshot.httpErrors.length > 0 && !validFindings.some((f) => f.severity === 'ALTA')) {
        validFindings.unshift({
          severity: 'ALTA',
          category: 'Error / Proceso',
          title: `[${employee.name}] ${snapshot.httpErrors.length} error(es) HTTP en ${snapshot.route}`,
          description: snapshot.httpErrors.join(' | ').slice(0, 500),
          recommendation: 'Corregir las consultas 4xx/5xx observadas en consola de red.',
        });
      }

      const uxScore = Math.max(1, Math.min(10, Math.round(Number(parsed.uxScore) || 8)));
      return {
        engine: 'gemini',
        thought: String(parsed.thought || `Evalué ${snapshot.route} (${uxScore}/10).`).slice(0, 260),
        uxScore,
        summary: String(parsed.summary || `${employee.name} evaluó ${snapshot.route} (${uxScore}/10).`).slice(0, 260),
        findings: validFindings,
      };
    } catch (err) {
      lastErr = err;
    }
  }

  const fallback = buildDeterministicFallback(employee, snapshot);
  fallback.thought = `${fallback.thought} (LLM fallback: ${lastErr instanceof Error ? lastErr.message.slice(0, 60) : 'red'})`;
  return fallback;
}
