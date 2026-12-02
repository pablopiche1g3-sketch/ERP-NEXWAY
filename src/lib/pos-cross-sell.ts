/**
 * ERP NEXWAY — Motor ligero de Venta Cruzada para POS (Market Basket / Co-ocurrencia)
 *
 * Aprende qué productos suelen comprarse juntos en el mismo ticket a partir de `sale_items`.
 * Si un producto aún tiene poco historial, recomienda complementos de la misma categoría con stock.
 */

export interface CrossSellSuggestion {
  sku: string;
  name: string;
  price: number;
  stock: number;
  reason: string;
  confidence: number; // veces visto junto o afinidad
  product: any;
}

export type CoOccurrenceIndex = Record<string, Record<string, number>>;

export function buildCoOccurrenceIndex(
  saleItems: Array<{ sale_id?: string; sku?: string; product_sku?: string }>
): CoOccurrenceIndex {
  const baskets = new Map<string, Set<string>>();

  for (const row of saleItems || []) {
    const saleId = row?.sale_id;
    const sku = (row?.sku || row?.product_sku || '').trim();
    if (!saleId || !sku) continue;
    let set = baskets.get(saleId);
    if (!set) {
      set = new Set<string>();
      baskets.set(saleId, set);
    }
    set.add(sku);
  }

  const index: CoOccurrenceIndex = {};
  for (const skusSet of baskets.values()) {
    if (skusSet.size < 2 || skusSet.size > 25) continue;
    const arr = Array.from(skusSet);
    for (let i = 0; i < arr.length; i++) {
      const a = arr[i];
      if (!index[a]) index[a] = {};
      for (let j = 0; j < arr.length; j++) {
        if (i === j) continue;
        const b = arr[j];
        index[a][b] = (index[a][b] || 0) + 1;
      }
    }
  }

  return index;
}

export function getCrossSellSuggestions(params: {
  cartSkus: string[];
  coOccurrence: CoOccurrenceIndex;
  inventory: any[];
  getAvailableStock: (sku: string) => number;
  limit?: number;
}): CrossSellSuggestion[] {
  const { cartSkus, coOccurrence, inventory, getAvailableStock, limit = 3 } = params;
  if (!cartSkus || cartSkus.length === 0) return [];

  const inCart = new Set(cartSkus.map((s) => String(s || '').trim().toLowerCase()));
  const invBySku = new Map<string, any>();
  for (const p of inventory || []) {
    if (p?.sku) invBySku.set(String(p.sku).trim(), p);
  }

  // 1. Puntuar por co-ocurrencia real en tickets históricos
  const scores = new Map<string, number>();
  for (const sku of cartSkus) {
    const neighbors = coOccurrence[sku];
    if (!neighbors) continue;
    for (const [otherSku, freq] of Object.entries(neighbors)) {
      if (inCart.has(otherSku.toLowerCase())) continue;
      scores.set(otherSku, (scores.get(otherSku) || 0) + freq);
    }
  }

  const results: CrossSellSuggestion[] = [];
  const addedSkus = new Set<string>();

  const sortedHistory = Array.from(scores.entries()).sort((a, b) => b[1] - a[1]);
  for (const [sku, freq] of sortedHistory) {
    if (results.length >= limit) break;
    const prod = invBySku.get(sku);
    if (!prod || prod.is_service) continue;
    const stock = Number(getAvailableStock(prod.sku) || 0);
    if (stock <= 0) continue;
    addedSkus.add(sku.toLowerCase());
    results.push({
      sku: prod.sku,
      name: prod.name || prod.sku,
      price: Number(prod.price || 0),
      stock,
      reason: `Comprado junto ${freq}x`,
      confidence: freq,
      product: prod,
    });
  }

  // 2. Respaldo inteligente por categoría/familia si faltan sugerencias hasta completar `limit`
  if (results.length < limit) {
    const cartCategories = new Set<string>();
    for (const sku of cartSkus) {
      const p = invBySku.get(sku);
      if (p?.category) cartCategories.add(String(p.category).trim().toLowerCase());
    }

    if (cartCategories.size > 0) {
      const candidates = (inventory || [])
        .filter((p) => {
          if (!p?.sku || p.is_service) return false;
          const low = String(p.sku).trim().toLowerCase();
          if (inCart.has(low) || addedSkus.has(low)) return false;
          const cat = String(p.category || '').trim().toLowerCase();
          if (!cat || !cartCategories.has(cat)) return false;
          return Number(getAvailableStock(p.sku) || 0) > 0;
        })
        .sort((a, b) => Number(a.price || 0) - Number(b.price || 0));

      for (const prod of candidates) {
        if (results.length >= limit) break;
        const stock = Number(getAvailableStock(prod.sku) || 0);
        results.push({
          sku: prod.sku,
          name: prod.name || prod.sku,
          price: Number(prod.price || 0),
          stock,
          reason: `Complemento ${prod.category}`,
          confidence: 0,
          product: prod,
        });
      }
    }
  }

  return results;
}
