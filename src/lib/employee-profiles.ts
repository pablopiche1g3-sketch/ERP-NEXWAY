import { supabase } from '@/supabase/client';
import { loadPrintBranding, printHtmlDocument } from '@/lib/print-engine';

export const EMPLOYEE_DOSSIERS_CONFIG_KEY = 'erp_employee_dossiers';

export interface EmployeeAttachment {
  id: string;
  kind: 'CV' | 'DUI' | 'CONTRATO' | 'OTRO';
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  url: string;
  uploadedAt: string;
}

export interface EmployeeDossier {
  email: string;
  fullName: string;
  dui: string;
  nit: string;
  personalPhone: string;
  companyPhone: string;
  personalEmail: string;
  address: string;
  jobTitle: string;
  department: string;
  hireDate: string;
  contractType: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  baseSalaryRef: string;
  employmentStatus: 'ACTIVO' | 'BAJA';
  terminationDate: string;
  terminationReason: string;
  notes: string;
  attachments: EmployeeAttachment[];
  updatedAt: string;
}

export function createEmptyDossier(email: string, fullName = ''): EmployeeDossier {
  return {
    email: email.toLowerCase().trim(),
    fullName,
    dui: '',
    nit: '',
    personalPhone: '',
    companyPhone: '',
    personalEmail: '',
    address: '',
    jobTitle: '',
    department: '',
    hireDate: '',
    contractType: 'Tiempo Indefinido',
    emergencyContactName: '',
    emergencyContactPhone: '',
    baseSalaryRef: '',
    employmentStatus: 'ACTIVO',
    terminationDate: '',
    terminationReason: '',
    notes: '',
    attachments: [],
    updatedAt: new Date().toISOString(),
  };
}

export async function loadEmployeeDossiers(): Promise<Record<string, EmployeeDossier>> {
  let localMap: Record<string, EmployeeDossier> = {};
  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(EMPLOYEE_DOSSIERS_CONFIG_KEY);
      if (raw) localMap = JSON.parse(raw);
    } catch {}
  }

  try {
    const { data } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', EMPLOYEE_DOSSIERS_CONFIG_KEY)
      .maybeSingle();

    if (data?.value && typeof data.value === 'object') {
      const merged = { ...localMap, ...(data.value as Record<string, EmployeeDossier>) };
      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem(EMPLOYEE_DOSSIERS_CONFIG_KEY, JSON.stringify(merged));
        } catch {}
      }
      return merged;
    }
  } catch {}

  return localMap;
}

export async function saveEmployeeDossier(
  dossier: EmployeeDossier,
  existingMap?: Record<string, EmployeeDossier>
): Promise<Record<string, EmployeeDossier>> {
  const key = dossier.email.toLowerCase().trim();
  const baseMap = existingMap ? { ...existingMap } : await loadEmployeeDossiers();
  const updated: Record<string, EmployeeDossier> = {
    ...baseMap,
    [key]: {
      ...dossier,
      email: key,
      updatedAt: new Date().toISOString(),
    },
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(EMPLOYEE_DOSSIERS_CONFIG_KEY, JSON.stringify(updated));
    } catch {}
  }

  const { error } = await supabase
    .from('system_config')
    .upsert({ key: EMPLOYEE_DOSSIERS_CONFIG_KEY, value: updated }, { onConflict: 'key' });

  if (error) {
    throw error;
  }

  return updated;
}

/**
 * Sube un documento del colaborador (CV PDF, imagen DUI, contrato) a Supabase Storage
 * con respaldo seguro Data-URL (hasta 2.5 MB) si el bucket no existe en el entorno actual.
 */
export async function uploadEmployeeAttachment(
  email: string,
  file: File,
  kind: EmployeeAttachment['kind']
): Promise<EmployeeAttachment> {
  const maxBytes = 4 * 1024 * 1024;
  if (file.size > maxBytes) {
    throw new Error('El archivo supera el tamaño máximo permitido (4 MB).');
  }

  const safeEmailSlug = email.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 40);
  const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const storagePath = `employee-dossiers/${safeEmailSlug}/${Date.now()}_${safeFileName}`;

  let finalUrl = '';

  // Intentar subir a buckets habituales de Supabase Storage
  for (const bucket of ['company-assets', 'documents', 'public']) {
    try {
      const { error: uploadErr } = await supabase.storage
        .from(bucket)
        .upload(storagePath, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
      if (!uploadErr) {
        const { data: pub } = supabase.storage.from(bucket).getPublicUrl(storagePath);
        if (pub?.publicUrl) {
          finalUrl = pub.publicUrl;
          break;
        }
      }
    } catch {}
  }

  // Fallback seguro si no hay bucket público configurado (hasta 2.5 MB)
  if (!finalUrl) {
    if (file.size > 2.5 * 1024 * 1024) {
      throw new Error('Para archivos mayores a 2.5 MB se requiere un bucket de Supabase Storage configurado.');
    }
    finalUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('No se pudo leer el archivo adjunto.'));
      reader.readAsDataURL(file);
    });
  }

  return {
    id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    kind,
    fileName: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
    url: finalUrl,
    uploadedAt: new Date().toISOString(),
  };
}

