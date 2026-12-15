'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  CreditCard,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Save,
  UserCog,
  UserPlus,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { SV_TERRITORIAL_V2 } from '@/lib/hacienda-tax-2026';

interface QuickCustomerEditDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customer: any | null; // null = crear cliente rápido
  initialName?: string;
  canEditCredit?: boolean;
  onSaved: (savedCustomer: any, isNew: boolean) => void;
}

export default function QuickCustomerEditDialog({
  open,
  onOpenChange,
  customer,
  initialName = '',
  canEditCredit = false,
  onSaved,
}: QuickCustomerEditDialogProps) {
  const { toast } = useToast();
  const isNew = !customer?.id;

  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [nit, setNit] = useState('');
  const [nrc, setNrc] = useState('');
  const [giro, setGiro] = useState('');
  const [tipoContribuyente, setTipoContribuyente] = useState('Consumidor Final');
  const [departamento, setDepartamento] = useState('06');
  const [municipio, setMunicipio] = useState('23');
  const [distrito, setDistrito] = useState('San Salvador');
  const [creditLimit, setCreditLimit] = useState('0');
  const [creditDays, setCreditDays] = useState('30');

  const selectedDeptObj =
    SV_TERRITORIAL_V2.find((d) => d.code === departamento) || SV_TERRITORIAL_V2[0];
  const selectedMuniObj =
    selectedDeptObj.municipalities.find((m) => m.code === municipio) ||
    selectedDeptObj.municipalities[0];

  useEffect(() => {
    if (!open) return;
    if (customer?.id) {
      setName(String(customer.name || ''));
      setEmail(String(customer.email || ''));
      setPhone(String(customer.phone || ''));
      setAddress(String(customer.address || ''));
      setNit(String(customer.nit || ''));
      setNrc(String(customer.nrc || ''));
      setGiro(String(customer.giro || customer.actividad_economica || customer.descActividad || ''));
      setTipoContribuyente(
        String(
          customer.tipo_contribuyente ||
            customer.category ||
            (customer.nrc ? 'Contribuyente CCF' : 'Consumidor Final')
        )
      );
      setCreditLimit(String(Number(customer.credit_limit || 0)));
      setCreditDays(String(Number(customer.credit_days || 30)));
      const dCode = String(customer.departamento || '06');
      const dept = SV_TERRITORIAL_V2.find((d) => d.code === dCode) || SV_TERRITORIAL_V2[0];
      const mCode = String(customer.municipio || dept.municipalities[0].code);
      const muni = dept.municipalities.find((m) => m.code === mCode) || dept.municipalities[0];
      setDepartamento(dept.code);
      setMunicipio(muni.code);
      setDistrito(String(customer.distrito || muni.districts[0] || 'San Salvador'));
    } else {
      setName(initialName.trim());
      setEmail('');
      setPhone('');
      setAddress('');
      setNit('');
      setNrc('');
      setGiro('');
      setTipoContribuyente('Consumidor Final');
      setDepartamento('06');
      setMunicipio('23');
      setDistrito('San Salvador');
      setCreditLimit('0');
      setCreditDays('30');
    }
  }, [open, customer, initialName]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      toast({
        variant: 'destructive',
        title: 'Nombre requerido',
        description: 'Ingresa el nombre o razón social del cliente.',
      });
      return;
    }

    const parsedLimit = Math.max(0, parseFloat(creditLimit) || 0);
    const parsedDays = Math.max(0, parseInt(creditDays) || 30);

    setSaving(true);
    try {
      const basePayload: Record<string, any> = {
        name: cleanName,
        email: email.trim() || null,
        phone: phone.trim() || null,
        address: address.trim() || null,
        nit: nit.trim() || null,
        nrc: nrc.trim() || null,
      };
      if (canEditCredit) {
        basePayload.credit_limit = parsedLimit;
      }

      let savedRow: any = null;

      if (isNew) {
        let { data, error } = await supabase
          .from('customers')
          .insert(basePayload)
          .select('*')
          .single();

        if (error) {
          // Fallback mínimo si alguna columna opcional difiere
          const retry = await supabase
            .from('customers')
            .insert({
              name: cleanName,
              email: email.trim() || null,
              nit: nit.trim() || null,
              nrc: nrc.trim() || null,
            })
            .select('*')
            .single();
          if (retry.error) throw retry.error;
          data = retry.data;
        }
        savedRow = data;
      } else {
        let { data, error } = await supabase
          .from('customers')
          .update(basePayload)
          .eq('id', customer.id)
          .select('*')
          .single();

        if (error) {
          const retry = await supabase
            .from('customers')
            .update({
              name: cleanName,
              email: email.trim() || null,
              nit: nit.trim() || null,
              nrc: nrc.trim() || null,
            })
            .eq('id', customer.id)
            .select('*')
            .single();
          if (retry.error) throw retry.error;
          data = retry.data;
        }
        savedRow = data;
      }

      const custId = savedRow?.id || customer?.id;
      const extendedFields: Record<string, any> = {
        giro: giro.trim(),
        actividad_economica: giro.trim(),
        descActividad: giro.trim(),
        tipo_contribuyente: tipoContribuyente,
        category: tipoContribuyente,
        phone: phone.trim(),
        address: address.trim(),
        departamento,
        municipio,
        distrito,
        ...(canEditCredit
          ? { credit_limit: parsedLimit, credit_days: parsedDays }
          : {
              credit_limit: Number(customer?.credit_limit || 0),
              credit_days: Number(customer?.credit_days || 30),
            }),
      };

      // Sincronizar metadatos extendidos en system_config (customers_extended_metadata)
      if (custId) {
        try {
          const { data: metaRow } = await supabase
            .from('system_config')
            .select('value')
            .eq('key', 'customers_extended_metadata')
            .maybeSingle();

          const currentMeta =
            metaRow?.value && typeof metaRow.value === 'object' ? { ...(metaRow.value as any) } : {};
          const nextMeta = {
            ...currentMeta,
            [custId]: {
              ...(currentMeta[custId] || {}),
              ...extendedFields,
            },
          };

          await supabase
            .from('system_config')
            .upsert({ key: 'customers_extended_metadata', value: nextMeta }, { onConflict: 'key' });

          if (typeof window !== 'undefined') {
            try {
              localStorage.setItem('nexway_customers_extended_meta', JSON.stringify(nextMeta));
            } catch {}
          }
        } catch (metaErr) {
          console.warn('No se pudo actualizar customers_extended_metadata:', metaErr);
        }
      }

      const enriched = {
        ...(customer || {}),
        ...(savedRow || {}),
        ...basePayload,
        ...extendedFields,
        id: custId,
      };

      toast({
        title: isNew ? 'Cliente Registrado ✓' : 'Cliente Actualizado ✓',
        description: `${cleanName} quedó listo en el POS sin perder tu venta actual.`,
      });

      onSaved(enriched, isNew);
      onOpenChange(false);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'No se pudo guardar el cliente',
        description: err?.message || 'Verifica los datos e intenta nuevamente.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl rounded-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-sm font-black flex items-center gap-2">
            {isNew ? (
              <>
                <UserPlus size={16} className="text-primary" /> Registro Rápido de Cliente (POS)
              </>
            ) : (
              <>
                <UserCog size={16} className="text-primary" /> Ajustes Rápidos de Cliente
              </>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Actualiza correo DTE, datos fiscales (NIT/NRC/Giro), contacto o crédito al instante sin salir de Facturación.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          {/* Bloque 1: Identidad y Contacto */}
          <div className="space-y-3 p-3.5 rounded-xl bg-muted/25 border border-border">
            <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground">
              1. Identidad y Contacto
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Nombre / Razón Social *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej. Constructora El Valle S.A. de C.V."
                className="h-9 rounded-lg text-xs font-semibold"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold flex items-center gap-1">
                  <Mail size={11} className="text-primary" /> Correo DTE
                </Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="facturacion@cliente.com"
                  className="h-9 rounded-lg text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold flex items-center gap-1">
                  <Phone size={11} className="text-primary" /> Teléfono
                </Label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="7000-0000"
                  className="h-9 rounded-lg text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-bold flex items-center gap-1">
                <MapPin size={11} className="text-primary" /> Dirección Fiscal / Entrega
              </Label>
              <Input
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Dirección completa..."
                className="h-9 rounded-lg text-xs"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Departamento (DTE v2.0)</Label>
                <Select
                  value={departamento}
                  onValueChange={(val) => {
                    const nextDept = SV_TERRITORIAL_V2.find((d) => d.code === val) || SV_TERRITORIAL_V2[0];
                    setDepartamento(nextDept.code);
                    setMunicipio(nextDept.municipalities[0].code);
                    setDistrito(nextDept.municipalities[0].districts[0] || '');
                  }}
                >
                  <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {SV_TERRITORIAL_V2.map((d) => (
                      <SelectItem key={d.code} value={d.code} className="text-xs">
                        {d.code} · {d.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Municipio (44 MH)</Label>
                <Select
                  value={municipio}
                  onValueChange={(val) => {
                    const nextMuni =
                      selectedDeptObj.municipalities.find((m) => m.code === val) ||
                      selectedDeptObj.municipalities[0];
                    setMunicipio(nextMuni.code);
                    setDistrito(nextMuni.districts[0] || '');
                  }}
                >
                  <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectedDeptObj.municipalities.map((m) => (
                      <SelectItem key={m.code} value={m.code} className="text-xs">
                        {m.code} · {m.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Distrito (Oblig. Dic 2026)</Label>
                <Select value={distrito} onValueChange={setDistrito}>
                  <SelectTrigger className="h-8 rounded-lg text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {selectedMuniObj.districts.map((dist) => (
                      <SelectItem key={dist} value={dist} className="text-xs">
                        {dist}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          {/* Bloque 2: Datos Fiscales MH */}
          <div className="space-y-3 p-3.5 rounded-xl bg-muted/25 border border-border">
            <div className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Building2 size={11} /> 2. Datos Fiscales (Hacienda / CCF)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold">NIT / DUI</Label>
                <Input
                  value={nit}
                  onChange={(e) => setNit(e.target.value)}
                  placeholder="0614-..."
                  className="h-9 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">NRC</Label>
                <Input
                  value={nrc}
                  onChange={(e) => setNrc(e.target.value)}
                  placeholder="123456-7"
                  className="h-9 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Tipo Contribuyente</Label>
                <Select value={tipoContribuyente} onValueChange={setTipoContribuyente}>
                  <SelectTrigger className="h-9 rounded-lg text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Consumidor Final" className="text-xs">Consumidor Final</SelectItem>
                    <SelectItem value="Contribuyente CCF" className="text-xs">Contribuyente (CCF)</SelectItem>
                    <SelectItem value="Pequeño Contribuyente" className="text-xs">Pequeño Contribuyente</SelectItem>
                    <SelectItem value="Mediano Contribuyente" className="text-xs">Mediano Contribuyente</SelectItem>
                    <SelectItem value="Gran Contribuyente" className="text-xs">Gran Contribuyente (Ret. 1%)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Giro / Actividad Económica</Label>
              <Input
                value={giro}
                onChange={(e) => setGiro(e.target.value)}
                placeholder="Ej. Venta al por mayor de materiales de construcción..."
                className="h-9 rounded-lg text-xs"
              />
            </div>
          </div>

          {/* Bloque 3: Condiciones de Crédito */}
          <div className="space-y-2.5 p-3.5 rounded-xl bg-muted/25 border border-border">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <CreditCard size={11} /> 3. Condiciones de Crédito
              </span>
              {!canEditCredit && (
                <span className="text-[10px] text-amber-600 dark:text-amber-400 font-semibold">
                  Solo Admin / Encargado puede editar crédito
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Límite de Crédito ($)</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  disabled={!canEditCredit}
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  className="h-9 rounded-lg text-xs font-mono font-bold"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Plazo de Crédito (Días)</Label>
                <Input
                  type="number"
                  min="0"
                  disabled={!canEditCredit}
                  value={creditDays}
                  onChange={(e) => setCreditDays(e.target.value)}
                  className="h-9 rounded-lg text-xs font-mono font-bold"
                />
              </div>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="h-9 rounded-xl text-xs font-bold">
              Cancelar
            </Button>
            <Button type="submit" disabled={saving} className="h-9 rounded-xl text-xs font-black gap-1.5 px-5">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              {saving ? 'Guardando...' : isNew ? 'Crear y Seleccionar' : 'Guardar Cambios'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
