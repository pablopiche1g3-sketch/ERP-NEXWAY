'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownCircle,
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileJson,
  KeyRound,
  Link2,
  Loader2,
  Mail,
  PackagePlus,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldAlert,
  Trash2,
  Upload,
  Warehouse,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { supabase } from '@/supabase/client';
import { useUser } from '@/supabase/use-user';
import { useTenantPlan } from '@/contexts/TenantPlanContext';
import { useToast } from '@/hooks/use-toast';
import { getAuthHeadersClient } from '@/lib/mail/client-mail';
import { verifySecurityPin } from '@/lib/credit-authorization';
import type {
  ExternalDteSyncConfig,
  ExternalSaleDteLogRecord,
  ExternalSaleLineResult,
  ExternalSkuMappingRecord,
} from '@/lib/external-sale-dte';

interface PreviewEntry {
  filename: string;
  ok: boolean;
  isPurchaseInbound?: boolean;
  error?: string;
  log?: ExternalSaleDteLogRecord;
  rawFile?: { filename: string; jsonText?: string; zipBase64?: string };
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

export default function ExternalSaleDteTab() {
  const { toast } = useToast();
  const { isAdmin, role, assignedWarehouseId } = useUser();
  const { isSubTabVisible } = useTenantPlan();
  const showAutoEmailSubTab = isSubTabVisible('logistica_descargo_correo');
  const showManualSubTab = isSubTabVisible('logistica_descargo_manual');
  const isSupervisor = isAdmin || role === 'gerencia' || role === 'encargado';

  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<ExternalDteSyncConfig>({
    enabled: true,
    auto_deduct_on_email: true,
    default_warehouse_id: '',
    deduct_on_dte_04: false,
    auto_restore_on_invalidation: false,
    sales_inbound_alias: '',
    api_key: '',
  });
  const [logs, setLogs] = useState<ExternalSaleDteLogRecord[]>([]);
  const [mappings, setMappings] = useState<ExternalSkuMappingRecord[]>([]);
  const [inboundAddress, setInboundAddress] = useState<string | null>(null);
  const [tenantNit, setTenantNit] = useState<string | null>(null);
  const [warehouses, setWarehouses] = useState<Array<{ id: string; name: string }>>([]);
  const [products, setProducts] = useState<Array<{ sku: string; name: string; price: number; category?: string }>>([]);
  const [stockByWhSku, setStockByWhSku] = useState<Record<string, number>>({});

  // Dropzone & preview state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string>('');
  const [previewLoading, setPreviewLoading] = useState(false);
  const [applyingBatch, setApplyingBatch] = useState(false);
  const [pendingRawFiles, setPendingRawFiles] = useState<Array<{ filename: string; jsonText?: string; zipBase64?: string }>>([]);
  const [previewResults, setPreviewResults] = useState<PreviewEntry[]>([]);

  // History filters
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ALERTS' | 'DESCONTADO' | 'CONFIRM' | 'REVERTIDO'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedLogId, setExpandedLogId] = useState<string | null>(null);

  // Mapping modal state
  const [mappingModalLog, setMappingModalLog] = useState<ExternalSaleDteLogRecord | null>(null);
  const [mappingTargetLine, setMappingTargetLine] = useState<ExternalSaleLineResult | null>(null);
  const [mappingActionMode, setMappingActionMode] = useState<'LINK' | 'CREATE' | 'IGNORE'>('LINK');
  const [mappingSkuSearch, setMappingSkuSearch] = useState('');
  const [mappingSelectedSku, setMappingSelectedSku] = useState('');
  const [mappingUnitFactor, setMappingUnitFactor] = useState('1');
  const [mappingCreateName, setMappingCreateName] = useState('');
  const [mappingCreatePrice, setMappingCreatePrice] = useState('0');
  const [savingMapping, setSavingMapping] = useState(false);

  // Manual entry modal state
  const [isManualOpen, setIsManualOpen] = useState(false);
  const [manualDocNum, setManualDocNum] = useState('');
  const [manualTipoDte, setManualTipoDte] = useState('01');
  const [manualCustomer, setManualCustomer] = useState('');
  const [manualCodGen, setManualCodGen] = useState('');
  const [manualReason, setManualReason] = useState('Contingencia / Correo externo no recibido');
  const [manualProdSearch, setManualProdSearch] = useState('');
  const [manualItems, setManualItems] = useState<Array<{ sku: string; name: string; quantity: number; unitPrice: number }>>([]);
  const [submittingManual, setSubmittingManual] = useState(false);

  // Revert modal state
  const [revertingLog, setRevertingLog] = useState<ExternalSaleDteLogRecord | null>(null);
  const [revertReason, setRevertReason] = useState('');
  const [revertPin, setRevertPin] = useState('');
  const [revertingBusy, setRevertingBusy] = useState(false);

  // Config modal state
  const [isConfigOpen, setIsConfigOpen] = useState(false);
  const [configDraft, setConfigDraft] = useState<ExternalDteSyncConfig>(config);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const headers = await getAuthHeadersClient();
      const [apiRes, whRes, invRes, stRes] = await Promise.all([
        fetch('/api/inventory/external-sale-dte', { headers }).then((r) => r.json()).catch(() => ({ ok: false })),
        supabase.from('warehouses').select('id, name').order('name'),
        supabase.from('inventory').select('sku, name, price, category').order('name').limit(2000),
        supabase.from('inventory_stock').select('sku, warehouse_id, quantity'),
      ]);

      const whList = (whRes.data || []) as Array<{ id: string; name: string }>;
      setWarehouses(whList);
      setProducts((invRes.data || []).map((p: any) => ({ sku: p.sku, name: p.name, price: Number(p.price || 0), category: p.category })));

      const sMap: Record<string, number> = {};
      (stRes.data || []).forEach((s: any) => {
        sMap[`${s.warehouse_id}::${s.sku}`] = parseFloat(s.quantity) || 0;
      });
      setStockByWhSku(sMap);

      if (apiRes?.ok) {
        setConfig(apiRes.config);
        setConfigDraft(apiRes.config);
        setLogs(Array.isArray(apiRes.logs) ? apiRes.logs : []);
        setMappings(Array.isArray(apiRes.mappings) ? apiRes.mappings : []);
        setInboundAddress(apiRes.inboundAddress || null);
        setTenantNit(apiRes.tenantNit || null);
        const defaultWh =
          apiRes.config?.default_warehouse_id ||
          assignedWarehouseId ||
          whList[0]?.id ||
          '';
        setSelectedWarehouseId((prev) => prev || defaultWh);
      } else {
        setSelectedWarehouseId((prev) => prev || assignedWarehouseId || whList[0]?.id || '');
      }
    } finally {
      setLoading(false);
    }
  }, [assignedWarehouseId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const effectiveWarehouseId = selectedWarehouseId || config.default_warehouse_id || warehouses[0]?.id || '';

  const stats = useMemo(() => {
    return {
      descontados: logs.filter((l) => l.status === 'DESCONTADO').length,
      mapeo: logs.filter((l) => l.status === 'REQUIERE_MAPEO').length,
      stockInsuf: logs.filter((l) => l.status === 'STOCK_INSUFICIENTE').length,
      confirmar: logs.filter((l) => l.status === 'PENDIENTE_CONFIRMACION').length,
    };
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return logs.filter((l) => {
      if (statusFilter === 'ALERTS' && l.status !== 'REQUIERE_MAPEO' && l.status !== 'STOCK_INSUFICIENTE') return false;
      if (statusFilter === 'DESCONTADO' && l.status !== 'DESCONTADO' && l.status !== 'REINGRESADO') return false;
      if (statusFilter === 'CONFIRM' && l.status !== 'PENDIENTE_CONFIRMACION') return false;
      if (statusFilter === 'REVERTIDO' && l.status !== 'REVERTIDO' && l.status !== 'OMITIDO_SIN_ALMACEN') return false;
      if (!q) return true;
      return (
        String(l.numero_control || '').toLowerCase().includes(q) ||
        String(l.codigo_generacion || '').toLowerCase().includes(q) ||
        String(l.customer_name || '').toLowerCase().includes(q) ||
        String(l.error_detail || '').toLowerCase().includes(q)
      );
    });
  }, [logs, statusFilter, searchQuery]);

  // ============================================================================
  // Drag & Drop / File picker handler
  // ============================================================================
  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setPreviewLoading(true);
    try {
      const prepared: Array<{ filename: string; jsonText?: string; zipBase64?: string }> = [];
      for (const file of Array.from(fileList)) {
        const lower = file.name.toLowerCase();
        if (lower.endsWith('.zip')) {
          const b64 = await fileToBase64(file);
          prepared.push({ filename: file.name, zipBase64: b64 });
        } else if (lower.endsWith('.json') || file.type.includes('json')) {
          const text = await file.text();
          prepared.push({ filename: file.name, jsonText: text });
        }
      }

      if (prepared.length === 0) {
        toast({
          variant: 'destructive',
          title: 'Formato no válido',
          description: 'Arrastra archivos .json de facturas DTE o un .zip con archivos .json.',
        });
        return;
      }

      setPendingRawFiles(prepared);
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'preview',
          warehouseId: effectiveWarehouseId,
          files: prepared,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudo analizar el archivo DTE.');
      }
      setPreviewResults(data.results || []);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error leyendo DTE', description: err?.message || 'Archivo inválido.' });
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleApplyPreviewBatch = async (omitInsufficientItems = false) => {
    if (pendingRawFiles.length === 0) return;
    setApplyingBatch(true);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'apply',
          warehouseId: effectiveWarehouseId,
          files: pendingRawFiles,
          omitInsufficientItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        throw new Error(data?.error || 'No se pudieron aplicar los descargos.');
      }
      const applied = (data.results || []).filter((r: any) => r.log?.status === 'DESCONTADO').length;
      const alerts = (data.results || []).filter((r: any) =>
        ['REQUIERE_MAPEO', 'STOCK_INSUFICIENTE', 'PENDIENTE_CONFIRMACION'].includes(r.log?.status)
      ).length;
      const dups = (data.results || []).filter((r: any) => r.log?.status === 'DUPLICADO').length;

      toast({
        title: `Lote procesado (${applied} descontado(s))`,
        description: [
          alerts > 0 ? `${alerts} requieren revisión/mapeo` : null,
          dups > 0 ? `${dups} duplicado(s) ignorados` : null,
        ]
          .filter(Boolean)
          .join(' · ') || 'Inventario y Kárdex actualizados correctamente.',
      });
      setPendingRawFiles([]);
      setPreviewResults([]);
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error aplicando lote', description: err?.message });
    } finally {
      setApplyingBatch(false);
    }
  };

  // ============================================================================
  // Mapping modal (Link / Create with invoice code / Ignore stock)
  // ============================================================================
  const openMappingModal = (log: ExternalSaleDteLogRecord, line?: ExternalSaleLineResult) => {
    const target = line || (log.items || []).find((i) => i.matchType === 'UNMAPPED') || null;
    if (!target) return;
    setMappingModalLog(log);
    setMappingTargetLine(target);
    setMappingActionMode('LINK');
    setMappingSkuSearch('');
    setMappingSelectedSku('');
    setMappingUnitFactor('1');
    setMappingCreateName(target.description || target.externalCode);
    setMappingCreatePrice(String(target.unitPrice || 0));
  };

  const handleSaveMappingAndRetry = async () => {
    if (!mappingTargetLine) return;
    if (mappingActionMode === 'LINK' && !mappingSelectedSku) {
      toast({ variant: 'destructive', title: 'Selecciona un SKU', description: 'Elige el producto del inventario a vincular.' });
      return;
    }
    setSavingMapping(true);
    try {
      const headers = await getAuthHeadersClient();
      const mapRes = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'save_mapping',
          external_code: mappingTargetLine.externalCode,
          external_name: mappingTargetLine.description,
          internal_sku: mappingActionMode === 'LINK' ? mappingSelectedSku : mappingTargetLine.externalCode,
          unit_factor: Number(mappingUnitFactor) || 1,
          ignore_stock: mappingActionMode === 'IGNORE',
          createProduct: mappingActionMode === 'CREATE',
          product_name: mappingCreateName,
          product_price: Number(mappingCreatePrice) || 0,
        }),
      });
      const mapData = await mapRes.json();
      if (!mapRes.ok || !mapData?.ok) {
        throw new Error(mapData?.error || 'No se pudo guardar la equivalencia.');
      }

      toast({
        title:
          mappingActionMode === 'CREATE'
            ? `Producto creado (${mappingTargetLine.externalCode})`
            : mappingActionMode === 'IGNORE'
            ? `Código marcado "Sin almacén" (${mappingTargetLine.externalCode})`
            : `Código vinculado (${mappingTargetLine.externalCode} → ${mappingSelectedSku})`,
        description: 'La equivalencia quedó guardada para todas las facturas futuras.',
      });

      // Si veníamos de un log guardado, reintentar automáticamente
      if (mappingModalLog && logs.some((l) => l.id === mappingModalLog.id)) {
        await fetch('/api/inventory/external-sale-dte', {
          method: 'POST',
          headers,
          body: JSON.stringify({ action: 'retry', logId: mappingModalLog.id }),
        });
      } else if (pendingRawFiles.length > 0) {
        // Re-evaluar vista previa actual
        const preRes = await fetch('/api/inventory/external-sale-dte', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            action: 'preview',
            warehouseId: effectiveWarehouseId,
            files: pendingRawFiles,
          }),
        });
        const preData = await preRes.json();
        if (preData?.ok) setPreviewResults(preData.results || []);
      }

      setMappingModalLog(null);
      setMappingTargetLine(null);
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error en mapeo', description: err?.message });
    } finally {
      setSavingMapping(false);
    }
  };

  // ============================================================================
  // Retry / Confirm Return / Revert
  // ============================================================================
  const handleRetryLog = async (logId: string, omitInsufficientItems = false) => {
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'retry', logId, omitInsufficientItems }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'No se pudo reintentar.');
      toast({
        title: `Resultado: ${data.log?.status}`,
        description: data.log?.error_detail || 'Operación aplicada correctamente.',
      });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    }
  };

  const handleConfirmReturn = async (logId: string, onlyRecordWithoutStock: boolean) => {
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'confirm_return', logId, onlyRecordWithoutStock }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'No se pudo confirmar.');
      toast({
        title: onlyRecordWithoutStock ? 'Registrado sin mover stock' : 'Existencias reingresadas',
        description: data.log?.error_detail || 'Actualizado en Kárdex.',
      });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    }
  };

  const handleConfirmRevert = async () => {
    if (!revertingLog) return;
    if (revertReason.trim().length < 4) {
      toast({ variant: 'destructive', title: 'Motivo requerido', description: 'Indica el motivo de la reversión.' });
      return;
    }
    setRevertingBusy(true);
    try {
      if (!isSupervisor) {
        const pinCheck = await verifySecurityPin(revertPin.trim());
        if (!pinCheck.valid) {
          toast({ variant: 'destructive', title: 'PIN inválido', description: 'Se requiere PIN de encargado/admin.' });
          setRevertingBusy(false);
          return;
        }
      }
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({ action: 'revert', logId: revertingLog.id, reason: revertReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'No se pudo revertir.');
      toast({ title: 'Descargo revertido', description: 'Las unidades fueron reintegradas al inventario y Kárdex.' });
      setRevertingLog(null);
      setRevertReason('');
      setRevertPin('');
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error revirtiendo', description: err?.message });
    } finally {
      setRevertingBusy(false);
    }
  };

  // ============================================================================
  // Manual Entry submit
  // ============================================================================
  const handleSubmitManual = async () => {
    if (!manualDocNum.trim() || manualItems.length === 0 || !effectiveWarehouseId) {
      toast({ variant: 'destructive', title: 'Datos incompletos', description: 'Ingresa N° de factura y al menos un producto.' });
      return;
    }
    setSubmittingManual(true);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'manual',
          warehouseId: effectiveWarehouseId,
          tipoDte: manualTipoDte,
          numeroControl: manualDocNum.trim(),
          codigoGeneracion: manualCodGen.trim() || undefined,
          customerName: manualCustomer.trim() || 'Venta Externa Manual',
          reason: manualReason.trim(),
          items: manualItems,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'No se pudo registrar la salida manual.');
      toast({ title: 'Descargo manual registrado', description: 'Inventario y Kárdex actualizados sin negativos.' });
      setIsManualOpen(false);
      setManualDocNum('');
      setManualCustomer('');
      setManualCodGen('');
      setManualItems([]);
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Bloqueado', description: err?.message });
    } finally {
      setSubmittingManual(false);
    }
  };

  // ============================================================================
  // Save Config
  // ============================================================================
  const handleSaveConfig = async (generateApiKey = false) => {
    setSavingConfig(true);
    try {
      const headers = await getAuthHeadersClient();
      const res = await fetch('/api/inventory/external-sale-dte', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'save_config',
          ...configDraft,
          generateApiKey,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || 'Error guardando configuración.');
      setConfig(data.config);
      setConfigDraft(data.config);
      toast({ title: 'Configuración guardada', description: 'Las reglas de descargo por DTE externo están activas.' });
      if (!generateApiKey) setIsConfigOpen(false);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setSavingConfig(false);
    }
  };

  const renderStatusBadge = (status: ExternalSaleDteLogRecord['status']) => {
    switch (status) {
      case 'DESCONTADO':
        return <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-black">DESCONTADO</Badge>;
      case 'REINGRESADO':
        return <Badge className="bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[10px] font-black">REINGRESADO</Badge>;
      case 'REQUIERE_MAPEO':
        return <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/35 text-[10px] font-black">REQUIERE MAPEO</Badge>;
      case 'STOCK_INSUFICIENTE':
        return <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35 text-[10px] font-black">SIN STOCK (BLOQUEADO)</Badge>;
      case 'PENDIENTE_CONFIRMACION':
        return <Badge className="bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/35 text-[10px] font-black">POR CONFIRMAR</Badge>;
      case 'DUPLICADO':
        return <Badge variant="outline" className="text-[10px] font-bold">DUPLICADO</Badge>;
      case 'OMITIDO_SIN_ALMACEN':
        return <Badge variant="secondary" className="text-[10px] font-bold">SIN ALMACÉN</Badge>;
      case 'REVERTIDO':
        return <Badge variant="outline" className="border-rose-400/40 text-rose-600 dark:text-rose-400 text-[10px] font-bold">REVERTIDO</Badge>;
      default:
        return <Badge variant="outline" className="text-[10px]">{status}</Badge>;
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado y KPIs */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <Card className="lg:col-span-7 border border-border rounded-2xl shadow-sm bg-card">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="text-base font-black flex items-center gap-2">
                  <FileJson size={18} className="text-indigo-500" />
                  Descargos de Inventario por Facturas DTE Externas
                </CardTitle>
                <CardDescription className="text-xs mt-1">
                  Descuenta existencias automáticamente desde facturas JSON emitidas en otro sistema (por correo, arrastrando JSON/ZIP o registro manual). <strong>Cero saldos negativos.</strong>
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {showManualSubTab && (
                  <Button size="sm" variant="outline" onClick={() => setIsManualOpen(true)} className="h-8 rounded-xl text-xs font-bold gap-1.5">
                    <Plus size={13} /> Registro Manual
                  </Button>
                )}
                <Button size="sm" variant="outline" onClick={() => setIsConfigOpen(true)} className="h-8 rounded-xl text-xs font-bold gap-1.5">
                  <Settings size={13} /> Configurar
                </Button>
                <Button size="sm" variant="ghost" onClick={loadAll} disabled={loading} className="h-8 w-8 p-0 rounded-xl">
                  <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-0">
            <div className="p-3 rounded-xl border border-emerald-500/25 bg-emerald-500/5">
              <p className="text-[10px] font-black uppercase text-emerald-700 dark:text-emerald-300">Descontados</p>
              <p className="text-xl font-black font-mono text-emerald-600 dark:text-emerald-400">{stats.descontados}</p>
            </div>
            <div className="p-3 rounded-xl border border-amber-500/30 bg-amber-500/5">
              <p className="text-[10px] font-black uppercase text-amber-700 dark:text-amber-300">Falta Mapeo</p>
              <p className="text-xl font-black font-mono text-amber-600 dark:text-amber-400">{stats.mapeo}</p>
            </div>
            <div className="p-3 rounded-xl border border-rose-500/30 bg-rose-500/5">
              <p className="text-[10px] font-black uppercase text-rose-700 dark:text-rose-300">Sin Stock</p>
              <p className="text-xl font-black font-mono text-rose-600 dark:text-rose-400">{stats.stockInsuf}</p>
            </div>
            <div className="p-3 rounded-xl border border-violet-500/30 bg-violet-500/5">
              <p className="text-[10px] font-black uppercase text-violet-700 dark:text-violet-300">NC / Anulac.</p>
              <p className="text-xl font-black font-mono text-violet-600 dark:text-violet-400">{stats.confirmar}</p>
            </div>
          </CardContent>
        </Card>

        {/* Zona Drag & Drop JSON / ZIP */}
        <Card className="lg:col-span-5 border border-border rounded-2xl shadow-sm bg-card">
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-[11px] font-black uppercase text-muted-foreground flex items-center gap-1.5">
                <Warehouse size={13} className="text-indigo-500" /> Bodega de Salida
              </Label>
              <Select value={effectiveWarehouseId} onValueChange={setSelectedWarehouseId}>
                <SelectTrigger className="h-8 w-52 text-xs font-bold rounded-xl">
                  <SelectValue placeholder="Elegir bodega" />
                </SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id} className="text-xs font-semibold">
                      {w.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-5 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-indigo-500 bg-indigo-500/10 scale-[1.01]'
                  : 'border-border hover:border-indigo-400/70 hover:bg-muted/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.zip,application/json,application/zip"
                multiple
                className="hidden"
                onChange={(e) => {
                  handleFilesSelected(e.target.files);
                  e.target.value = '';
                }}
              />
              {previewLoading ? (
                <div className="flex flex-col items-center gap-2 py-2">
                  <Loader2 className="animate-spin text-indigo-500" size={24} />
                  <span className="text-xs font-bold">Analizando DTE(s) JSON y verificando stock...</span>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1.5">
                  <Upload size={22} className="text-indigo-500" />
                  <p className="text-xs font-black text-foreground">
                    Arrastra aquí 1 o varios .JSON (o un .ZIP) de facturas
                  </p>
                  <p className="text-[10.5px] text-muted-foreground">
                    Vista previa instantánea antes de descontar · Anti-duplicados por Código de Generación
                  </p>
                </div>
              )}
            </div>

            {showAutoEmailSubTab && inboundAddress && (
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-muted/50 border border-border text-[10.5px]">
                <span className="truncate text-muted-foreground">
                  <Mail size={11} className="inline mr-1 text-indigo-500" />
                  Correo auto-descargo: <strong className="font-mono text-foreground">{inboundAddress}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(inboundAddress);
                    toast({ title: 'Correo copiado', description: 'Configúralo en copia (CC) en tu facturador externo.' });
                  }}
                  className="text-indigo-600 dark:text-indigo-400 hover:underline font-bold shrink-0"
                >
                  Copiar
                </button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Vista previa del lote arrastrado */}
      {previewResults.length > 0 && (
        <Card className="border-2 border-indigo-500/40 rounded-2xl shadow-md bg-card overflow-hidden">
          <CardHeader className="bg-indigo-500/10 border-b border-indigo-500/20 py-3 px-5 flex flex-row flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-sm font-black text-indigo-700 dark:text-indigo-300">
                Vista Previa de Carga ({previewResults.length} archivo(s))
              </CardTitle>
              <CardDescription className="text-[11px]">
                Revisa los SKUs y existencias resultantes. Los ítems sin existencia suficiente quedan protegidos (nunca en negativo).
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => { setPreviewResults([]); setPendingRawFiles([]); }} className="h-8 rounded-xl text-xs">
                Cancelar
              </Button>
              <Button
                size="sm"
                disabled={applyingBatch}
                onClick={() => handleApplyPreviewBatch(false)}
                className="h-8 rounded-xl text-xs font-black bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                {applyingBatch ? <Loader2 size={13} className="animate-spin" /> : <CheckCircle2 size={13} />}
                Aplicar Descargos
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 space-y-3">
            {previewResults.map((entry, idx) => (
              <div key={`${entry.filename}-${idx}`} className="p-3 rounded-xl border border-border bg-muted/20 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-black truncate">{entry.log?.numero_control || entry.filename}</span>
                    {entry.log && renderStatusBadge(entry.log.status)}
                    {!entry.ok && <Badge variant="destructive" className="text-[10px]">INVÁLIDO</Badge>}
                  </div>
                  <div className="text-xs font-mono font-bold">
                    {entry.log?.customer_name || ''} · ${Number(entry.log?.total_amount || 0).toFixed(2)}
                  </div>
                </div>
                {(entry.error || entry.log?.error_detail) && (
                  <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                    <AlertTriangle size={12} className="shrink-0" /> {entry.error || entry.log?.error_detail}
                  </p>
                )}
                {entry.log && entry.log.items.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead>
                        <tr className="text-muted-foreground border-b border-border text-left">
                          <th className="py-1 pr-2">Código Factura</th>
                          <th className="py-1 pr-2">Descripción</th>
                          <th className="py-1 pr-2">SKU ERP</th>
                          <th className="py-1 pr-2 text-right">Cant.</th>
                          <th className="py-1 pr-2 text-right">Stock → Final</th>
                          <th className="py-1 text-right">Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {entry.log.items.map((it) => (
                          <tr key={`${it.numItem}-${it.externalCode}`} className="border-b border-border/40 last:border-none">
                            <td className="py-1.5 pr-2 font-mono font-bold">{it.externalCode}</td>
                            <td className="py-1.5 pr-2 truncate max-w-[200px]">{it.description}</td>
                            <td className="py-1.5 pr-2 font-mono">
                              {it.matchType === 'IGNORED' ? (
                                <span className="text-muted-foreground italic">Sin almacén</span>
                              ) : it.internalSku ? (
                                <span className="text-emerald-600 dark:text-emerald-400 font-bold">{it.internalSku}</span>
                              ) : (
                                <span className="text-amber-600 dark:text-amber-400 font-bold">Sin vincular</span>
                              )}
                            </td>
                            <td className="py-1.5 pr-2 text-right font-mono font-bold">{it.deductQty}</td>
                            <td className="py-1.5 pr-2 text-right font-mono">
                              {it.matchType === 'IGNORED' ? (
                                '—'
                              ) : it.insufficientStock ? (
                                <span className="text-rose-600 font-black">{it.stockBefore} (faltan {it.missingQty})</span>
                              ) : (
                                <span>{it.stockBefore} → <strong className="text-emerald-600">{it.stockAfter}</strong></span>
                              )}
                            </td>
                            <td className="py-1.5 text-right">
                              {it.matchType === 'UNMAPPED' && entry.log && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => openMappingModal(entry.log!, it)}
                                  className="h-6 px-2 text-[10px] font-bold rounded-lg border-amber-500/40 text-amber-700 dark:text-amber-300"
                                >
                                  <Link2 size={10} className="mr-1" /> Vincular / Crear
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Historial y Cola de Alertas */}
      <Card className="border border-border rounded-2xl shadow-sm bg-card overflow-hidden">
        <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-3 bg-muted/20">
          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'ALL', label: `Todos (${logs.length})` },
              { id: 'ALERTS', label: `Alertas (${stats.mapeo + stats.stockInsuf})` },
              { id: 'DESCONTADO', label: `Aplicados (${stats.descontados})` },
              { id: 'CONFIRM', label: `NC / Anulac. (${stats.confirmar})` },
              { id: 'REVERTIDO', label: 'Revertidos / Omitidos' },
            ] as const).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setStatusFilter(p.id)}
                className={`px-3 py-1 rounded-full text-[11px] font-bold transition-all ${
                  statusFilter === p.id
                    ? p.id === 'ALERTS'
                      ? 'bg-rose-600 text-white shadow-sm'
                      : 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-background border border-border text-muted-foreground hover:text-foreground'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="relative min-w-[220px]">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar factura, cliente o código..."
              className="h-8 pl-8 text-xs rounded-xl bg-background"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <Table>
            <TableHeader className="bg-muted/30">
              <TableRow>
                <TableHead className="text-[10px] font-black uppercase px-4">Origen / Fecha</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Documento DTE</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Cliente</TableHead>
                <TableHead className="text-[10px] font-black uppercase">Bodega</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase">Total</TableHead>
                <TableHead className="text-center text-[10px] font-black uppercase">Estado</TableHead>
                <TableHead className="text-right text-[10px] font-black uppercase px-4">Acciones</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredLogs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-center py-10 text-xs text-muted-foreground italic">
                    No hay descargos registrados aún. Arrastra un archivo .json arriba o configura el reenvío por correo.
                  </TableCell>
                </TableRow>
              ) : (
                filteredLogs.map((log) => {
                  const isExpanded = expandedLogId === log.id;
                  return (
                    <React.Fragment key={log.id}>
                      <TableRow
                        className="cursor-pointer hover:bg-muted/30"
                        onClick={() => setExpandedLogId(isExpanded ? null : log.id)}
                      >
                        <TableCell className="px-4 py-2.5 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <Badge variant="outline" className="text-[9px] font-bold">
                              {log.source === 'AUTO_EMAIL'
                                ? '📧 Correo'
                                : log.source === 'DRAG_DROP'
                                ? '📂 JSON'
                                : log.source === 'API'
                                ? '🔌 API'
                                : '✍ Manual'}
                            </Badge>
                            <span className="text-[10.5px] font-mono text-muted-foreground">
                              {log.fecha_emision || new Date(log.created_at).toLocaleDateString('es-SV')}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell className="py-2.5">
                          <div className="font-mono text-xs font-bold">{log.numero_control || log.id}</div>
                          {log.codigo_generacion && (
                            <div className="font-mono text-[9.5px] text-muted-foreground truncate max-w-[200px]">
                              {log.codigo_generacion}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-xs font-medium max-w-[180px] truncate">{log.customer_name || '—'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{log.warehouse_name || '—'}</TableCell>
                        <TableCell className="text-right font-mono font-black text-xs">
                          ${Number(log.total_amount || 0).toFixed(2)}
                        </TableCell>
                        <TableCell className="text-center">{renderStatusBadge(log.status)}</TableCell>
                        <TableCell className="px-4 py-2 text-right" onClick={(e) => e.stopPropagation()}>
                          <div className="flex items-center justify-end gap-1">
                            {log.status === 'REQUIERE_MAPEO' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openMappingModal(log)}
                                className="h-7 px-2 text-[10px] font-bold rounded-lg border-amber-500/40 text-amber-700 dark:text-amber-300"
                              >
                                <Link2 size={11} className="mr-1" /> Vincular
                              </Button>
                            )}
                            {log.status === 'STOCK_INSUFICIENTE' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleRetryLog(log.id, false)}
                                  className="h-7 px-2 text-[10px] font-bold rounded-lg border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                                  title="Reintentar tras ingresar existencias"
                                >
                                  <RefreshCw size={10} className="mr-1" /> Reintentar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleRetryLog(log.id, true)}
                                  className="h-7 px-2 text-[10px] font-bold rounded-lg"
                                  title="Omitir líneas facturadas sin almacén y descontar las que sí tienen stock"
                                >
                                  Sin almacén
                                </Button>
                              </>
                            )}
                            {log.status === 'PENDIENTE_CONFIRMACION' && (
                              <>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleConfirmReturn(log.id, false)}
                                  className="h-7 px-2 text-[10px] font-bold rounded-lg border-sky-500/40 text-sky-700 dark:text-sky-300"
                                >
                                  <ArrowDownCircle size={11} className="mr-1" /> Reingresar
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleConfirmReturn(log.id, true)}
                                  className="h-7 px-2 text-[10px] font-bold rounded-lg"
                                >
                                  Solo registrar
                                </Button>
                              </>
                            )}
                            {log.status === 'DESCONTADO' && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setRevertingLog(log);
                                  setRevertReason('');
                                  setRevertPin('');
                                }}
                                className="h-7 px-2 text-[10px] font-bold rounded-lg border-rose-500/35 text-rose-600 dark:text-rose-400"
                              >
                                <RotateCcw size={10} className="mr-1" /> Revertir
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                      {isExpanded && (
                        <TableRow className="bg-muted/20">
                          <TableCell colSpan={7} className="p-4 space-y-2">
                            {log.error_detail && (
                              <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
                                <ShieldAlert size={14} className="shrink-0" /> {log.error_detail}
                              </div>
                            )}
                            <div className="overflow-x-auto">
                              <table className="w-full text-[11px]">
                                <thead>
                                  <tr className="text-muted-foreground border-b border-border text-left">
                                    <th className="py-1 pr-2">Cód. Factura</th>
                                    <th className="py-1 pr-2">Descripción</th>
                                    <th className="py-1 pr-2">SKU ERP</th>
                                    <th className="py-1 pr-2 text-right">Cant.</th>
                                    <th className="py-1 pr-2 text-right">Stock Antes → Después</th>
                                    <th className="py-1 text-right">Acción</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(log.items || []).map((it) => (
                                    <tr key={`${log.id}-${it.numItem}-${it.externalCode}`} className="border-b border-border/40 last:border-none">
                                      <td className="py-1 pr-2 font-mono font-bold">{it.externalCode}</td>
                                      <td className="py-1 pr-2">{it.description}</td>
                                      <td className="py-1 pr-2 font-mono">
                                        {it.omitNoStorage || it.matchType === 'IGNORED'
                                          ? 'Sin almacén'
                                          : it.internalSku || 'Sin vincular'}
                                      </td>
                                      <td className="py-1 pr-2 text-right font-mono font-bold">{it.deductQty}</td>
                                      <td className="py-1 pr-2 text-right font-mono">
                                        {it.insufficientStock ? (
                                          <span className="text-rose-600 font-black">{it.stockBefore} (faltan {it.missingQty})</span>
                                        ) : (
                                          `${it.stockBefore} → ${it.stockAfter}`
                                        )}
                                      </td>
                                      <td className="py-1 text-right">
                                        {it.matchType === 'UNMAPPED' && (
                                          <Button size="sm" variant="outline" onClick={() => openMappingModal(log, it)} className="h-6 px-2 text-[10px]">
                                            Vincular / Crear
                                          </Button>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {/* Modal de Mapeo / Creación Rápida / Sin Almacén */}
      <Dialog open={Boolean(mappingTargetLine)} onOpenChange={(o) => { if (!o) { setMappingTargetLine(null); setMappingModalLog(null); } }}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Link2 size={17} className="text-amber-500" /> Resolver Código Externo: {mappingTargetLine?.externalCode}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Descripción en factura: <strong className="text-foreground">{mappingTargetLine?.description}</strong> · Precio ref: <strong className="font-mono">${Number(mappingTargetLine?.unitPrice || 0).toFixed(2)}</strong>. Esta elección se recordará automáticamente para futuras facturas.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setMappingActionMode('LINK')}
                className={`p-2.5 rounded-xl border text-left transition-all ${mappingActionMode === 'LINK' ? 'border-indigo-500 bg-indigo-500/10' : 'border-border'}`}
              >
                <Link2 size={14} className="text-indigo-500 mb-1" />
                <div className="text-[11px] font-black">Vincular SKU</div>
                <div className="text-[9.5px] text-muted-foreground">Asociar a producto existente</div>
              </button>
              <button
                type="button"
                onClick={() => setMappingActionMode('CREATE')}
                className={`p-2.5 rounded-xl border text-left transition-all ${mappingActionMode === 'CREATE' ? 'border-emerald-500 bg-emerald-500/10' : 'border-border'}`}
              >
                <PackagePlus size={14} className="text-emerald-500 mb-1" />
                <div className="text-[11px] font-black">Crear Producto</div>
                <div className="text-[9.5px] text-muted-foreground">Con el mismo código</div>
              </button>
              <button
                type="button"
                onClick={() => setMappingActionMode('IGNORE')}
                className={`p-2.5 rounded-xl border text-left transition-all ${mappingActionMode === 'IGNORE' ? 'border-amber-500 bg-amber-500/10' : 'border-border'}`}
              >
                <Ban size={14} className="text-amber-500 mb-1" />
                <div className="text-[11px] font-black">Sin Almacén</div>
                <div className="text-[9.5px] text-muted-foreground">Servicio / no lleva stock</div>
              </button>
            </div>

            {mappingActionMode === 'LINK' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Buscar producto en tu inventario *</Label>
                  <Input
                    value={mappingSkuSearch}
                    onChange={(e) => setMappingSkuSearch(e.target.value)}
                    placeholder="Escribe SKU o nombre..."
                    className="h-9 text-xs rounded-xl"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto border border-border rounded-xl divide-y divide-border/50">
                  {products
                    .filter((p) => {
                      const q = mappingSkuSearch.trim().toLowerCase();
                      if (!q) return true;
                      return p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
                    })
                    .slice(0, 25)
                    .map((p) => (
                      <button
                        key={p.sku}
                        type="button"
                        onClick={() => setMappingSelectedSku(p.sku)}
                        className={`w-full px-3 py-2 text-left flex items-center justify-between text-xs hover:bg-muted/50 ${
                          mappingSelectedSku === p.sku ? 'bg-indigo-500/15 font-bold' : ''
                        }`}
                      >
                        <span className="truncate">
                          <strong className="font-mono text-indigo-600 dark:text-indigo-400 mr-1.5">{p.sku}</strong>
                          {p.name}
                        </span>
                        {mappingSelectedSku === p.sku && <Check size={14} className="text-indigo-500 shrink-0" />}
                      </button>
                    ))}
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Factor de conversión (1 = misma unidad; ej. 12 si la factura dice Caja x12)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={mappingUnitFactor}
                    onChange={(e) => setMappingUnitFactor(e.target.value)}
                    className="h-9 w-32 text-xs font-mono rounded-xl"
                  />
                </div>
              </div>
            )}

            {mappingActionMode === 'CREATE' && (
              <div className="space-y-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-700 dark:text-emerald-300">
                  Se creará en el catálogo con el código exacto <strong className="font-mono">{mappingTargetLine?.externalCode}</strong>. Recuerda ingresar sus existencias antes de descontar (no se permiten saldos negativos).
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Nombre del producto</Label>
                  <Input value={mappingCreateName} onChange={(e) => setMappingCreateName(e.target.value)} className="h-9 text-xs rounded-xl" />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Precio de venta referencial ($)</Label>
                  <Input type="number" step="0.01" value={mappingCreatePrice} onChange={(e) => setMappingCreatePrice(e.target.value)} className="h-9 w-36 text-xs font-mono rounded-xl" />
                </div>
              </div>
            )}

            {mappingActionMode === 'IGNORE' && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-300">
                El código <strong className="font-mono">{mappingTargetLine?.externalCode}</strong> quedará marcado permanentemente como <strong>Sin almacén / Servicio</strong> y nunca generará alertas ni descontará inventario.
              </div>
            )}
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="rounded-xl text-xs" onClick={() => setMappingTargetLine(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={savingMapping}
              onClick={handleSaveMappingAndRetry}
              className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {savingMapping && <Loader2 size={13} className="animate-spin mr-1.5" />}
              Guardar y Reevaluar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Registro Manual (Contingencia) */}
      <Dialog open={isManualOpen} onOpenChange={setIsManualOpen}>
        <DialogContent className="max-w-2xl rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <ClipboardCheck size={17} className="text-indigo-500" /> Registro Manual de Descargo (Sin JSON)
            </DialogTitle>
            <DialogDescription className="text-xs">
              Usa esta opción si el correo externo no llegó o necesitas descargar manualmente una factura emitida afuera. No se permiten negativos.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Tipo DTE</Label>
                <Select value={manualTipoDte} onValueChange={setManualTipoDte}>
                  <SelectTrigger className="h-9 text-xs rounded-xl"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="01">01 - Factura CF</SelectItem>
                    <SelectItem value="03">03 - Crédito Fiscal (CCF)</SelectItem>
                    <SelectItem value="11">11 - Exportación</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">N° Factura / Control *</Label>
                <Input value={manualDocNum} onChange={(e) => setManualDocNum(e.target.value)} placeholder="DTE-01-..." className="h-9 text-xs font-mono rounded-xl" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Cliente (opcional)</Label>
                <Input value={manualCustomer} onChange={(e) => setManualCustomer(e.target.value)} placeholder="Nombre cliente" className="h-9 text-xs rounded-xl" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Código de Generación (opc. anti-duplicado)</Label>
                <Input value={manualCodGen} onChange={(e) => setManualCodGen(e.target.value.toUpperCase())} placeholder="UUID si lo tienes" className="h-9 text-xs font-mono rounded-xl uppercase" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Motivo</Label>
                <Input value={manualReason} onChange={(e) => setManualReason(e.target.value)} className="h-9 text-xs rounded-xl" />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-bold">Agregar productos a descontar</Label>
              <Input
                value={manualProdSearch}
                onChange={(e) => setManualProdSearch(e.target.value)}
                placeholder="Buscar por SKU o nombre..."
                className="h-9 text-xs rounded-xl"
              />
              {manualProdSearch.trim().length > 0 && (
                <div className="max-h-36 overflow-y-auto border border-border rounded-xl divide-y divide-border/50">
                  {products
                    .filter((p) => {
                      const q = manualProdSearch.trim().toLowerCase();
                      return p.sku.toLowerCase().includes(q) || p.name.toLowerCase().includes(q);
                    })
                    .slice(0, 10)
                    .map((p) => {
                      const avail = stockByWhSku[`${effectiveWarehouseId}::${p.sku}`] ?? 0;
                      return (
                        <button
                          key={p.sku}
                          type="button"
                          disabled={avail <= 0}
                          onClick={() => {
                            setManualItems((prev) => {
                              const idx = prev.findIndex((i) => i.sku === p.sku);
                              if (idx >= 0) {
                                return prev.map((it, i) => (i === idx ? { ...it, quantity: Math.min(avail, it.quantity + 1) } : it));
                              }
                              return [...prev, { sku: p.sku, name: p.name, quantity: 1, unitPrice: p.price }];
                            });
                            setManualProdSearch('');
                          }}
                          className="w-full px-3 py-2 text-left flex items-center justify-between text-xs hover:bg-muted/50 disabled:opacity-40"
                        >
                          <span className="truncate">
                            <strong className="font-mono mr-1.5">{p.sku}</strong>
                            {p.name}
                          </span>
                          <Badge variant={avail > 0 ? 'outline' : 'destructive'} className="text-[10px] font-mono shrink-0">
                            Stock: {avail}
                          </Badge>
                        </button>
                      );
                    })}
                </div>
              )}

              {manualItems.length > 0 && (
                <div className="border border-border rounded-xl divide-y divide-border/50">
                  {manualItems.map((it) => {
                    const avail = stockByWhSku[`${effectiveWarehouseId}::${it.sku}`] ?? 0;
                    return (
                      <div key={it.sku} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <span className="font-mono font-bold mr-1.5">{it.sku}</span>
                          <span className="truncate">{it.name}</span>
                          <span className="text-[10px] text-muted-foreground ml-2">(Disp: {avail})</span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Input
                            type="number"
                            min="0.01"
                            max={avail}
                            step="1"
                            value={it.quantity}
                            onChange={(e) => {
                              const val = Math.max(0.01, Math.min(avail, parseFloat(e.target.value) || 0));
                              setManualItems((prev) => prev.map((x) => (x.sku === it.sku ? { ...x, quantity: val } : x)));
                            }}
                            className="h-7 w-16 text-center font-mono text-xs"
                          />
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-rose-500"
                            onClick={() => setManualItems((prev) => prev.filter((x) => x.sku !== it.sku))}
                          >
                            <Trash2 size={12} />
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="rounded-xl text-xs" onClick={() => setIsManualOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="button"
              disabled={submittingManual || manualItems.length === 0}
              onClick={handleSubmitManual}
              className="rounded-xl text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {submittingManual && <Loader2 size={13} className="animate-spin mr-1.5" />}
              Descontar Inventario
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Reversión */}
      <Dialog open={Boolean(revertingLog)} onOpenChange={(o) => { if (!o) setRevertingLog(null); }}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-rose-600 flex items-center gap-2">
              <RotateCcw size={16} /> Revertir Descargo Externo
            </DialogTitle>
            <DialogDescription className="text-xs">
              Se reintegrarán las unidades de <strong className="font-mono text-foreground">{revertingLog?.numero_control}</strong> a la bodega <strong>{revertingLog?.warehouse_name}</strong> con registro en Kárdex.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Motivo de reversión *</Label>
              <Textarea rows={2} value={revertReason} onChange={(e) => setRevertReason(e.target.value)} placeholder="Ej. Factura anulada en sistema externo..." className="text-xs rounded-xl" />
            </div>
            {!isSupervisor && (
              <div className="space-y-1">
                <Label className="text-xs font-bold">PIN de Encargado / Admin *</Label>
                <Input type="password" value={revertPin} onChange={(e) => setRevertPin(e.target.value)} className="h-9 text-xs font-mono rounded-xl" />
              </div>
            )}
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="rounded-xl text-xs" onClick={() => setRevertingLog(null)}>
              Cancelar
            </Button>
            <Button type="button" disabled={revertingBusy} onClick={handleConfirmRevert} className="rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white">
              {revertingBusy && <Loader2 size={13} className="animate-spin mr-1.5" />}
              Confirmar Reversión
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Configuración (1 Sucursal + Correo + API Key) */}
      <Dialog open={isConfigOpen} onOpenChange={setIsConfigOpen}>
        <DialogContent className="max-w-lg rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black flex items-center gap-2">
              <Settings size={17} className="text-indigo-500" /> Configuración de Descargo por DTE Externo
            </DialogTitle>
            <DialogDescription className="text-xs">
              Configuración optimizada para 1 sucursal. Si el NIT del emisor en el JSON coincide con el tuyo ({tenantNit || 'configurado en Correo DTE'}), se procesa como venta y descuenta inventario.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between p-3 rounded-xl border border-border">
              <div>
                <div className="text-xs font-bold">Activar descargo automático por correo</div>
                <div className="text-[10.5px] text-muted-foreground">Al recibir copia (CC) con .json/.zip en tu buzón inbound.</div>
              </div>
              <Switch
                checked={configDraft.auto_deduct_on_email}
                onCheckedChange={(v) => setConfigDraft((p) => ({ ...p, auto_deduct_on_email: v }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Bodega principal de salida (Sucursal Única)</Label>
              <Select
                value={configDraft.default_warehouse_id || effectiveWarehouseId}
                onValueChange={(v) => setConfigDraft((p) => ({ ...p, default_warehouse_id: v }))}
              >
                <SelectTrigger className="h-9 text-xs font-bold rounded-xl"><SelectValue placeholder="Seleccionar bodega" /></SelectTrigger>
                <SelectContent>
                  {warehouses.map((w) => (
                    <SelectItem key={w.id} value={w.id} className="text-xs">{w.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl border border-border">
              <div>
                <div className="text-xs font-bold">Descontar también en Notas de Remisión (DTE-04)</div>
                <div className="text-[10.5px] text-muted-foreground">Desactívalo si el facturador luego emite factura 01/03 por la misma entrega.</div>
              </div>
              <Switch
                checked={configDraft.deduct_on_dte_04}
                onCheckedChange={(v) => setConfigDraft((p) => ({ ...p, deduct_on_dte_04: v }))}
              />
            </div>

            <div className="p-3 rounded-xl bg-muted/40 border border-border space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-[11px] font-black uppercase flex items-center gap-1.5">
                  <KeyRound size={12} className="text-indigo-500" /> API Key para conexión directa (Opcional)
                </Label>
                <Button size="sm" variant="outline" onClick={() => handleSaveConfig(true)} disabled={savingConfig} className="h-7 text-[10px] rounded-lg">
                  {configDraft.api_key ? 'Regenerar' : 'Generar Key'}
                </Button>
              </div>
              {configDraft.api_key ? (
                <div className="flex items-center gap-2">
                  <Input readOnly value={configDraft.api_key} className="h-8 text-[11px] font-mono bg-background" />
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8 shrink-0"
                    onClick={() => {
                      navigator.clipboard?.writeText(configDraft.api_key);
                      toast({ title: 'API Key copiada', description: 'Header: x-api-key en POST /api/inventory/external-sale-dte' });
                    }}
                  >
                    <Copy size={12} />
                  </Button>
                </div>
              ) : (
                <p className="text-[10.5px] text-muted-foreground">
                  Si el otro facturador desea enviar el JSON directo vía HTTP POST, genera una llave aquí.
                </p>
              )}
            </div>

            <div className="text-[10.5px] text-muted-foreground">
              Equivalencias de códigos guardadas: <strong className="text-foreground">{mappings.length}</strong>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" className="rounded-xl text-xs" onClick={() => setIsConfigOpen(false)}>
              Cerrar
            </Button>
            <Button type="button" disabled={savingConfig} onClick={() => handleSaveConfig(false)} className="rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white">
              {savingConfig && <Loader2 size={13} className="animate-spin mr-1.5" />}
              Guardar Configuración
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