export async function printEmployeeDossierPdf(dossier: EmployeeDossier, roleLabel: string) {
  const branding = await loadPrintBranding('billing');
  const esc = (v: any) =>
    String(v ?? '—')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"/><title>Ficha de Personal</title>
    <style>@page{size:letter;margin:16mm;}body{font-family:Segoe UI,Arial,sans-serif;color:#0f172a;margin:0;font-size:12px;}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:12px;}
    .box{border:1px solid #cbd5e1;border-radius:8px;padding:10px;}
    .lbl{font-size:10px;text-transform:uppercase;color:#64748b;font-weight:700;}
    .val{font-size:12px;font-weight:700;margin-top:2px;}
    </style></head><body>
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid #4f46e5;padding-bottom:10px;">
      <div>
        <div style="font-size:16px;font-weight:900;">${esc(branding.companyName || 'ERP NEXWAY')}</div>
        <div style="font-size:12px;color:#4f46e5;font-weight:800;">EXPEDIENTE INTERNO DEL COLABORADOR</div>
      </div>
      <div style="text-align:right;">
        <span style="padding:4px 10px;border-radius:999px;font-weight:800;font-size:11px;background:${dossier.employmentStatus === 'BAJA' ? '#fee2e2;color:#b91c1c' : '#dcfce7;color:#15803d'};">
          ${dossier.employmentStatus === 'BAJA' ? 'PERSONAL DE BAJA' : 'PERSONAL ACTIVO'}
        </span>
      </div>
    </div>
    <h2 style="margin:14px 0 4px 0;font-size:18px;">${esc(dossier.fullName)}</h2>
    <div style="color:#475569;">${esc(dossier.jobTitle || roleLabel)} · ${esc(dossier.email)}</div>
    <div class="grid">
      <div class="box"><div class="lbl">Documento de Identidad (DUI)</div><div class="val">${esc(dossier.dui || 'No registrado')}</div></div>
      <div class="box"><div class="lbl">NIT</div><div class="val">${esc(dossier.nit || 'No registrado')}</div></div>
      <div class="box"><div class="lbl">Teléfono Personal</div><div class="val">${esc(dossier.personalPhone || 'No registrado')}</div></div>
      <div class="box"><div class="lbl">Teléfono Empresa</div><div class="val">${esc(dossier.companyPhone || 'No registrado')}</div></div>
      <div class="box"><div class="lbl">Correo Personal</div><div class="val">${esc(dossier.personalEmail || 'No registrado')}</div></div>
      <div class="box"><div class="lbl">Correo Corporativo (ERP)</div><div class="val">${esc(dossier.email)}</div></div>
      <div class="box"><div class="lbl">Cargo / Departamento</div><div class="val">${esc([dossier.jobTitle, dossier.department].filter(Boolean).join(' · ') || 'No registrado')}</div></div>
      <div class="box"><div class="lbl">Fecha de Ingreso / Contrato</div><div class="val">${esc([dossier.hireDate, dossier.contractType].filter(Boolean).join(' · ') || 'No registrado')}</div></div>
      <div class="box" style="grid-column:span 2;"><div class="lbl">Dirección de Residencia</div><div class="val">${esc(dossier.address || 'No registrada')}</div></div>
      <div class="box" style="grid-column:span 2;"><div class="lbl">Contacto de Emergencia</div><div class="val">${esc([dossier.emergencyContactName, dossier.emergencyContactPhone].filter(Boolean).join(' · ') || 'No registrado')}</div></div>
    </div>
    ${dossier.employmentStatus === 'BAJA' ? `<div class="box" style="margin-top:12px;border-color:#fca5a5;background:#fef2f2;"><div class="lbl" style="color:#b91c1c;">Registro de Baja / Retiro</div><div class="val">Fecha: ${esc(dossier.terminationDate || '—')} · Motivo: ${esc(dossier.terminationReason || '—')}</div></div>` : ''}
    ${dossier.notes ? `<div class="box" style="margin-top:12px;"><div class="lbl">Observaciones Internas de Gerencia</div><div class="val" style="font-weight:500;">${esc(dossier.notes)}</div></div>` : ''}
    <div style="margin-top:14px;font-size:11px;color:#475569;">
      <strong>Documentos adjuntos en expediente (${dossier.attachments.length}):</strong>
      ${dossier.attachments.length > 0 ? dossier.attachments.map((a) => `${esc(a.kind)}: ${esc(a.fileName)}`).join(' · ') : 'Ninguno'}
    </div>
  </body></html>`;

  printHtmlDocument(html, `Expediente ${dossier.fullName}`);
}

export async function exportEmployeeDossiersExcel(
  users: Array<{ email: string; full_name: string; role: string; status: string }>,
  dossiersMap: Record<string, EmployeeDossier>
) {
  const XLSX = await import('xlsx');
  const rows = users.map((u) => {
    const d = dossiersMap[u.email.toLowerCase().trim()];
    return {
      Nombre: d?.fullName || u.full_name,
      Rol_ERP: u.role,
      Estado_Cuenta: u.status === 'suspended' ? 'SUSPENDIDO / BAJA' : 'ACTIVO',
      Estado_Laboral: d?.employmentStatus || (u.status === 'suspended' ? 'BAJA' : 'ACTIVO'),
      DUI: d?.dui || '',
      NIT: d?.nit || '',
      Correo_ERP: u.email,
      Correo_Personal: d?.personalEmail || '',
      Telefono_Personal: d?.personalPhone || '',
      Telefono_Empresa: d?.companyPhone || '',
      Cargo: d?.jobTitle || '',
      Departamento: d?.department || '',
      Fecha_Ingreso: d?.hireDate || '',
      Contacto_Emergencia: [d?.emergencyContactName, d?.emergencyContactPhone].filter(Boolean).join(' - '),
      CV_y_Adjuntos: d?.attachments?.length || 0,
      Fecha_Baja: d?.terminationDate || '',
      Motivo_Baja: d?.terminationReason || '',
    };
  });

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  XLSX.utils.book_append_sheet(wb, ws, 'Expedientes Personal');
  XLSX.writeFile(wb, `Control_Personal_ERP_${new Date().toISOString().slice(0, 10)}.xlsx`);
}
