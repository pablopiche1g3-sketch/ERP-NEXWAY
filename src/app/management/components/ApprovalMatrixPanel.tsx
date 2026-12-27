'use client';

import React, { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  DEFAULT_APPROVAL_MATRIX,
  loadApprovalMatrixRules,
  saveApprovalMatrixRules,
  type ApprovalMatrixRule,
  type ApprovalOperationType,
} from '@/lib/approval-matrix';
import { Loader2, Save, ShieldCheck } from 'lucide-react';

export default function ApprovalMatrixPanel() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState<ApprovalMatrixRule[]>(DEFAULT_APPROVAL_MATRIX);
  const [branches, setBranches] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    Promise.all([
      loadApprovalMatrixRules(),
      supabase.from('branches').select('id, name').order('name'),
    ])
      .then(([loadedRules, brRes]) => {
        setRules(loadedRules);
        setBranches((brRes.data || []) as any[]);
      })
      .finally(() => setLoading(false));
  }, []);

  const updateRule = (op: ApprovalOperationType, patch: Partial<ApprovalMatrixRule>) => {
    setRules((prev) => prev.map((r) => (r.operation === op ? { ...r, ...patch } : r)));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await saveApprovalMatrixRules(rules);
      if (!res.ok) throw new Error(res.error || 'No se pudo guardar la matriz.');
      toast({
        title: 'Matriz de Autorizaciones guardada ✓',
        description: 'Los niveles de aprobación por operación, monto y sucursal están activos en el servidor.',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="bg-card border-border rounded-2xl shadow-sm overflow-hidden">
      <CardHeader className="p-5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-sm font-black flex items-center gap-2">
            <ShieldCheck size={16} className="text-indigo-500" /> Matriz de Autorizaciones
          </CardTitle>
          <CardDescription className="text-xs">
            Define qué operaciones exigen PIN de Encargado o aprobación de Gerencia según monto, sucursal y motivo obligatorio.
          </CardDescription>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={saving}
          onClick={handleSave}
          className="h-9 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1.5"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          Guardar Reglas
        </Button>
      </CardHeader>

      <CardContent className="p-0">
        {loading ? (
          <div className="py-12 flex justify-center">
            <Loader2 size={22} className="animate-spin text-indigo-500" />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-muted-foreground">
                <tr className="text-left">
                  <th className="p-3 text-[10px] font-black uppercase">Operación</th>
                  <th className="p-3 text-[10px] font-black uppercase text-center">Activa</th>
                  <th className="p-3 text-[10px] font-black uppercase w-32">Desde ($)</th>
                  <th className="p-3 text-[10px] font-black uppercase w-36">Tope Encargado ($)</th>
                  <th className="p-3 text-[10px] font-black uppercase">Nivel Superior</th>
                  <th className="p-3 text-[10px] font-black uppercase w-36">Sucursal</th>
                  <th className="p-3 text-[10px] font-black uppercase text-center">Motivo Oblig.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {rules.map((r) => (
                  <tr key={r.operation} className={!r.enabled ? 'opacity-55' : 'hover:bg-muted/20'}>
                    <td className="p-3">
                      <div className="font-bold text-foreground">{r.label}</div>
                      <div className="text-[10.5px] text-muted-foreground">{r.description}</div>
                    </td>
                    <td className="p-3 text-center">
                      <Switch
                        checked={r.enabled}
                        onCheckedChange={(v) => updateRule(r.operation, { enabled: v })}
                      />
                    </td>
                    <td className="p-3">
                      <Input
                        type="number"
                        min={0}
                        step="1"
                        value={r.thresholdAmount}
                        onChange={(e) => updateRule(r.operation, { thresholdAmount: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="h-8 w-24 font-mono text-xs"
                      />
                    </td>
                    <td className="p-3">
                      <Input
                        type="number"
                        min={0}
                        step="10"
                        value={r.maxAmountEncargado}
                        onChange={(e) => updateRule(r.operation, { maxAmountEncargado: Math.max(0, parseFloat(e.target.value) || 0) })}
                        className="h-8 w-28 font-mono font-bold text-xs"
                      />
                    </td>
                    <td className="p-3">
                      <Badge variant="outline" className="text-[10px] font-bold border-indigo-500/40 text-indigo-700 dark:text-indigo-300 whitespace-nowrap">
                        &gt; ${Number(r.maxAmountEncargado || 0).toFixed(0)} → Admin
                      </Badge>
                    </td>
                    <td className="p-3">
                      <select
                        value={r.branchScope || 'TODAS'}
                        onChange={(e) => updateRule(r.operation, { branchScope: e.target.value })}
                        className="h-8 w-32 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold"
                      >
                        <option value="TODAS">Todas</option>
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-3 text-center">
                      <Switch
                        checked={r.requireReason}
                        onCheckedChange={(v) => updateRule(r.operation, { requireReason: v })}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
