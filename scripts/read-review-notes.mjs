#!/usr/bin/env node
/**
 * Lector rápido del Bloc de Revisión del Administrador (Supabase -> system_config: erp_admin_review_notepad).
 *
 * Uso:
 *   node scripts/read-review-notes.mjs                  -> Muestra notas pendientes y en_plan
 *   node scripts/read-review-notes.mjs --all            -> Muestra todas las notas
 *   node scripts/read-review-notes.mjs --json           -> Salida JSON limpia
 *   node scripts/read-review-notes.mjs --mark <ID> <pendiente|en_plan|completado|descartado> [nota]
 *
 * REGLA OBLIGATORIA: Este lector es solo para inspeccionar observaciones y proponer un PLAN.
 * Nunca modificar código del ERP sin aprobación explícita del administrador.
 */

import fs from 'node:fs';
import path from 'node:path';

const CONFIG_KEY = 'erp_admin_review_notepad';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return {};
  const content = fs.readFileSync(envPath, 'utf8');
  const vars = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

const fileEnv = loadEnvLocal();
const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || fileEnv.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/+$/, '');
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  fileEnv.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  fileEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  '';

if (!supabaseUrl || !supabaseKey) {
  console.error('Error: No se encontraron NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY en .env.local.');
  process.exit(1);
}

const headers = {
  apikey: supabaseKey,
  Authorization: `Bearer ${supabaseKey}`,
  'Content-Type': 'application/json',
};

async function fetchNotes() {
  const url = `${supabaseUrl}/rest/v1/system_config?key=eq.${encodeURIComponent(CONFIG_KEY)}&select=value`;
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Supabase HTTP ${res.status}: ${await res.text()}`);
  }
  const rows = await res.json();
  const raw = rows?.[0]?.value;
  const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.notes) ? raw.notes : [];
  return arr;
}

async function saveNotes(notes) {
  const url = `${supabaseUrl}/rest/v1/system_config?on_conflict=key`;
  const payload = {
    key: CONFIG_KEY,
    value: {
      version: 1,
      lastUpdatedAt: new Date().toISOString(),
      notes,
    },
  };
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      Prefer: 'resolution=merge-duplicates,return=minimal',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error(`Error guardando en Supabase HTTP ${res.status}: ${await res.text()}`);
  }
}

async function main() {
  const args = process.argv.slice(2);
  const showAll = args.includes('--all');
  const asJson = args.includes('--json');
  const markIdx = args.indexOf('--mark');

  const notes = await fetchNotes();

  if (markIdx !== -1) {
    const id = args[markIdx + 1];
    const newStatus = args[markIdx + 2];
    const resolutionNote = args.slice(markIdx + 3).join(' ').trim();
    const validStatuses = ['pendiente', 'en_plan', 'completado', 'descartado'];
    if (!id || !validStatuses.includes(newStatus)) {
      console.error('Uso: node scripts/read-review-notes.mjs --mark <ID> <pendiente|en_plan|completado|descartado> [nota]');
      process.exit(1);
    }
    const found = notes.find((n) => n.id === id);
    if (!found) {
      console.error(`No se encontró la nota con ID: ${id}`);
      process.exit(1);
    }
    const updated = notes.map((n) =>
      n.id === id
        ? {
            ...n,
            status: newStatus,
            updatedAt: new Date().toISOString(),
            ...(resolutionNote ? { resolutionNote } : {}),
          }
        : n
    );
    await saveNotes(updated);
    console.log(`OK: Nota ${id} actualizada a estado "${newStatus}".`);
    return;
  }

  const filtered = showAll
    ? notes
    : notes.filter((n) => n.status === 'pendiente' || n.status === 'en_plan');

  if (asJson) {
    console.log(JSON.stringify(filtered, null, 2));
    return;
  }

  if (filtered.length === 0) {
    console.log('=== BLOC DE REVISIÓN ADMIN ===');
    console.log(showAll ? 'No hay notas registradas.' : 'No hay notas pendientes ni en plan.');
    return;
  }

  console.log(`=== BLOC DE REVISIÓN ADMIN (${filtered.length} ${showAll ? 'total' : 'pendientes/en plan'}) ===\n`);
  filtered.forEach((n, idx) => {
    const dt = n.createdAt ? new Date(n.createdAt).toLocaleString('es-SV') : '';
    console.log(
      `${idx + 1}. [${String(n.priority || 'media').toUpperCase()} | ${n.category || 'mejora_ui'} | ${n.status || 'pendiente'}] ${n.moduleLabel || n.route || '/'} (${n.route || '/'})`
    );
    console.log(`   ID: ${n.id} | Dispositivo: ${n.deviceInfo || 'N/A'} | Autor: ${n.authorEmail || 'admin'} | Fecha: ${dt}`);
    console.log(`   Observación: ${n.note}`);
    if (n.resolutionNote) {
      console.log(`   Resolución: ${n.resolutionNote}`);
    }
    console.log('');
  });
}

main().catch((err) => {
  console.error('Error leyendo el Bloc de Revisión:', err.message);
  process.exit(1);
});
