-- ============================================================================
-- ERP-NEXWAY · Índices de Escalabilidad de Inventario (Hasta 1,000,000+ SKUs)
-- Referencia: REV-MXPF041R-E2V
-- Ejecutar en Supabase SQL Editor cuando el catálogo supere ~10,000 productos.
-- ============================================================================

-- 1. Habilitar extensión pg_trgm para búsquedas parciales ILIKE '%texto%' en <50ms
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- 2. Índices GIN trigram para búsqueda rápida por SKU o Nombre de producto
CREATE INDEX IF NOT EXISTS idx_inventory_name_trgm
  ON public.inventory USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_inventory_sku_trgm
  ON public.inventory USING gin (sku gin_trgm_ops);

-- 3. Índice B-Tree por categoría para filtros rápidos en Logística
CREATE INDEX IF NOT EXISTS idx_inventory_category
  ON public.inventory (category);

-- 4. Índice parcial en inventory_stock SOLO para productos con existencia > 0
--    Ideal cuando 1/4 o más del catálogo está en 0 (búsqueda ultra-rápida de disponibles)
CREATE INDEX IF NOT EXISTS idx_inventory_stock_available_wh_sku
  ON public.inventory_stock (warehouse_id, sku)
  WHERE quantity > 0;

CREATE INDEX IF NOT EXISTS idx_inventory_stock_sku_positive
  ON public.inventory_stock (sku)
  WHERE quantity > 0;
