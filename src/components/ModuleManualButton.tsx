'use client';

import React from 'react';
import { BookOpen } from 'lucide-react';
import { Button } from '@/components/ui/button';

export type ErpManualModuleKey =
  | 'rrhh'
  | 'billing'
  | 'compras'
  | 'logistica'
  | 'finanzas'
  | 'accounting'
  | 'institutional';

interface ManualSection {
  title: string;
  steps: string[];
  tip?: string;
}

const MODULE_MANUALS: Record<
  ErpManualModuleKey,
  { title: string; subtitle: string; sections: ManualSection[] }
> = {
  rrhh: {
    title: 'Manual de Recursos Humanos y Planilla',
    subtitle: 'Guía paso a paso para gestionar colaboradores, planillas, prestaciones y liquidaciones.',
    sections: [
      {
        title: '1. Expedientes de Colaboradores',
        steps: [
          'Los usuarios registrados en el ERP aparecen automáticamente; usa "Nuevo Colaborador" para personal sin cuenta de sistema (bodegueros, motoristas, ayudantes).',
          'Haz clic en "Ficha" para completar DUI, NIT, ISSS, AFP/NUP, fecha de ingreso, sucursal, puesto y salario base mensual.',
          'La fecha de ingreso es clave: el sistema la usa para calcular automáticamente antigüedad, aguinaldo, vacaciones y liquidaciones.',
        ],
        tip: 'Si un colaborador de tiempo completo en Planilla tiene salario menor al mínimo legal vigente ($408.80 en Comercio/Servicios), el sistema mostrará una alerta automática.',
      },
      {
        title: '2. Planilla, Préstamos y Comisiones',
        steps: [
          'En la pestaña "Planilla" encontrarás 4 sub-áreas: 1. Planilla (corrida quincenal/mensual), 2. Préstamos (anticipos en cuotas), 3. Comisiones y Metas, y 4. Historial.',
          'Si registraste horas extras o permisos sin goce en el mes, presiona "Importar Extras / Permisos" antes de generar la planilla.',
          'Elige cuenta de pago, verifica el neto a pagar y confirma para generar las boletas (6 por hoja) y el asiento contable automático.',
        ],
      },
      {
        title: '3. Organigrama y Prestaciones',
        steps: [
          'Visualiza la distribución de personal por sucursal con su costo real mensual (salario + ISSS patronal 7.5% + AFP patronal 8.75% + INCAF 1% si aplica + provisiones).',
          'Revisa el cálculo automático de Aguinaldo (ventana 1 oct – 20 dic, corte 12 dic, exento de ISR hasta $1,500) y Vacaciones (15 días + 30% recargo).',
          'Usa "Exportar Excel (.xlsx)" para entregar el reporte a contabilidad o gerencia.',
        ],
      },
      {
        title: '4. Horas Extras y Permisos',
        steps: [
          'Registra horas extras diurnas (2.0×), nocturnas (2.5×) o asuetos/descansos laborados (2.0×).',
          'Registra incapacidades ISSS (el sistema separa automáticamente días 1–3 al 75% empresa y día 4+ subsidio ISSS), permisos con goce o sin goce.',
        ],
      },
      {
        title: '5. Liquidaciones y Finiquitos',
        steps: [
          'Selecciona al colaborador, el tipo de terminación (despido sin causa, renuncia voluntaria ≥2 años o renuncia ordinaria) y la fecha de retiro.',
          'El simulador pre-llena salario, fecha de ingreso y saldo de préstamos pendientes.',
          'Presiona "Imprimir Finiquito (Carta)" para emitir la hoja formal con firmas de Empleador y Colaborador.',
        ],
      },
      {
        title: '6. Tablero Ejecutivo',
        steps: [
          'Selecciona cualquier mes para analizar el % de Nómina sobre Ventas por sucursal y el ROI de cada colaborador.',
          'Define metas mensuales por vendedor y exporta el archivo tabular limpio para Excel o Power BI.',
        ],
      },
    ],
  },
  billing: {
    title: 'Manual de Facturación y POS',
    subtitle: 'Guía rápida para emitir DTE, cotizaciones, combos, créditos y cierres de caja.',
    sections: [
      {
        title: '1. Emisión de Factura / Crédito Fiscal',
        steps: [
          'Selecciona el cliente (puedes abrir su Ficha 360° lateral para ver límite de crédito, deuda y productos frecuentes).',
          'Escanea o busca productos; si el cliente tiene Lista de Precios Especiales se aplicará automáticamente.',
          'Los combos se facturan como 1 solo bloque con el nombre del combo, descontando automáticamente sus componentes reales en inventario.',
        ],
      },
      {
        title: '2. Cotizaciones y Pase a Caja',
        steps: [
          'Crea cotizaciones rápidas con PIN de vendedor, envíalas por WhatsApp o Correo en 1 clic y pásalas a Caja cuando el cliente confirme.',
        ],
      },
      {
        title: '3. Cierre Diario y Arqueo',
        steps: [
          'Abre turno con tu PIN de seguridad y realiza el conteo de efectivo al cierre para registrar diferencias y dejar listo el siguiente día.',
        ],
      },
    ],
  },
  compras: {
    title: 'Manual de Compras y Abastecimiento',
    subtitle: 'Circuito formal de Hojas de Pedido, Orden de Compra con PIN y Recepción.',
    sections: [
      {
        title: '1. Hojas de Pedido y Orden de Compra',
        steps: [
          'Bodega y Sala de Ventas mantienen hojas separadas agrupadas por proveedor.',
          'Usa "Emitir + PIN (1 clic)" o "+ Nueva OC Directa" para generar la Orden de Compra formal y autorizarla con PIN.',
          'Envía el respaldo en PDF por Correo o WhatsApp, o descarga el Excel con formato oficial.',
        ],
      },
      {
        title: '2. Recepción y Asignación por Bodega/Sala',
        steps: [
          'Ingresa la factura directa o importa el DTE desde la Bandeja de Correo.',
          'Asigna cada producto (o todos en 1 clic) a su Bodega o Sala de Ventas por sucursal antes de cerrar la compra.',
        ],
      },
    ],
  },
  logistica: {
    title: 'Manual de Logística e Inventario',
    subtitle: 'Catálogo, carga masiva CSV/Excel, Cajas Principales, traslados y conteo diario.',
    sections: [
      {
        title: '1. Carga Masiva de Productos',
        steps: [
          'Descarga la plantilla CSV UTF-8 o Excel. Para catálogos mayores a 10,000 códigos, guarda desde Excel como CSV UTF-8.',
          'Sube el archivo: el sistema deduplica códigos repetidos y envía en lotes de 500 con reintento automático.',
        ],
      },
      {
        title: '2. Cajas Principales (Caja Matriz → Sala + Bodega)',
        steps: [
          'Crea cada Caja principal y desglosa su Sala de Venta (POS) y su Bodega de Respaldo.',
        ],
      },
      {
        title: '3. Conteo Diario y Combos',
        steps: [
          'Registra conteos físicos diarios; los ajustes quedan en Bitácora y los faltantes pueden enviarse en 1 clic a Abastecimiento.',
        ],
      },
    ],
  },
  finanzas: {
    title: 'Manual de Finanzas, CXC y CXP',
    subtitle: 'Control de cartera de clientes, pagos a proveedores, bancos y flujo de caja.',
    sections: [
      {
        title: '1. Cuentas por Cobrar y Pagar',
        steps: [
          'Registra abonos de clientes, quedan y autorizaciones de pago a proveedores con enlace automático a Libro Diario.',
        ],
      },
    ],
  },
  accounting: {
    title: 'Manual de Contabilidad y Libros IVA',
    subtitle: 'Partidas dobles, balance, anexos F07 y cierre de períodos fiscales.',
    sections: [
      {
        title: '1. Libros IVA y Cierre Mensual',
        steps: [
          'Verifica el Libro Diario, genera los anexos CSV para el Ministerio de Hacienda y cierra el período mensual para proteger registros.',
        ],
      },
    ],
  },
  institutional: {
    title: 'Manual de Módulo Institucional',
    subtitle: 'Licitaciones, órdenes de compra, remisiones parciales, facturación e invalidaciones.',
    sections: [
      {
        title: '1. Remisiones, Facturas e Invalidación',
        steps: [
          'Carga la orden institucional desde Excel, emite Notas de Remisión (incluso entregas parciales) y factura contra lo entregado.',
          'Si necesitas anular una factura, usa "Invalidar" con motivo y PIN: la remisión vinculada se libera automáticamente.',
        ],
      },
    ],
  },
};

