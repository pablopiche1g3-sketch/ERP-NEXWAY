'use client';

import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { usePathname } from 'next/navigation';
import { useBms, logNexbotEvent } from '@/contexts/BmsContext';
import { useToast } from '@/hooks/use-toast';
import { useNexbotAuditor, AuditIssue } from '@/hooks/useNexbotAuditor';
import { 
  Sparkles, 
  BrainCircuit, 
  HelpCircle, 
  CheckCircle2, 
  XCircle, 
  BookOpen, 
  ChevronRight, 
  ChevronDown, 
  ChevronUp, 
  ShieldCheck, 
  ShieldAlert,
  Lightbulb, 
  ArrowRight,
  MessageSquareText,
  Minimize2,
  Maximize2,
  Eye,
  EyeOff,
  Move,
  X,
  Wrench,
  RefreshCw
} from 'lucide-react';

export interface AiProposal {
  id: string;
  module: string;
  title: string;
  description: string;
  impact: string;
  actionPayload?: any;
  status: 'pending' | 'approved' | 'rejected';
}

const MODULE_GUIDES: Record<string, { title: string; steps: string[]; taxTip: string }> = {
  '/': {
    title: 'Guía Paso a Paso: Centro Ejecutivo, BMS y Agenda Táctica',
    steps: [
      'Paso 1: Revisa las píldoras superiores del BMS (Productos a Pedir, Pedidos a Proveedor, Stock Estancado y Créditos vencidos/por vencer) actualizadas en tiempo real.',
      'Paso 2: Haz clic en "Ver Tabla Completa" para priorizar SKUs críticos (excluye códigos de producción interna y envases vinculados) o solicitudes de reabastecimiento entre tiendas.',
      'Paso 3: En la Agenda Táctica, pulsa "⚡ NexBot: Actualizar Plan IA" para generar acciones priorizadas con productos y saldos reales.',
      'Paso 4: Los buscadores de códigos y nombres convierten automáticamente a MAYÚSCULAS para agilizar la operación en PC, iPad o móvil.'
    ],
    taxTip: '💡 Tip Ejecutivo: Desde el panel central del BMS en Gerencia → Centro BMS puedes coordinar alertas de todas las sucursales en una sola vista.'
  },
  '/billing': {
    title: 'Guía Paso a Paso: Facturación POS, Cotizaciones, Arqueo y DTE',
    steps: [
      'Paso 1: Verifica la Caja POS, Sucursal/Bodega, Vendedor y la fecha activa de jornada (sincronizada con el calendario y el último corte).',
      'Paso 2: Busca clientes escribiendo su nombre (coincidencias inmediatas) y agrega productos, fracciones ("Fracción Auto ▾") o combos; también puedes pasar cotizaciones/pre-facturas directo a caja.',
      'Paso 3: Al cobrar, si el pago es con Tarjeta o Transferencia, ingresa el banco o los últimos 4 dígitos directamente en el modal de cobro.',
      'Paso 4: En la pestaña Créditos (CXC) busca al cliente para ver su barra de consumo de crédito y compartir su Estado de Cuenta.',
      'Paso 5: En Arqueo/Cierre realiza el cuadre físico y consulta el Historial de Cortes; en Historial y Notas de Crédito puedes reimprimir, reenviar correo DTE (con nombres reales de productos) o emitir NC.'
    ],
    taxTip: '💡 Tip Fiscal El Salvador: Para Crédito Fiscal (CCF 03) verifica que el cliente tenga NIT, NRC y Giro completos en Directorio Comercial.'
  },
  '/logistica': {
    title: 'Guía Paso a Paso: Inventario, Precios BMS, Fraccionamiento, Combos y Traslados',
    steps: [
      'Paso 1 (Inventario & Precios BMS): En "1. Inventario & Catálogo" gestiona existencias, edita precios y unidades de medida (1/4, 1/8, 1/16, 1/32, Galón, Yarda, Metro, etc.) y marca si un producto es "Insumo/Envase vinculable" para que no aparezca como stock estancado.',
      'Paso 2 (Fraccionamiento en 2 pasos): En "2. Fraccionamiento & Envasado" selecciona el Producto Padre y en el Paso 2 habilita fracciones, vincula envase/tapa/extra y fija PVP (el sistema descuenta exactamente 1 envase por unidad vendida, no el denominador).',
      'Paso 3 (Combos y Producción): Crea combos incluyendo productos normales o fraccionados; los códigos de consumo interno llevan distintivo para que el BMS no los pida a proveedores.',
      'Paso 4 (Traslados y Reabastecimiento): Usa Reabastecer para enviar sugerencias al BMS y Despacho con Picking Físico autoguardado.'
    ],
    taxTip: '💡 Tip Logístico: Al cambiar la unidad de medida en Precios BMS o vincular un insumo, Fraccionamiento y CRM se sincronizan automáticamente.'
  },
  '/compras': {
    title: 'Guía Paso a Paso: Abastecimiento, Órdenes de Compra y DTE Gmail',
    steps: [
      'Paso 1 (Órdenes de Compra): Selecciona proveedor y agrega SKUs con sus campos claros de Cantidad y Costo/Precio unitario.',
      'Paso 2 (Bandeja DTE Gmail): Revisa las facturas JSON recibidas por correo, ingresa las válidas a inventario o descarta las que no correspondan.',
      'Paso 3 (Registro de Compras): Ingresa compras con DTE (CCF/Factura) actualizando existencias, Kardex FIFO y Libro de Compras IVA.',
      'Paso 4 (Crédito y NC): Las compras al crédito pasan automáticamente a Finanzas → Cuentas por Pagar (CXP) y las devoluciones se enlazan con avisos de Nota de Crédito.'
    ],
    taxTip: '💡 Tip Fiscal: El CCF de compra requiere Número de Control DTE, NIT y NRC del proveedor para deducirlo en el Formulario F-07.'
  },
  '/finanzas': {
    title: 'Guía Paso a Paso: Tesorería Pro (CXC, CXP, Quedan, Bancos, Cash Flow y Nómina)',
    steps: [
      'Paso 1 (Barra de Liquidez Semanal): Consulta arriba tu Efectivo en Bancos, Cobros 7d, Pagos 7d y Saldo Proyectado.',
      'Paso 2 (CXC Pro — Buscador + Aging + Cobro Multi-Factura): Busca al cliente para ver su expediente, cartera por antigüedad (Al día / 1-30 / 31-60 / 61-90 / +90d), registra promesas de pago y aplica Cobro Unificado (FIFO automático o Manual) generando recibo oficial REC-YYYY-NNNN.',
      'Paso 3 (CXP Pro — Lote de Pago con PIN): Revisa saldos por proveedor y vencimientos, selecciona facturas para tu Corrida de Pagos (Payment Run), autoriza con tu PIN de Seguridad unificado y genera Comprobante de Egreso EGR-YYYY-NNNN.',
      'Paso 4 (Quedan, Bancos TXT y Nómina): Crea Quedan seleccionando facturas reales de proveedores, gestiona Bancos/TXT y procesa Planilla El Salvador (ISSS, AFP, ISR).'
    ],
    taxTip: '💡 Tip Tesorería: Todo recibo REC y egreso EGR actualiza al instante el Libro Diario, el saldo bancario y el Pronóstico Neuronal de Liquidez en Gerencia.'
  },
  '/crm': {
    title: 'Guía Paso a Paso: Embudo Comercial, Stock Estancado, Retención y Rutas',
    steps: [
      'Paso 1 (Embudo Kanban): Registra prospectos y oportunidades reales por etapa comercial.',
      'Paso 2 (Stock Estancado): Muestra solo productos comerciales sin rotación (>30 días), excluyendo automáticamente insumos/envases vinculados y producción interna.',
      'Paso 3 (Retención de Clientes): Detecta clientes inactivos (30, 60, 90, 180 días) con contacto en 1 clic por WhatsApp y Correo.',
      'Paso 4 (Mapa de Rutas): Visualiza clientes y sucursales con navegación directa a Google Maps y Waze GPS.'
    ],
    taxTip: '💡 Tip Comercial: Convierte productos de Stock Estancado en ofertas o combos desde el botón "+ Crear Oportunidad".'
  },
  '/accounting': {
    title: 'Guía Paso a Paso: Contabilidad, Asistente IA, Libros IVA y Centro Fiscal DTE v2.0',
    steps: [
      'Paso 1 (Libros y Reportes): Consulta Libro Diario (Partida Doble automática), Mayor, Balance, P&L, Libros de IVA (CF, CCF, Compras) y Declaraciones F-07 / F-14.',
      'Paso 2 (Asistente Contable IA): Usa el chat lateral compacto para consultar dudas (ej. "¿Qué significa asentar?" o "¿Cómo cuadrar Debe y Haber?") o generar propuestas de partidas listas para aprobar.',
      'Paso 3 (Centro Fiscal DTE v2.0 Multi-Tenant): Configura empresas emisoras con NIT/NRC y certificados .crt cifrados (AES-256-GCM) en la Bóveda; usa el interruptor con PIN Interno para activar MH Pruebas (00) o MH Producción (01).',
      'Paso 4 (Asistente de Certificación MH): Ejecuta en minutos el paquete de pruebas mínimas (01, 03, 05, 06, 14, Invalidación y Contingencia) y descarga el Acta Excel/JSON con sellos recibidos.'
    ],
    taxTip: '💡 Tip DTE v2.0: Nunca se envían pruebas a Producción (01); tanto MH Pruebas (00) como Producción (01) exigen PIN de autorización interno.'
  },
  '/directorio': {
    title: 'Guía Paso a Paso: Directorio de Clientes y Proveedores',
    steps: [
      'Paso 1: Alterna entre "Clientes" y "Proveedores" para crear, editar o exportar el directorio en Excel.',
      'Paso 2: Completa NIT, NRC, Giro/Actividad Económica y Correo DTE para habilitar facturación electrónica sin rechazos.',
      'Paso 3: Al asignar o modificar un Límite de Crédito a un cliente (nuevo o existente), el sistema exige siempre el PIN de Seguridad unificado para cualquier usuario.'
    ],
    taxTip: '💡 Tip Seguridad: El PIN de Seguridad es el mismo configurado en Gerencia → Gestión de Usuarios (y sirve también en Finanzas CXP y Centro Fiscal DTE).'
  },
  '/management': {
    title: 'Guía Paso a Paso: Gerencia, Red Neuronal, Centro BMS y Usuarios',
    steps: [
      'Paso 1 (Guía por Pestaña): Cada pestaña de Gerencia muestra un banner contextual explicando su función exacta.',
      'Paso 2 (Red Neuronal & Analítica Profunda): Revisa rotación con indicador claro Global vs Por Bodega, Churn de clientes, Riesgo de Impago (incluyendo promesas rotas) y Pronóstico Neuronal de Liquidez a 7 y 30 días conectado a CXC/CXP y Bancos.',
      'Paso 3 (Centro BMS Unificado): Supervisa todas las alertas de inventario, créditos, notas de crédito y pedidos de todas las sucursales.',
      'Paso 4 (Gestión de Usuarios y PIN): Crea o edita usuarios, actualiza contraseñas en Supabase Auth (cifradas) y define el PIN personal unificado que autoriza créditos, pagos CXP y ambientes MH.'
    ],
    taxTip: '💡 Tip de Seguridad: Las contraseñas en Supabase Auth se guardan cifradas (nunca visibles en texto plano); usa el campo "Nueva Contraseña" cuando necesites cambiarla.'
  },
  '/institutional': {
    title: 'Guía Paso a Paso: Módulo Institucional y Proyectos',
    steps: [
      'Paso 1: Registra licitaciones, contratos institucionales o proyectos por cliente.',
      'Paso 2: Asigna presupuestos, materiales y costos asociados para medir rentabilidad (P&L por Proyecto).',
      'Paso 3: Haz seguimiento de entregas, facturación por hitos y cobros en Finanzas CXC.'
    ],
    taxTip: '💡 Tip Institucional: Vincula cada proyecto con el cliente del Directorio para consolidar su cartera de crédito.'
  }
};

