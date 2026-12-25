import { NextRequest, NextResponse } from 'next/server';
import { getAdminSupabase } from '@/lib/tenant-plan-server';
import { requireServerRole } from '@/lib/security/server-rbac';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const auth = await requireServerRole(req, ['ADMIN', 'ENCARGADO']);
  if (!auth.ok) return auth.response;

  try {
    const body = await req.json().catch(() => ({}));
    const entityType = String(body?.entityType || '').trim().toLowerCase();
    const id = String(body?.id || '').trim();

    if (!id || (entityType !== 'warehouse' && entityType !== 'branch')) {
      return NextResponse.json(
        { ok: false, error: 'Parámetros inválidos (entityType debe ser warehouse o branch).' },
        { status: 400 }
      );
    }

    const sb = getAdminSupabase();

    if (entityType === 'warehouse') {
      // 1. Verificar que no tenga cajas vinculadas en pos_stations
      const { data: stRow } = await sb
        .from('system_config')
        .select('value')
        .eq('key', 'pos_stations')
        .maybeSingle();
      const stations = Array.isArray(stRow?.value) ? stRow.value : [];
      const linkedStations = stations.filter(
        (s: any) => s?.warehouse_id === id || s?.backup_warehouse_id === id
      );
      if (linkedStations.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            error: `Esta bodega está vinculada a la(s) caja(s): ${linkedStations.map((s: any) => s.name).join(', ')}. Desvincúlala primero.`,
          },
          { status: 409 }
        );
      }

      // 2. Verificar que no tenga existencias > 0
      const { data: positiveStock } = await sb
        .from('inventory_stock')
        .select('sku, quantity')
        .eq('warehouse_id', id)
        .gt('quantity', 0)
        .limit(5);

      if (Array.isArray(positiveStock) && positiveStock.length > 0) {
        return NextResponse.json(
          {
            ok: false,
            error: `No se puede eliminar: aún tiene existencias positivas (${positiveStock.length}+ SKU con stock > 0). Traslada el inventario a otra bodega primero.`,
          },
          { status: 409 }
        );
      }

      // 3. Limpiar registros residuales en stock <= 0 para evitar bloqueo FK innecesario
      await sb.from('inventory_stock').delete().eq('warehouse_id', id).lte('quantity', 0);

      // 4. Eliminar la bodega confirmando que realmente se borró
      const { data: deletedRows, error: delErr } = await sb
        .from('warehouses')
        .delete()
        .eq('id', id)
        .select('id');

      if (delErr) {
        if (delErr.code === '23503' || /foreign key/i.test(delErr.message || '')) {
          return NextResponse.json(
            {
              ok: false,
              error:
                'No se puede borrar físicamente porque tiene historial de compras, ventas o traslados registrados. Para preservar la auditoría contable, puedes renombrarla o dejarla sin caja asignada.',
            },
            { status: 409 }
          );
        }
        return NextResponse.json(
          { ok: false, error: delErr.message || 'No se pudo eliminar la bodega.' },
          { status: 400 }
        );
      }

      if (!deletedRows || deletedRows.length === 0) {
        return NextResponse.json(
          { ok: false, error: 'No se encontró la bodega o no se eliminó ningún registro.' },
          { status: 404 }
        );
      }

      // 5. Limpiar su rol en warehouse_roles_map si existía
      try {
        const { data: roleRow } = await sb
          .from('system_config')
          .select('value')
          .eq('key', 'warehouse_roles_map')
          .maybeSingle();
        if (roleRow?.value && typeof roleRow.value === 'object' && id in (roleRow.value as any)) {
          const nextMap = { ...(roleRow.value as Record<string, any>) };
          delete nextMap[id];
          await sb
            .from('system_config')
            .upsert({ key: 'warehouse_roles_map', value: nextMap }, { onConflict: 'key' });
        }
      } catch {
        // ignore cleanup error
      }

      return NextResponse.json({ ok: true, deletedId: id });
    }

    // entityType === 'branch'
    const { data: linkedWh } = await sb
      .from('warehouses')
      .select('id, name')
      .eq('branch_id', id)
      .limit(5);

    if (Array.isArray(linkedWh) && linkedWh.length > 0) {
      return NextResponse.json(
        {
          ok: false,
          error: `No se puede eliminar la sucursal: tiene ${linkedWh.length} bodega(s) asignada(s) (${linkedWh.map((w: any) => w.name).join(', ')}). Reasígnalas o elimínalas primero.`,
        },
        { status: 409 }
      );
    }

    const { data: deletedBranch, error: brDelErr } = await sb
      .from('branches')
      .delete()
      .eq('id', id)
      .select('id');

    if (brDelErr) {
      if (brDelErr.code === '23503' || /foreign key/i.test(brDelErr.message || '')) {
        return NextResponse.json(
          {
            ok: false,
            error:
              'No se puede borrar esta sucursal porque tiene ventas, compras o usuarios históricos asociados.',
          },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { ok: false, error: brDelErr.message || 'No se pudo eliminar la sucursal.' },
        { status: 400 }
      );
    }

    if (!deletedBranch || deletedBranch.length === 0) {
      return NextResponse.json(
        { ok: false, error: 'No se encontró la sucursal o no se eliminó ningún registro.' },
        { status: 404 }
      );
    }

    return NextResponse.json({ ok: true, deletedId: id });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, error: err?.message || 'Error interno al eliminar registro.' },
      { status: 500 }
    );
  }
}