interface ModuleManualButtonProps {
  moduleKey: ErpManualModuleKey;
  label?: string;
  compact?: boolean;
}

export function ModuleManualButton({
  moduleKey,
  label = 'Manual',
  compact = false,
}: ModuleManualButtonProps) {
  const handleOpenManual = () => {
    const manual = MODULE_MANUALS[moduleKey];
    if (!manual || typeof window === 'undefined') return;

    const sectionsHtml = manual.sections
      .map(
        (sec) => `
        <section class="sec">
          <h2>${sec.title}</h2>
          <ol>
            ${sec.steps.map((st) => `<li>${st}</li>`).join('')}
          </ol>
          ${sec.tip ? `<div class="tip"><strong>Recomendación:</strong> ${sec.tip}</div>` : ''}
        </section>
      `
      )
      .join('');

    const html = `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${manual.title} — ERP-NEXWAY</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif;
      margin: 0;
      padding: 32px 20px;
      background: #f8fafc;
      color: #0f172a;
      line-height: 1.55;
    }
    .wrap {
      max-width: 860px;
      margin: 0 auto;
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      overflow: hidden;
      box-shadow: 0 10px 30px rgba(15, 23, 42, 0.06);
    }
    header {
      background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%);
      color: #ffffff;
      padding: 24px 28px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      flex-wrap: wrap;
    }
    header h1 { margin: 0; font-size: 20px; font-weight: 800; }
    header p { margin: 6px 0 0; font-size: 13px; color: #cbd5e1; }
    .print-btn {
      background: #10b981;
      color: #ffffff;
      border: none;
      border-radius: 10px;
      padding: 9px 16px;
      font-weight: 700;
      font-size: 12px;
      cursor: pointer;
    }
    .print-btn:hover { background: #059669; }
    main { padding: 24px 28px; }
    .sec {
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px 20px;
      margin-bottom: 16px;
      background: #ffffff;
    }
    .sec h2 {
      margin: 0 0 10px;
      font-size: 15px;
      color: #1e40af;
      font-weight: 800;
    }
    .sec ol { margin: 0; padding-left: 20px; font-size: 13.5px; color: #334155; }
    .sec li { margin-bottom: 6px; }
    .tip {
      margin-top: 10px;
      padding: 10px 12px;
      border-radius: 8px;
      background: #ecfdf5;
      border: 1px solid #a7f3d0;
      color: #065f46;
      font-size: 12.5px;
    }
    footer {
      text-align: center;
      padding: 14px 20px;
      font-size: 11px;
      color: #64748b;
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
    }
    @media print {
      body { background: #ffffff; padding: 0; }
      .wrap { border: none; box-shadow: none; }
      .print-btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>${manual.title}</h1>
        <p>${manual.subtitle}</p>
      </div>
      <button class="print-btn" onclick="window.print()">Imprimir / Guardar PDF</button>
    </header>
    <main>
      ${sectionsHtml}
    </main>
    <footer>
      ERP-NEXWAY · Manual Operativo Oficial · Generado desde el sistema
    </footer>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank', 'noopener,noreferrer');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  return (
    <Button
      type="button"
      size="sm"
      variant="outline"
      onClick={handleOpenManual}
      className={`${compact ? 'h-8 px-2.5 text-[11px]' : 'h-9 px-3 text-xs'} rounded-xl font-bold border-sky-500/40 text-sky-700 dark:text-sky-300 bg-sky-500/5 hover:bg-sky-500/15 gap-1.5`}
      title="Abrir manual operativo HTML de este módulo en una nueva pestaña"
    >
      <BookOpen size={13} />
      <span>{label}</span>
    </Button>
  );
}
