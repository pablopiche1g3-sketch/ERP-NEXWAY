'use client';

import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CheckCircle2,
  ExternalLink,
  FolderSync,
  HardDrive,
  Loader2,
  RefreshCw,
  Save,
  Server,
  AlertCircle,
  Download
} from 'lucide-react';
import { fetchAllSupabaseRows } from '@/lib/supabase-pagination';
import { logAuditEvent } from '@/lib/audit-trail';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  CLOUD_PROVIDER_META,
  CloudStorageConfig,
  CloudStorageProvider,
  DEFAULT_CLOUD_STORAGE_CONFIG,
  extractGoogleDriveFolderId,
  loadCloudStorageConfig,
  saveCloudStorageConfig
} from '@/lib/cloud-storage-config';

const PROVIDER_LIST: CloudStorageProvider[] = [
  'supabase_internal',
  'google_drive',
  'onedrive',
  'dropbox',
  'custom_cloud'
];

export default function CloudStorageSettingsCard() {
  const { toast } = useToast();
  const [config, setConfig] = useState<CloudStorageConfig>(DEFAULT_CLOUD_STORAGE_CONFIG);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingBackup, setExportingBackup] = useState(false);

  const handleDownloadFullJsonBackup = async () => {
    setExportingBackup(true);
    try {
      const safeFetch = async (table: string) => {
        try {
          return await fetchAllSupabaseRows(table, '*');
        } catch {
          return [];
        }
      };

      const tableNames = [
        'branches',
        'warehouses',
        'inventory',
        'inventory_stock',
        'customers',
        'suppliers',
        'sales',
        'sales_items',
        'purchases',
        'purchase_items',
        'journal',
        'journal_lines',
        'kardex',
        'daily_closings',
        'cxc_payments',
        'cxp_payments',
        'credit_notes',
        'debit_notes',
        'quedan',
        'bank_accounts',
        'bank_transactions',
        'quotations',
        'purchase_orders',
        'purchase_order_items',
        'transfers',
        'payroll_records',
        'price_lists',
        'price_list_items',
      ] as const;

      const results = await Promise.all(tableNames.map((t) => safeFetch(t)));
      const dataObj: Record<string, any[]> = {};
      const countsObj: Record<string, number> = {};
      tableNames.forEach((t, idx) => {
        dataObj[t] = results[idx] || [];
        countsObj[t] = dataObj[t].length;
      });

      const exportedAt = new Date().toISOString();
      const rawDataJson = JSON.stringify(dataObj);
      let sha256 = 'N/A';
      if (typeof window !== 'undefined' && window.crypto?.subtle) {
        const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(rawDataJson));
        sha256 = Array.from(new Uint8Array(digest))
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
      }

      const payload = {
        exportedAt,
        schema: 'erp-nexway-backup-v2',
        integritySha256: sha256,
        excludedBySecurityPolicy: [
          'auth.users (credenciales Supabase Auth)',
          'system_config (bóveda fiscal .crt cifrada y secretos)',
          'storage.objects (PDFs/adjuntos — respaldar vía Supabase Storage / PITR)',
        ],
        counts: countsObj,
        data: dataObj,
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ERP_NEXWAY_Respaldo_Operativo_${exportedAt.slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 3000);

      void logAuditEvent({
        module: 'GERENCIA',
        action: 'BACKUP_JSON_EXPORTED',
        entity: 'respaldo_operativo_json',
        summary: `Respaldo JSON v2 exportado (${tableNames.length} tablas · SHA-256 ${sha256.slice(0, 12)}...).`,
        severity: 'WARNING',
        metadata: { counts: countsObj, sha256 },
      });

      toast({
        title: 'Respaldo operativo descargado ✓',
        description: `${tableNames.length} tablas exportadas (${countsObj.inventory} SKUs, ${countsObj.sales} ventas, ${countsObj.journal} partidas, ${countsObj.kardex} kárdex) con huella SHA-256 registrada en bitácora.`,
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error generando respaldo', description: err?.message });
    } finally {
      setExportingBackup(false);
    }
  };
  const [testingPython, setTestingPython] = useState(false);
  const [pythonHealth, setPythonHealth] = useState<'idle' | 'online' | 'offline'>('idle');

  useEffect(() => {
    let active = true;
    loadCloudStorageConfig()
      .then((cfg) => {
        if (active) setConfig(cfg);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveCloudStorageConfig(config);
      toast({
        title: 'Almacenamiento en la Nube Guardado',
        description: `Proveedor activo: ${CLOUD_PROVIDER_META[config.provider].label}`
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Error al guardar configuración',
        description: err?.message || 'No se pudo guardar la configuración de nube.'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleTestPythonService = async () => {
    const baseUrl = (config.pythonDteServiceUrl || 'http://localhost:8000').replace(/\/+$/, '');
    setTestingPython(true);
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4500);
      const res = await fetch(`${baseUrl}/api/v1/health`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setPythonHealth('online');
      toast({
        title: 'Microservicio Python DTE Conectado',
        description: `WeasyPrint PDF activo en ${baseUrl}`
      });
    } catch {
      setPythonHealth('offline');
      toast({
        variant: 'destructive',
        title: 'Servicio Python DTE no responde',
        description: `No se detectó dte-pdf-service en ${baseUrl}. El visor DTE JSON nativo del navegador seguirá funcionando normalmente.`
      });
    } finally {
      setTestingPython(false);
    }
  };

  const providerMeta = CLOUD_PROVIDER_META[config.provider];

  return (
    <Card className="border shadow-md rounded-2xl bg-card overflow-hidden">
      <CardHeader className="bg-slate-900 text-white p-6 dark:bg-slate-950">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-black uppercase tracking-tight">
              <Cloud className="text-sky-400" size={20} />
              Almacenamiento en la Nube y Visor DTE (Bóveda Documental)
            </CardTitle>
            <CardDescription className="text-slate-400 text-xs mt-1">
              Vincula Google Drive, OneDrive, Dropbox o tu propia nube para respaldar archivos y configura el motor PDF de Python.
            </CardDescription>
          </div>
          <Badge className="bg-sky-500/20 text-sky-300 border border-sky-400/30 text-[10px] font-bold">
            {providerMeta.shortLabel}
          </Badge>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {loading ? (
          <div className="py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="animate-spin h-4 w-4" /> Cargando configuración de nube...
          </div>
        ) : (
          <>
            {/* Selector de Proveedor */}
            <div className="space-y-2.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">
                Proveedor de Almacenamiento para la Bóveda Documental
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                {PROVIDER_LIST.map((prov) => {
                  const meta = CLOUD_PROVIDER_META[prov];
                  const selected = config.provider === prov;
                  return (
                    <button
                      key={prov}
                      type="button"
                      onClick={() => setConfig({ ...config, provider: prov })}
                      className={`p-3 rounded-xl border text-left transition-all ${
                        selected
                          ? 'bg-indigo-500/10 border-indigo-500 ring-1 ring-indigo-500/40'
                          : 'bg-muted/30 border-border hover:bg-muted/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-xs font-bold text-foreground">{meta.shortLabel}</span>
                        {prov === 'supabase_internal' ? (
                          <HardDrive size={14} className={selected ? 'text-indigo-500' : 'text-muted-foreground'} />
                        ) : (
                          <Cloud size={14} className={selected ? 'text-indigo-500' : 'text-muted-foreground'} />
                        )}
                      </div>
                      <p className="text-[10px] text-muted-foreground mt-1 line-clamp-2">{meta.description}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Configuración específica del proveedor externo */}
            {config.provider !== 'supabase_internal' && (
              <div className="p-4 rounded-xl bg-muted/30 border border-border space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <FolderSync size={15} className="text-indigo-500" />
                    Conexión con {providerMeta.label}
                  </div>
                  {config.folderUrl && (
                    <a
                      href={config.folderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
                    >
                      Abrir carpeta en la nube <ExternalLink size={12} />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                      Nombre de la Carpeta Raíz
                    </Label>
                    <Input
                      value={config.folderName}
                      onChange={(e) => setConfig({ ...config, folderName: e.target.value })}
                      placeholder="Ej. ERP-NEXWAY Documentos 2026"
                      className="h-10 text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                      Correo de Cuenta Vinculada (Opcional)
                    </Label>
                    <Input
                      type="email"
                      value={config.accountEmail}
                      onChange={(e) => setConfig({ ...config, accountEmail: e.target.value })}
                      placeholder="gerencia@miempresa.com"
                      className="h-10 text-xs bg-background"
                    />
                  </div>

                  <div className="space-y-1.5 md:col-span-2">
                    <Label className="text-[10px] font-bold uppercase text-muted-foreground">
                      URL de Carpeta Compartida en {providerMeta.shortLabel}
                    </Label>
                    <Input
                      value={config.folderUrl}
                      onChange={(e) => {
                        const url = e.target.value;
                        setConfig({
                          ...config,
                          folderUrl: url,
                          folderId:
                            config.provider === 'google_drive'
                              ? extractGoogleDriveFolderId(url)
                              : config.folderId
                        });
                      }}
                      placeholder={providerMeta.placeholderUrl}
                      className="h-10 text-xs font-mono bg-background"
                    />
                    {config.provider === 'google_drive' && config.folderId && (
                      <p className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                        ✓ Folder ID detectado: {config.folderId}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-border/60">
                  <div>
                    <div className="text-xs font-bold text-foreground">Acceso directo desde Bóveda Documental</div>
                    <p className="text-[10px] text-muted-foreground">
                      Muestra el botón de carpeta en la nube y permite vincular archivos alojados en {providerMeta.shortLabel}.
                    </p>
                  </div>
                  <Switch
                    checked={config.autoBackupEnabled}
                    onCheckedChange={(val) => setConfig({ ...config, autoBackupEnabled: val })}
                  />
                </div>
              </div>
            )}

            {/* Respaldo Plano Descargable Completo (JSON) */}
            <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-500/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-black text-foreground">Respaldo Plano Completo de Base de Datos (.JSON)</div>
                <p className="text-[10.5px] text-muted-foreground">
                  Descarga una copia portátil con sucursales, bodegas, inventario, existencias, clientes, proveedores, ventas, compras y libro diario.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                disabled={exportingBackup}
                onClick={handleDownloadFullJsonBackup}
                className="h-9 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black gap-1.5"
              >
                {exportingBackup ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
                Descargar Respaldo (.json)
              </Button>
            </div>

            {/* Microservicio Python PDF DTE (Avanzado / Opcional) */}
            <details className="rounded-xl bg-muted/20 border border-border overflow-hidden">
              <summary className="px-4 py-3 cursor-pointer flex flex-wrap items-center justify-between gap-2 select-none hover:bg-muted/30 transition-colors">
                <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Server size={15} className="text-muted-foreground" />
                  Avanzado · Agente Local Python (Opcional — Solo Impresión Silenciosa Windows)
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30">
                    No requerido (PDF nativo activo)
                  </Badge>
                  {pythonHealth === 'online' && (
                    <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 text-[10px]">
                      <CheckCircle2 size={11} className="mr-1" /> En línea
                    </Badge>
                  )}
                </div>
              </summary>
              <div className="px-4 pb-4 pt-2 border-t border-border/60 space-y-3">
                <p className="text-[11px] text-muted-foreground">
                  <strong>ERP-NEXWAY ya genera e imprime todos los PDFs oficialmente en la nube y navegador sin instalar Python.</strong> Este microservicio local (<code className="font-mono text-[10px]">dte-pdf-service</code>) es 100% opcional y solo sirve si una PC Windows necesita imprimir tickets/facturas de forma silenciosa directa sin mostrar la ventana de impresión.
                </p>
                <div className="flex flex-col sm:flex-row gap-2">
                  <Input
                    value={config.pythonDteServiceUrl}
                    onChange={(e) => setConfig({ ...config, pythonDteServiceUrl: e.target.value })}
                    placeholder="http://localhost:8000"
                    className="h-9 text-xs font-mono bg-background flex-1"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleTestPythonService}
                    disabled={testingPython}
                    className="h-9 text-xs gap-1.5"
                  >
                    {testingPython ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    Probar Conexión
                  </Button>
                </div>
              </div>
            </details>

            <Button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="w-full h-11 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs gap-2"
            >
              {saving ? <Loader2 className="animate-spin h-4 w-4" /> : <Save size={15} />}
              GUARDAR AJUSTES DE NUBE Y VISOR DTE
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
