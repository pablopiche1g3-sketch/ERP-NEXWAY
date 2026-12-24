import { supabase } from '@/supabase/client';
import { loadProductFractionRules } from '@/lib/product-fraction-rules';

export const INTERNAL_SUPPLY_SKUS_KEY = 'internal_supply_skus';

export async function loadExplicitInternalSupplySkus(): Promise<string[]> {
  try {
    const { data, error } = await supabase
      .from('system_config')
      .select('value')
      .eq('key', INTERNAL_SUPPLY_SKUS_KEY)
      .maybeSingle();
    if (error || !Array.isArray(data?.value)) return [];
    return Array.from(
      new Set(
        data.value
          .map((s: any) => String(s || '').trim().toUpperCase())
          .filter(Boolean)
      )
    );
  } catch {
    return [];
  }
}

/**
 * Devuelve el conjunto completo de SKUs marcados como insumos internos / preparación
 * (tanto explícitos en `internal_supply_skus` como envases/tapas/complementos de `product_fraction_rules`).
 * Estos productos SÍ aparecen en Kits/Combos, pero se excluyen de alertas independientes del BMS.
 */
export async function loadInternalSupplySkuSet(): Promise<Set<string>> {
  const [explicitList, rules] = await Promise.all([
    loadExplicitInternalSupplySkus(),
    loadProductFractionRules().catch(() => ({} as Record<string, any>)),
  ]);

  const set = new Set<string>(explicitList);

  const addSku = (raw?: string | null) => {
    const k = String(raw || '').trim().toUpperCase();
    if (k && k !== 'NONE') set.add(k);
  };

  Object.values(rules || {}).forEach((rule: any) => {
    addSku(rule?.defaultSupplies?.packageSku);
    addSku(rule?.defaultSupplies?.capSku);
    addSku(rule?.defaultSupplies?.extraSku);
    if (Array.isArray(rule?.fractions)) {
      rule.fractions.forEach((f: any) => {
        addSku(f?.fixedSupplies?.packageSku);
        addSku(f?.fixedSupplies?.capSku);
        addSku(f?.fixedSupplies?.extraSku);
      });
    }
  });

  return set;
}

export async function setSkuInternalSupply(sku: string, isInternal: boolean): Promise<boolean> {
  const cleanSku = String(sku || '').trim().toUpperCase();
  if (!cleanSku) return false;
  try {
    const current = await loadExplicitInternalSupplySkus();
    const set = new Set(current);
    if (isInternal) {
      set.add(cleanSku);
    } else {
      set.delete(cleanSku);
    }
    const { error } = await supabase
      .from('system_config')
      .upsert(
        {
          key: INTERNAL_SUPPLY_SKUS_KEY,
          value: Array.from(set),
        },
        { onConflict: 'key' }
      );
    return !error;
  } catch {
    return false;
  }
}
