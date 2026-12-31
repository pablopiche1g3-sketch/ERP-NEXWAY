import fs from 'node:fs';
import path from 'node:path';
import type {
  FullConfig,
  FullResult,
  Reporter,
  Suite,
  TestCase,
  TestResult,
} from '@playwright/test/reporter';

type QaRunStatus = 'queued' | 'running' | 'completed' | 'failed';
type QaAgentName = 'playwright' | 'auditor';
type QaEventStatus = 'info' | 'running' | 'passed' | 'warning' | 'failed';
type QaSeverity = 'ALTA' | 'MEDIA' | 'BAJA';

interface FindingCandidate {
  severity: QaSeverity;
  category: string;
  module: string;
  route: string;
  title: string;
  description: string;
  recommendation: string;
}

const DEFAULT_STUDIO_URL =
  'https://studio--studio-8389574161-3faaf.us-central1.hosted.app';
const DEFAULT_SUPABASE_URL = 'https://imbjkqhcoctzjfgaofnn.supabase.co';

function stripAnsi(input: string): string {
  return input.replace(/\u001b\[[0-9;]*m/g, '').trim();
}

function loadDotEnvIfPresent(): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const filename of ['.env.local', '.env']) {
    const filePath = path.resolve(process.cwd(), filename);
    if (!fs.existsSync(filePath)) continue;
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed
        .slice(eq + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
      if (!(key in vars)) vars[key] = val;
    }
  }
  return vars;
}

function inferModuleAndRoute(test: TestCase): { module: string; route: string } {
  const haystack = `${test.location.file} ${test.parent?.title ?? ''} ${test.title}`.toLowerCase();

  if (haystack.includes('/dashboard') || haystack.includes('panel principal')) {
    return { module: 'Panel Principal', route: '/dashboard' };
  }
  if (haystack.includes('/billing') || haystack.includes('pos') || haystack.includes('factur')) {
    return { module: 'Facturación y POS', route: '/billing' };
  }
  if (haystack.includes('/compras') || haystack.includes('compra') || haystack.includes('proveedor') || haystack.includes('oc ')) {
    return { module: 'Compras y Proveedores', route: '/compras' };
  }
  if (haystack.includes('/logistica') || haystack.includes('inventar') || haystack.includes('bodega')) {
    return { module: 'Logística e Inventario', route: '/logistica' };
  }
  if (haystack.includes('/finanzas') || haystack.includes('tesorer') || haystack.includes('caja')) {
    return { module: 'Finanzas y Tesorería', route: '/finanzas' };
  }
  if (haystack.includes('/accounting') || haystack.includes('contab')) {
    return { module: 'Contabilidad', route: '/accounting' };
  }
  if (haystack.includes('/crm') || haystack.includes('cotiz') || haystack.includes('quote')) {
    return { module: 'CRM y Cotizaciones', route: '/crm' };
  }
  if (haystack.includes('/directorio')) {
    return { module: 'Directorio', route: '/directorio' };
  }
  if (haystack.includes('/rrhh') || haystack.includes('planilla') || haystack.includes('recursos humanos')) {
    return { module: 'Recursos Humanos', route: '/rrhh' };
  }
  if (haystack.includes('/management') || haystack.includes('gerencia')) {
    return { module: 'Gerencia y Dirección', route: '/management' };
  }
  if (haystack.includes('/institutional') || haystack.includes('institucional')) {
    return { module: 'Institucional', route: '/institutional' };
  }
  if (haystack.includes('/superadmin')) {
    return { module: 'Administración', route: '/superadmin' };
  }
  if (haystack.includes('/login') || haystack.includes('sesión') || haystack.includes('sesion') || haystack.includes('auth')) {
    return { module: 'Login y Seguridad', route: '/login' };
  }

  return { module: 'Sistema General', route: '/' };
}

function inferSeverity(route: string, message: string): QaSeverity {
  const msg = message.toLowerCase();
  if (
    route === '/login' ||
    route === '/billing' ||
    route === '/compras' ||
    route === '/finanzas' ||
    msg.includes('pageerror') ||
    msg.includes('500') ||
    msg.includes('timeout') ||
    msg.includes('duplic')
  ) {
    return 'ALTA';
  }
  if (msg.includes('visible') || msg.includes('expect')) {
    return 'MEDIA';
  }
  return 'BAJA';
}