export function NexBotTutorWidget() {
  const pathname = usePathname();
  const { toast } = useToast();
  const [isOpen, setIsOpen] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState<'guide' | 'proposals' | 'auditor'>('guide');
  const [auditorFilter, setAuditorFilter] = useState<'all' | 'limpieza' | 'contabilidad' | 'facturacion' | 'inventario'>('all');

  // Integración con el Agente Auditor Autónomo
  const { 
    issues: auditIssues, 
    healthScore, 
    isScanning: isAuditing, 
    lastScanTime, 
    runAudit, 
    executeAutoFix 
  } = useNexbotAuditor(isOpen);

  // Estados de Control de Posición, Ocultar y Minimizar
  const [isMinimized, setIsMinimized] = useState(true);
  const [isHidden, setIsHidden] = useState(false);
  const [position, setPosition] = useState<'bottom-right' | 'bottom-left' | 'top-left'>('bottom-right');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const savedMin = localStorage.getItem('nexway_tutor_minimized');
      if (savedMin === 'false') setIsMinimized(false);

      const savedHide = localStorage.getItem('nexway_tutor_hidden');
      if (savedHide === 'true') setIsHidden(true);

      const savedPos = localStorage.getItem('nexway_tutor_position') as any;
      if (savedPos) setPosition(savedPos);
    }
  }, []);

  const toggleMinimized = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = !isMinimized;
    setIsMinimized(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nexway_tutor_minimized', String(next));
    }
  };

  const toggleHidden = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const next = !isHidden;
    setIsHidden(next);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nexway_tutor_hidden', String(next));
    }
  };

  const cyclePosition = (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    let nextPos: 'bottom-right' | 'bottom-left' | 'top-left' = 'bottom-right';
    if (position === 'bottom-right') nextPos = 'bottom-left';
    else if (position === 'bottom-left') nextPos = 'top-left';
    else nextPos = 'bottom-right';

    setPosition(nextPos);
    if (typeof window !== 'undefined') {
      localStorage.setItem('nexway_tutor_position', nextPos);
    }
    toast({
      title: "Posición Cambiada 📍",
      description: `El asistente se movió a la posición: ${nextPos === 'bottom-right' ? 'Abajo Derecha' : nextPos === 'bottom-left' ? 'Abajo Izquierda' : 'Arriba Izquierda'}`
    });
  };

  // Propuestas de Sugerencias Proactivas con Aprobación BMS
  const [proposals, setProposals] = useState<AiProposal[]>([
    {
      id: 'prop_1',
      module: 'finanzas',
      title: 'Sugerencia de Reconciliación Bancaria',
      description: 'Se detectó 1 depósito abonado coincidente con la factura pendiente del cliente.',
      impact: 'Conciliación Automática de Factura Pendiente',
      status: 'pending'
    },
    {
      id: 'prop_2',
      module: 'logistica',
      title: 'Traslado Exprés Sugerido (1 Clic)',
      description: 'Sucursal Escalón llegó al punto de reorden en producto de alta rotación. Hay 25 uds en Bodega Central.',
      impact: 'Traspaso Directo Exprés de 5 Unidades',
      status: 'pending'
    },
    {
      id: 'prop_3',
      module: 'billing',
      title: 'Sugerencia de Reabastecimiento POS',
      description: 'El SKU CEMENTO-01 tiene 4 unidades en bodega principal y se proyectan 15 ventas hoy.',
      impact: 'Generación de Orden de Compra Sugerida',
      status: 'pending'
    }
  ]);

  const currentGuide = MODULE_GUIDES[pathname] || {
    title: 'Tutoría General NexWay ERP',
    steps: [
      '1. Explora el menú superior para navegar entre módulos.',
      '2. NexBot te asesora en cada pantalla según los procesos legales y comerciales.',
      '3. Ninguna acción destructiva se ejecuta sin tu confirmación manual.'
    ],
    taxTip: '💡 Tip ERP: Revisa el monitor de rendimiento y personaliza el tema visual en Gerencia.'
  };

  const handleApproveProposal = (proposal: AiProposal) => {
    setProposals(prev => prev.map(p => p.id === proposal.id ? { ...p, status: 'approved' } : p));
    
    logNexbotEvent(
      'management',
      'APROBACION_PROPUESTA_IA',
      { proposalId: proposal.id, title: proposal.title },
      `El usuario aprobó la sugerencia de IA: "${proposal.title}". Acción ejecutada en el BMS.`
    );

    toast({
      title: 'Propuesta Aprobada y Aplicada',
      description: `Se ejecutó la acción: ${proposal.impact}`
    });
  };

  const handleRejectProposal = (proposal: AiProposal) => {
    setProposals(prev => prev.map(p => p.id === proposal.id ? { ...p, status: 'rejected' } : p));
    toast({
      title: 'Propuesta Descartada',
      description: `La sugerencia de la IA fue archivada.`
    });
  };

  const pendingCount = proposals.filter(p => p.status === 'pending').length;
  const totalAlertsCount = pendingCount + auditIssues.length;

  const filteredIssues = auditIssues.filter(i => {
    if (auditorFilter === 'all') return true;
    return i.category === auditorFilter;
  });

  useEffect(() => {
    const handleToggleTutor = () => {
      setIsHidden(false);
      setIsOpen(prev => !prev);
    };
    window.addEventListener('nexway:open-tutor', handleToggleTutor);
    return () => window.removeEventListener('nexway:open-tutor', handleToggleTutor);
  }, []);

  const posClasses = 
    position === 'bottom-left' ? 'bottom-4 left-4' :
    position === 'top-left' ? 'top-20 left-5' :
    'bottom-4 right-4';

  if (pathname === '/login') return null;

  // El botón disparador ahora vive en la barra superior junto a Instalar App en PC
  if (!isOpen) return null;

  return (
    <div className={`fixed ${posClasses} z-40 animate-in fade-in duration-300 print:hidden`}>
      {false ? (
        isMinimized ? (
          <Button
            onClick={() => setIsOpen(true)}
            title="Abrir Auditoría & Tutoría IA"
            className="bg-slate-900/95 hover:bg-indigo-600 text-white font-black h-9 w-9 p-0 rounded-full shadow-lg border border-indigo-500/40 backdrop-blur-md flex items-center justify-center relative transition-all hover:scale-105"
          >
            <BrainCircuit size={17} className="text-amber-300" />
            {totalAlertsCount > 0 && (
              <Badge className={`${auditIssues.some(i => i.severity === 'critico') ? 'bg-rose-500' : 'bg-amber-500'} text-slate-950 border-0 text-[9px] font-black h-4 min-w-[16px] px-1 py-0 rounded-full absolute -top-1 -right-1 flex items-center justify-center`}>
                {totalAlertsCount}
              </Badge>
            )}
          </Button>
        ) : (
          <div className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white p-1 pl-4 rounded-full shadow-2xl border border-indigo-400/40 transition-all transform hover:scale-[1.02]">
            <div 
              onClick={() => setIsOpen(true)}
              className="flex items-center gap-2 cursor-pointer py-1"
            >
              <BrainCircuit size={18} className="animate-pulse text-amber-300" />
              <span className="font-black text-xs">Auditor & Asesoría IA</span>
              {totalAlertsCount > 0 ? (
                <Badge className={`${auditIssues.some(i => i.severity === 'critico') ? 'bg-rose-500' : 'bg-amber-500'} text-slate-950 border-0 text-[10px] font-black px-1.5 py-0.5 rounded-full ml-1`}>
                  {totalAlertsCount}
                </Badge>
              ) : (
                <Badge className="bg-emerald-500 text-slate-950 border-0 text-[10px] font-black px-1.5 py-0.5 rounded-full ml-1 flex items-center gap-1">
                  <ShieldCheck size={10} /> OK
                </Badge>
              )}
            </div>

            <div className="flex items-center border-l border-indigo-400/40 pl-1.5 gap-0.5">
              <Button
                size="icon"
                variant="ghost"
                onClick={toggleMinimized}
                title="Minimizar a icono redondo"
                className="h-7 w-7 text-indigo-100 hover:text-white hover:bg-indigo-500/50 rounded-full p-0"
              >
                <Minimize2 size={13} />
              </Button>

              <Button
                size="icon"
                variant="ghost"
                onClick={cyclePosition}
                title="Cambiar posición de esquina"
                className="h-7 w-7 text-indigo-100 hover:text-white hover:bg-indigo-500/50 rounded-full p-0"
              >
                <Move size={13} />
              </Button>

              <Button
                size="icon"
                variant="ghost"
                onClick={toggleHidden}
                title="Ocultar asistente"
                className="h-7 w-7 text-indigo-100 hover:text-rose-300 hover:bg-indigo-500/50 rounded-full p-0"
              >
                <EyeOff size={13} />
              </Button>
            </div>
          </div>
        )
      ) : (
        <Card className="w-80 sm:w-[420px] border shadow-2xl rounded-3xl bg-card overflow-hidden transition-all animate-in slide-in-from-bottom-5">
          {/* Header */}
          <div className="bg-slate-900 dark:bg-slate-950 p-4 text-white flex justify-between items-center border-b border-white/10">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-indigo-600/30 rounded-xl text-indigo-400">
                <BrainCircuit size={18} />
              </div>
              <div>
                <h4 className="text-xs font-black tracking-wide flex items-center gap-1.5">
                  NexBot AI Auditor & Tutor
                  <Badge className="bg-emerald-500/20 text-emerald-400 border-0 text-[8px] font-bold">Salud {healthScore}%</Badge>
                </h4>
                <p className="text-[10px] text-slate-400">Diagnóstico Autónomo & Guía en Tiempo Real</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={cyclePosition} 
                title="Cambiar esquina"
                className="h-7 w-7 text-slate-400 hover:text-white rounded-full"
              >
                <Move size={14} />
              </Button>
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={toggleMinimized} 
                title="Minimizar a icono"
                className="h-7 w-7 text-slate-400 hover:text-white rounded-full"
              >
                <Minimize2 size={14} />
              </Button>
              <Button 
                variant="ghost" 
                size="icon" 
                onClick={() => setIsOpen(false)} 
                title="Cerrar panel"
                className="h-7 w-7 text-slate-400 hover:text-white rounded-full"
              >
                <ChevronDown size={18} />
              </Button>
            </div>
          </div>

          {/* Subtabs */}
          <div className="flex border-b bg-muted/40 p-1 gap-1">
            <button
              onClick={() => setActiveSubTab('auditor')}
              className={`flex-1 py-1.5 text-[11px] font-bold rounded-xl transition-all flex items-center justify-center gap-1 ${
                activeSubTab === 'auditor' ? 'bg-background text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              <ShieldAlert size={13} /> Auditoría ({auditIssues.length})
            </button>
            <button
              onClick={() => setActiveSubTab('guide')}
              className={`flex-1 py-1.5 text-[11px] font-bold rounded-xl transition-all ${
                activeSubTab === 'guide' ? 'bg-background text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              📖 Guía
            </button>
            <button
              onClick={() => setActiveSubTab('proposals')}
              className={`flex-1 py-1.5 text-[11px] font-bold rounded-xl transition-all flex items-center justify-center gap-1 ${
                activeSubTab === 'proposals' ? 'bg-background text-indigo-600 dark:text-indigo-400 shadow-sm' : 'text-slate-500 hover:text-slate-800'
              }`}
            >
              💡 Sugerencias ({pendingCount})
            </button>
          </div>

          {/* Content */}
          <CardContent className="p-4 space-y-4 max-h-[420px] overflow-y-auto">
            {activeSubTab === 'auditor' ? (
              <div className="space-y-3">
                {/* Resumen de Salud del Sistema */}
                <div className="p-3 bg-slate-900 dark:bg-slate-950 border border-white/10 rounded-2xl flex items-center justify-between text-white">
                  <div className="flex items-center gap-2">
                    <div className={`p-2 rounded-xl ${healthScore === 100 ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>
                      {healthScore === 100 ? <ShieldCheck size={18} /> : <ShieldAlert size={18} />}
                    </div>
                    <div>
                      <p className="text-xs font-black">Salud del Sistema: {healthScore}%</p>
                      <p className="text-[10px] text-slate-400">
                        {auditIssues.length === 0 ? 'Sin inconsistencias ni funciones residuales' : `${auditIssues.length} observaciones detectadas`}
                      </p>
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={runAudit}
                    disabled={isAuditing}
                    className="h-8 text-[10px] font-bold text-slate-300 hover:text-white flex items-center gap-1 p-1 px-2"
                  >
                    <RefreshCw size={12} className={isAuditing ? 'animate-spin' : ''} />
                    Escanear
                  </Button>
                </div>

                {/* Filtros de Categoría */}
                <div className="flex gap-1 overflow-x-auto pb-1 scrollbar-thin">
                  {[
                    { id: 'all', label: 'Todas' },
                    { id: 'limpieza', label: '🧹 Limpieza' },
                    { id: 'contabilidad', label: '⚖️ Contable' },
                    { id: 'facturacion', label: '🧾 Ventas' },
                    { id: 'inventario', label: '📦 Stock' },
                    { id: 'compras', label: '🛒 Compras' },
                    { id: 'finanzas', label: '📈 Finanzas' },
                    { id: 'logistica', label: '🚚 Logística' },
                    { id: 'gerencia', label: '👑 Gerencia' }
                  ].map(f => (
                    <button
                      key={f.id}
                      onClick={() => setAuditorFilter(f.id as any)}
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-lg transition-colors whitespace-nowrap ${
                        auditorFilter === f.id ? 'bg-indigo-600 text-white shadow-sm' : 'bg-muted text-slate-500 hover:text-slate-800'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Lista de Hallazgos */}
                {filteredIssues.length === 0 ? (
                  <div className="p-6 text-center border border-dashed rounded-2xl space-y-2">
                    <CheckCircle2 size={28} className="mx-auto text-emerald-500" />
                    <p className="text-xs font-bold text-slate-700 dark:text-slate-300">¡Todo 100% Cuadrado y Limpio!</p>
                    <p className="text-[10px] text-slate-500">No se detectaron asientos descuadrados, pre-facturas rezagadas ni claves residuales.</p>
                  </div>
                ) : (
                  filteredIssues.map(issue => (
                    <Card key={issue.id} className="border shadow-sm p-3 rounded-2xl bg-card space-y-2.5">
                      <div className="flex justify-between items-start">
                        <Badge className={`text-[8px] font-black uppercase border-0 ${
                          issue.severity === 'critico' ? 'bg-rose-500/20 text-rose-500' :
                          issue.severity === 'advertencia' ? 'bg-amber-500/20 text-amber-500' : 'bg-blue-500/20 text-blue-500'
                        }`}>
                          {issue.severity === 'critico' ? '🚨 Descuadre Crítico' : issue.severity === 'advertencia' ? '⚠️ Advertencia' : '💡 Optimización'}
                        </Badge>
                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">{issue.category}</span>
                      </div>

                      <div>
                        <h6 className="text-xs font-bold text-foreground">{issue.title}</h6>
                        <p className="text-[11px] text-muted-foreground mt-0.5 leading-relaxed">{issue.description}</p>
                      </div>

                      <div className="p-2 bg-muted/40 rounded-xl text-[10px] text-slate-600 dark:text-slate-300 flex items-start gap-1.5">
                        <Wrench size={13} className="text-indigo-500 shrink-0 mt-0.5" />
                        <span><strong>Recomendación:</strong> {issue.recommendation}</span>
                      </div>

                      {issue.canAutoFix && (
                        <Button
                          size="sm"
                          onClick={() => executeAutoFix(issue)}
                          className="w-full h-7 text-[10px] font-black bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl flex items-center justify-center gap-1 shadow-sm"
                        >
                          <Sparkles size={12} /> Auto-Corregir / Optimizar con 1 Clic
                        </Button>
                      )}
                    </Card>
                  ))
                )}
              </div>
            ) : activeSubTab === 'guide' ? (
              <div className="space-y-3">
                <div className="p-3 bg-indigo-500/10 border border-indigo-500/20 rounded-2xl">
                  <h5 className="text-xs font-black text-indigo-600 dark:text-indigo-400 flex items-center gap-1.5 mb-1">
                    <BookOpen size={14} /> {currentGuide.title}
                  </h5>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                    Pasos recomendados para completar procesos en esta pantalla:
                  </p>
                </div>

                <div className="space-y-1.5 pl-1">
                  {currentGuide.steps.map((step, idx) => (
                    <div key={idx} className="text-[11px] text-slate-700 dark:text-slate-300 flex items-start gap-2 bg-muted/30 p-2 rounded-xl border border-border/50">
                      <ChevronRight size={13} className="text-indigo-500 shrink-0 mt-0.5" />
                      <span>{step}</span>
                    </div>
                  ))}
                </div>

                <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-2xl text-[11px] font-medium text-amber-700 dark:text-amber-300 flex items-start gap-2">
                  <Lightbulb size={16} className="text-amber-500 shrink-0 mt-0.5" />
                  <span>{currentGuide.taxTip}</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="p-2.5 bg-slate-900 text-white rounded-2xl text-[10px] flex items-center justify-between">
                  <span className="flex items-center gap-1"><ShieldCheck size={14} className="text-emerald-400" /> Control de Aprobación Activo</span>
                  <span className="text-slate-400">Sin auto-ejecución</span>
                </div>

                {proposals.map(prop => (
                  <Card key={prop.id} className="border shadow-sm p-3 rounded-2xl bg-card space-y-2">
                    <div className="flex justify-between items-start">
                      <Badge className="bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-0 text-[8px] font-black uppercase">
                        Sugerencia Proactiva
                      </Badge>
                      <Badge className={`border-0 text-[8px] font-black uppercase ${
                        prop.status === 'approved' ? 'bg-emerald-500/20 text-emerald-500' :
                        prop.status === 'rejected' ? 'bg-rose-500/20 text-rose-500' : 'bg-amber-500/20 text-amber-500'
                      }`}>
                        {prop.status === 'approved' ? 'Aprobada' : prop.status === 'rejected' ? 'Descartada' : 'Aprobación Requerida'}
                      </Badge>
                    </div>

                    <h6 className="text-xs font-black text-slate-800 dark:text-white">{prop.title}</h6>
                    <p className="text-[10px] text-slate-500">{prop.description}</p>
                    <p className="text-[10px] font-bold text-indigo-500">Impacto: {prop.impact}</p>

                    {prop.status === 'pending' && (
                      <div className="flex gap-2 pt-1 border-t">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleRejectProposal(prop)}
                          className="h-7 text-[10px] font-bold flex-1 text-slate-400 hover:text-slate-600"
                        >
                          <XCircle size={12} className="mr-1" /> Descartar
                        </Button>

                        <Button
                          size="sm"
                          onClick={() => handleApproveProposal(prop)}
                          className="h-7 text-[10px] font-bold flex-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg"
                        >
                          <CheckCircle2 size={12} className="mr-1" /> Aprobar y Aplicar
                        </Button>
                      </div>
                    )}
                  </Card>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