function buildRecommendation(route: string, errorMessage: string): string {
  const msg = errorMessage.toLowerCase();
  if (msg.includes('timeout')) {
    return `Verificar tiempos de carga, consultas a Supabase y estado de hidratación en ${route} dentro del entorno Studio (rama test).`;
  }
  if (msg.includes('pageerror')) {
    return `Revisar la consola del navegador en ${route} para corregir la excepción JavaScript no capturada antes de promover cambios a main.`;
  }
  if (route === '/login') {
    return 'Confirmar disponibilidad de Supabase Auth, redirecciones de middleware y renderizado del formulario de acceso en /login.';
  }
  if (route === '/billing') {
    return 'Validar guardias de sesión, reglas de fondo base de caja y carga del selector de productos en /billing.';
  }
  if (route === '/compras') {
    return 'Revisar bloqueos contra doble envío en recepción de facturas/órdenes de compra para prevenir duplicados en /compras.';
  }
  return `Reproducir el flujo fallido en ${route} en la rama test, revisar el trace de Playwright y corregir antes de aprobar a main.`;
}

/**
 * Reporter de Playwright en tiempo real para NexWay ERP — Oficina Virtual QA.
 *
 * Se activa cuando `QA_SUPABASE_LIVE=1` (o `true`) y transmite eventos en vivo
 * hacia las tablas `public.qa_runs`, `public.qa_events` y `public.qa_findings`.
 * Nunca modifica la rama `main` y degrada limpiamente si las tablas aún no existen.
 */
export default class SupabaseQaReporter implements Reporter {
  private enabled = false;
  private supabaseUrl = '';
  private supabaseKey = '';
  private targetUrl = DEFAULT_STUDIO_URL;
  private branch = 'test';
  private runId: string | null = null;
  private totalTests = 0;
  private passedTests = 0;
  private failedTests = 0;
  private findings: FindingCandidate[] = [];
  private queue: Promise<void> = Promise.resolve();
  private warnedDisabled = false;

  constructor() {
    const liveFlag = (process.env.QA_SUPABASE_LIVE || '').toLowerCase();
    if (liveFlag !== '1' && liveFlag !== 'true') {
      return;
    }

    const dotEnv = loadDotEnvIfPresent();
    this.supabaseUrl = (
      process.env.QA_SUPABASE_URL ||
      process.env.NEXT_PUBLIC_SUPABASE_URL ||
      dotEnv.QA_SUPABASE_URL ||
      dotEnv.NEXT_PUBLIC_SUPABASE_URL ||
      DEFAULT_SUPABASE_URL
    ).replace(/\/$/, '');

    this.supabaseKey =
      process.env.QA_SUPABASE_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      dotEnv.QA_SUPABASE_KEY ||
      dotEnv.SUPABASE_SERVICE_ROLE_KEY ||
      dotEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      '';

    const requestedBranch = (process.env.QA_BRANCH || 'test').trim();
    if (requestedBranch === 'main') {
      console.warn(
        '[QA Office Reporter] Rama "main" protegida: forzando registro en rama "test".'
      );
      this.branch = 'test';
    } else {
      this.branch = requestedBranch || 'test';
    }

    if (!this.supabaseKey) {
      console.warn(
        '[QA Office Reporter] QA_SUPABASE_LIVE=1 pero falta QA_SUPABASE_KEY / SUPABASE_SERVICE_ROLE_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY. Ejecución local sin transmisión en vivo.'
      );
      return;
    }

    this.enabled = true;
  }

  private enqueue(task: () => Promise<void>): void {
    if (!this.enabled) return;
    this.queue = this.queue.then(task).catch((err) => {
      this.disableWithWarning(
        err instanceof Error ? err.message : String(err)
      );
    });
  }

  private disableWithWarning(reason: string): void {
    this.enabled = false;
    if (this.warnedDisabled) return;
    this.warnedDisabled = true;
    console.warn(`[QA Office Reporter] Transmisión en vivo pausada: ${reason}`);
  }

  private async rest<T = unknown>(
    method: 'POST' | 'PATCH',
    tableAndQuery: string,
    body: Record<string, unknown>,
    preferReturn = false
  ): Promise<T | null> {
    const res = await fetch(`${this.supabaseUrl}/rest/v1/${tableAndQuery}`, {
      method,
      headers: {
        apikey: this.supabaseKey,
        Authorization: `Bearer ${this.supabaseKey}`,
        'Content-Type': 'application/json',
        Prefer: preferReturn ? 'return=representation' : 'return=minimal',
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const text = await res.text();
      if (text.includes('PGRST205')) {
        throw new Error(
          'Las tablas qa_runs / qa_events / qa_findings aún no existen en Supabase. Ejecute primero supabase/migrations/20261231_qa_virtual_office.sql en el SQL Editor.'
        );
      }
      if (res.status === 401 || res.status === 403) {
        throw new Error(
          `Permiso denegado (${res.status}) por RLS o clave inválida al escribir en ${tableAndQuery}. Verifique las políticas RLS o use SUPABASE_SERVICE_ROLE_KEY.`
        );
      }
      throw new Error(`HTTP ${res.status} en ${tableAndQuery}: ${text.slice(0, 240)}`);
    }

    if (!preferReturn) return null;
    return (await res.json()) as T;
  }

  private async emitEvent(event: {
    agent_name: QaAgentName;
    module: string;
    route: string;
    action: string;
    status: QaEventStatus;
    duration_ms?: number;
  }): Promise<void> {
    if (!this.runId || !this.enabled) return;
    await this.rest('POST', 'qa_events', {
      run_id: this.runId,
      agent_name: event.agent_name,
      module: event.module,
      route: event.route,
      action: event.action,
      status: event.status,
      duration_ms: Math.max(0, Math.round(event.duration_ms ?? 0)),
    });
  }

  onBegin(config: FullConfig, suite: Suite): void {
    if (!this.enabled) return;

    this.totalTests = suite.allTests().length;
    this.targetUrl =
      process.env.E2E_BASE_URL ||
      config.projects[0]?.use?.baseURL ||
      DEFAULT_STUDIO_URL;

    const existingRunId = (process.env.QA_RUN_ID || '').trim();

    this.enqueue(async () => {
      if (existingRunId) {
        this.runId = existingRunId;
        await this.rest('PATCH', `qa_runs?id=eq.${encodeURIComponent(existingRunId)}`, {
          status: 'running' as QaRunStatus,
          target_url: this.targetUrl,
          branch: this.branch,
          total_tests: this.totalTests,
          passed_tests: 0,
          failed_tests: 0,
          started_at: new Date().toISOString(),
          finished_at: null,
        });
      } else {
        const rows = await this.rest<Array<{ id: string }>>(
          'POST',
          'qa_runs',
          {
            status: 'running' as QaRunStatus,
            target_url: this.targetUrl,
            branch: this.branch,
            total_tests: this.totalTests,
            passed_tests: 0,
            failed_tests: 0,
            started_at: new Date().toISOString(),
          },
          true
        );
        this.runId = rows?.[0]?.id ?? null;
      }

      if (this.runId) {
        console.log(
          `[QA Office Reporter] Corrida en vivo iniciada (run_id=${this.runId}) -> ${this.targetUrl}`
        );
        await this.emitEvent({
          agent_name: 'playwright',
          module: 'Sistema General',
          route: '/',
          action: `Iniciando auditoría Playwright (${this.totalTests} pruebas) en Studio (rama ${this.branch})`,
          status: 'info',
        });
      }
    });
  }

  onTestBegin(test: TestCase): void {
    if (!this.enabled) return;
    const { module, route } = inferModuleAndRoute(test);
    this.enqueue(async () => {
      await this.emitEvent({
        agent_name: 'playwright',
        module,
        route,
        action: `Probando: ${test.title}`,
        status: 'running',
      });
    });
  }

  onTestEnd(test: TestCase, result: TestResult): void {
    if (!this.enabled) return;
    const { module, route } = inferModuleAndRoute(test);
    const isPassed = result.status === 'passed';
    const isSkipped = result.status === 'skipped';

    if (isPassed) {
      this.passedTests += 1;
    } else if (!isSkipped) {
      this.failedTests += 1;
      const rawErr =
        result.error?.message ||
        result.errors?.[0]?.message ||
        `Prueba finalizó con estado "${result.status}".`;
      const cleanErr = stripAnsi(rawErr).slice(0, 600);
      this.findings.push({
        severity: inferSeverity(route, cleanErr),
        category: result.status === 'timedOut' ? 'Rendimiento / Timeout' : 'Error / Proceso',
        module,
        route,
        title: `Fallo en prueba: ${test.title}`,
        description: cleanErr,
        recommendation: buildRecommendation(route, cleanErr),
      });
    }

    // Collect live employee/custom events emitted via test.info().annotations ({ type: 'qa-event' })
    const customEvents: Array<{
      agent_name: QaAgentName;
      module: string;
      route: string;
      action: string;
      status: QaEventStatus;
      duration_ms?: number;
    }> = [];
    for (const ann of test.annotations) {
      if (ann.type !== 'qa-event' || !ann.description) continue;
      try {
        const parsed = JSON.parse(ann.description) as Partial<{
          agent_name: QaAgentName;
          module: string;
          route: string;
          action: string;
          status: QaEventStatus;
          duration_ms: number;
        }>;
        if (!parsed.action) continue;
        customEvents.push({
          agent_name: parsed.agent_name === 'auditor' ? 'auditor' : 'playwright',
          module: parsed.module || module,
          route: parsed.route || route,
          action: String(parsed.action).slice(0, 320),
          status:
            parsed.status === 'info' ||
            parsed.status === 'running' ||
            parsed.status === 'passed' ||
            parsed.status === 'warning' ||
            parsed.status === 'failed'
              ? parsed.status
              : 'info',
          duration_ms: parsed.duration_ms ?? result.duration,
        });
      } catch {
        // Ignore malformed custom events
      }
    }

    // Collect structured advisory findings (mejoras de flujo, rendimiento, UX, red) emitted via test.info().annotations
    let advisoryCount = 0;
    for (const ann of test.annotations) {
      if (ann.type !== 'qa-finding' || !ann.description) continue;
      try {
        const parsed = JSON.parse(ann.description) as Partial<FindingCandidate>;
        const severity: QaSeverity =
          parsed.severity === 'ALTA' || parsed.severity === 'MEDIA' || parsed.severity === 'BAJA'
            ? parsed.severity
            : 'MEDIA';
        this.findings.push({
          severity,
          category: parsed.category || 'Mejora / Flujo',
          module: parsed.module || module,
          route: parsed.route || route,
          title: (parsed.title || `Observación en ${module}`).slice(0, 180),
          description: (parsed.description || '').slice(0, 700),
          recommendation: (parsed.recommendation || buildRecommendation(route, parsed.description || '')).slice(0, 500),
        });
        advisoryCount += 1;
      } catch {
        // Ignore malformed annotation payloads
      }
    }

    const status: QaEventStatus = isPassed
      ? advisoryCount > 0
        ? 'warning'
        : 'passed'
      : isSkipped
        ? 'warning'
        : 'failed';

    const action = isPassed
      ? `OK: ${test.title}`
      : isSkipped
        ? `Omitida: ${test.title}`
        : `Fallo detectado en: ${test.title}`;

    this.enqueue(async () => {
      for (const ev of customEvents) {
        await this.emitEvent(ev);
      }

      await this.emitEvent({
        agent_name: 'playwright',
        module,
        route,
        action,
        status,
        duration_ms: result.duration,
      });

      if (this.runId) {
        await this.rest('PATCH', `qa_runs?id=eq.${encodeURIComponent(this.runId)}`, {
          passed_tests: this.passedTests,
          failed_tests: this.failedTests,
        });
      }
    });
  }

  async onEnd(result: FullResult): Promise<void> {
    if (!this.enabled) return;

    this.enqueue(async () => {
      if (!this.runId) return;

      await this.emitEvent({
        agent_name: 'auditor',
        module: 'Auditoría QA',
        route: '/',
        action: `Recibiendo trazas del Agente 1 (${this.passedTests}/${this.totalTests} aprobadas) y validando procesos...`,
        status: 'running',
        duration_ms: result.duration,
      });

      if (this.findings.length > 0) {
        for (const finding of this.findings) {
          await this.rest('POST', 'qa_findings', {
            run_id: this.runId,
            severity: finding.severity,
            category: finding.category,
            module: finding.module,
            route: finding.route,
            title: finding.title,
            description: finding.description,
            recommendation: finding.recommendation,
            status: 'abierto',
          });

          await this.emitEvent({
            agent_name: 'auditor',
            module: finding.module,
            route: finding.route,
            action: `Hallazgo [${finding.severity}] registrado: ${finding.title}`,
            status: finding.severity === 'ALTA' ? 'failed' : 'warning',
          });
        }
      } else {
        await this.emitEvent({
          agent_name: 'auditor',
          module: 'Auditoría QA',
          route: '/',
          action: `Auditoría finalizada sin incidencias (${this.passedTests}/${this.totalTests} pruebas OK en rama ${this.branch}).`,
          status: 'passed',
          duration_ms: result.duration,
        });
      }

      const finalStatus: QaRunStatus =
        this.failedTests > 0 || result.status === 'failed' || result.status === 'timedout'
          ? 'failed'
          : 'completed';

      await this.rest('PATCH', `qa_runs?id=eq.${encodeURIComponent(this.runId)}`, {
        status: finalStatus,
        total_tests: this.totalTests,
        passed_tests: this.passedTests,
        failed_tests: this.failedTests,
        finished_at: new Date().toISOString(),
      });

      console.log(
        `[QA Office Reporter] Corrida sincronizada en Supabase (run_id=${this.runId}, status=${finalStatus}, hallazgos=${this.findings.length}).`
      );
    });

    await this.queue;
  }
}
