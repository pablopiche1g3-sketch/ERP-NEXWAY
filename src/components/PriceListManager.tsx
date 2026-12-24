'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, 
  Trash2, 
  Search, 
  Upload, 
  Download, 
  Calendar, 
  FileSpreadsheet, 
  Loader2, 
  Settings, 
  ClipboardList 
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ScrollArea } from '@/components/ui/scroll-area';
import { supabase } from '@/supabase/client';
import { useToast } from '@/hooks/use-toast';
import * as XLSX from 'xlsx';

export function PriceListManager() {
  const { toast } = useToast();
  
  // Price lists states
  const [priceLists, setPriceLists] = useState<any[]>([]);
  const [selectedListId, setSelectedListId] = useState<string>('');
  const [newListName, setNewListName] = useState('');
  const [priceListItems, setPriceListItems] = useState<any[]>([]);
  const [linkedCustomersCount, setLinkedCustomersCount] = useState<number>(0);
  const [loadingListItems, setLoadingListItems] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [downloadingTemplate, setDownloadingTemplate] = useState(false);
  const [itemsSearchTerm, setItemsSearchTerm] = useState('');
  
  // Report monthly states
  const [reportMonth, setReportMonth] = useState('');
  const [isGeneratingReport, setIsGeneratingReport] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadPriceLists = async () => {
    try {
      const { data, error } = await supabase
        .from('price_lists')
        .select('*')
        .order('name');
      if (error) throw error;
      setPriceLists(data || []);
    } catch (err) {
      console.error('Error al cargar listas de precios:', err);
    }
  };

  const loadPriceListItems = async (listId: string) => {
    if (!listId) {
      setPriceListItems([]);
      return;
    }
    try {
      setLoadingListItems(true);
      const [{ data, error }, { count: custCount }] = await Promise.all([
        supabase
          .from('price_list_items')
          .select('*')
          .eq('price_list_id', listId)
          .order('sku'),
        supabase
          .from('customers')
          .select('id', { count: 'exact', head: true })
          .eq('price_list_id', listId),
      ]);
      if (error) throw error;
      setPriceListItems(data || []);
      setLinkedCustomersCount(Number(custCount || 0));
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error', description: 'No se pudieron cargar los productos de la lista.' });
    } finally {
      setLoadingListItems(false);
    }
  };

  useEffect(() => {
    loadPriceLists();
  }, []);

  useEffect(() => {
    if (selectedListId) {
      loadPriceListItems(selectedListId);
    } else {
      setPriceListItems([]);
    }
  }, [selectedListId]);

  const handleCreatePriceList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newListName.trim()) return;
    try {
      const { data, error } = await supabase
        .from('price_lists')
        .insert({ name: newListName.trim() })
        .select()
        .single();
      if (error) throw error;
      toast({ title: 'Lista creada', description: `Se creó la lista "${newListName}"` });
      setNewListName('');
      await loadPriceLists();
      if (data) setSelectedListId(data.id);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message || 'No se pudo crear la lista.' });
    }
  };

  const handleDeletePriceList = async () => {
    if (!selectedListId) return;
    if (!confirm('¿Está seguro de eliminar esta lista de precios por completo?')) return;
    try {
      const { error } = await supabase
        .from('price_lists')
        .delete()
        .eq('id', selectedListId);
      if (error) throw error;
      toast({ title: 'Lista eliminada', description: 'La lista de precios fue removida.' });
      setSelectedListId('');
      await loadPriceLists();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    }
  };

  const handleExcelUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedListId) return;

    setIsUploading(true);
    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws) as any[];

        const itemsToInsert = data.map((row: any) => {
          const sku = (row.CODIGO || row.Codigo || row.codigo || row.SKU || row.sku || '').toString().trim().toUpperCase();
          const description = (row.DESCRIPCION || row.Descripcion || row.descripcion || row.NOMBRE_REFERENCIA || row.NAME || row.name || '');
          const rawPrice =
            row.PRECIO_ESPECIAL ??
            row['PRECIO ESPECIAL'] ??
            row.PRECIO ??
            row.Precio ??
            row.precio ??
            row.PRICE ??
            row.price ??
            '';
          const price = parseFloat(String(rawPrice).replace(/[^0-9.-]/g, ''));

          return {
            price_list_id: selectedListId,
            sku,
            description,
            price
          };
        }).filter(item => item.sku && !isNaN(item.price) && item.price > 0);

        if (itemsToInsert.length === 0) {
          throw new Error('No se encontraron filas válidas. Usa las columnas CODIGO (o SKU) y PRECIO (o PRECIO_ESPECIAL) con monto > 0.');
        }

        const { error } = await supabase
          .from('price_list_items')
          .upsert(itemsToInsert, { onConflict: 'price_list_id,sku' });

        if (error) throw error;

        toast({ title: 'Carga Exitosa', description: `Se importaron ${itemsToInsert.length} productos a la lista.` });
        loadPriceListItems(selectedListId);
      } catch (err: any) {
        console.error(err);
        toast({ variant: 'destructive', title: 'Error al cargar Excel', description: err.message || 'Verifique el formato.' });
      } finally {
        setIsUploading(false);
        if (e.target) e.target.value = '';
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadTemplate = async () => {
    setDownloadingTemplate(true);
    try {
      const { data: invData } = await supabase
        .from('inventory')
        .select('sku, name, price')
        .order('name')
        .limit(150);

      const existingMap = new Map<string, number>();
      priceListItems.forEach((it) => existingMap.set(String(it.sku || '').toUpperCase(), Number(it.price || 0)));

      const rows =
        (invData && invData.length > 0)
          ? invData.map((p: any) => {
              const skuUp = String(p.sku || '').toUpperCase();
              const existingSpecial = existingMap.get(skuUp);
              return {
                CODIGO: skuUp,
                DESCRIPCION: p.name || skuUp,
                PRECIO_NORMAL_REF: Number(p.price || 0),
                PRECIO_ESPECIAL: existingSpecial !== undefined ? existingSpecial : '',
              };
            })
          : [
              { CODIGO: 'SKU-001', DESCRIPCION: 'Producto ejemplo 1', PRECIO_NORMAL_REF: 10.0, PRECIO_ESPECIAL: 8.5 },
              { CODIGO: 'SKU-002', DESCRIPCION: 'Producto ejemplo 2', PRECIO_NORMAL_REF: 25.0, PRECIO_ESPECIAL: 21.0 },
            ];

      const ws = XLSX.utils.json_to_sheet(rows);
      ws['!cols'] = [{ wch: 16 }, { wch: 38 }, { wch: 18 }, { wch: 18 }];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Plantilla_Precios');
      const listName = (priceLists.find((pl) => pl.id === selectedListId)?.name || 'Lista_Especial')
        .replace(/[^a-zA-Z0-9]+/g, '_');
      XLSX.writeFile(wb, `Plantilla_Precio_Especial_${listName}.xlsx`);
      toast({
        title: 'Plantilla Excel descargada ✓',
        description: 'Completa la columna PRECIO_ESPECIAL (solo en los productos con tarifa especial) y vuelve a subir el archivo.',
      });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo generar la plantilla.' });
    } finally {
      setDownloadingTemplate(false);
    }
  };

  const handleDeletePriceItem = async (itemId: string) => {
    try {
      const { error } = await supabase.from('price_list_items').delete().eq('id', itemId);
      if (error) throw error;
      setPriceListItems((prev) => prev.filter((x) => x.id !== itemId));
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err?.message || 'No se pudo quitar el ítem.' });
    }
  };

  const handleDownloadMonthlyReport = async () => {
    if (!selectedListId || !reportMonth) {
      toast({ variant: 'destructive', title: 'Datos Faltantes', description: 'Selecciona una lista y el mes para el reporte.' });
      return;
    }

    setIsGeneratingReport(true);
    try {
      const year = parseInt(reportMonth.split('-')[0]);
      const month = parseInt(reportMonth.split('-')[1]);
      
      const startDate = new Date(year, month - 1, 1).toISOString();
      const endDate = new Date(year, month, 1).toISOString();

      const { data: salesItems, error } = await supabase
        .from('sales_items')
        .select(`
          sku,
          quantity,
          price,
          subtotal,
          price_list_id,
          sales!inner (
            correlative,
            created_at,
            customer_name
          )
        `)
        .eq('price_list_id', selectedListId)
        .gte('sales.created_at', startDate)
        .lt('sales.created_at', endDate);

      if (error) throw error;

      if (!salesItems || salesItems.length === 0) {
        toast({ title: 'Sin Ventas', description: 'No se registraron ventas para esta lista en el mes seleccionado.' });
        return;
      }

      const reportRows = salesItems.map((item: any) => ({
        'FECHA': new Date(item.sales.created_at).toLocaleDateString('es-SV'),
        'FACTURA': item.sales.correlative,
        'CLIENTE': item.sales.customer_name,
        'CODIGO': item.sku,
        'CANTIDAD': parseFloat(item.quantity) || 0,
        'PRECIO ESPECIAL': parseFloat(item.price) || 0,
        'SUBTOTAL': parseFloat(item.subtotal) || 0
      }));

      const ws = XLSX.utils.json_to_sheet(reportRows);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Reporte Especial');
      
      const listName = priceLists.find(pl => pl.id === selectedListId)?.name || 'Lista';
      XLSX.writeFile(wb, `Reporte_Precios_Especiales_${listName}_${reportMonth}.xlsx`);
      
      toast({ title: 'Reporte Generado', description: 'El reporte se ha descargado correctamente.' });
    } catch (err: any) {
      console.error(err);
      toast({ variant: 'destructive', title: 'Error', description: err.message || 'No se pudo generar el reporte.' });
    } finally {
      setIsGeneratingReport(false);
    }
  };

  const filteredItems = useMemo(() => {
    if (!priceListItems) return [];
    return priceListItems.filter(item =>
      item.sku.toLowerCase().includes(itemsSearchTerm.toLowerCase()) ||
      (item.description && item.description.toLowerCase().includes(itemsSearchTerm.toLowerCase()))
    );
  }, [itemsSearchTerm, priceListItems]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      
      {/* Gestión lateral de Listas */}
      <div className="lg:col-span-4 space-y-4">
        <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
          <CardHeader className="border-b border-border p-5 bg-muted/30">
            <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
              <Settings size={16} className="text-indigo-500" />
              Listas de Precios Especiales
            </CardTitle>
            <CardDescription className="text-xs">Vinculadas automáticamente a Directorio, Facturación y Cotizaciones</CardDescription>
          </CardHeader>
          <CardContent className="p-5 space-y-4">
            <form onSubmit={handleCreatePriceList} className="flex gap-2">
              <Input 
                placeholder="Nombre, ej. Distribuidor"
                value={newListName}
                onChange={e => setNewListName(e.target.value)}
                className="h-10 bg-background border border-border rounded-xl text-xs font-bold"
              />
              <Button type="submit" size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl">
                Crear
              </Button>
            </form>

            <div className="space-y-1.5">
              <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">Seleccionar Lista Activa</Label>
              <Select value={selectedListId} onValueChange={setSelectedListId}>
                <SelectTrigger className="h-10 bg-background border border-border rounded-xl text-xs font-bold text-foreground">
                  <SelectValue placeholder="Seleccione una lista de precios..." />
                </SelectTrigger>
                <SelectContent className="rounded-xl">
                  {priceLists.map(pl => (
                    <SelectItem key={pl.id} value={pl.id} className="text-xs">{pl.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {selectedListId && (
              <>
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-700 dark:text-emerald-300 font-semibold">
                  ✓ Vinculada a <strong>{linkedCustomersCount}</strong> cliente(s) · <strong>{priceListItems.length}</strong> producto(s) con tarifa especial.
                </div>
                <Button 
                  variant="destructive" 
                  onClick={handleDeletePriceList} 
                  className="w-full text-xs font-bold py-2 rounded-xl"
                >
                  <Trash2 size={13} className="mr-2" />
                  Eliminar Lista Completa
                </Button>
              </>
            )}
          </CardContent>
        </Card>

        {/* Generación de reporte mensual */}
        {selectedListId && (
          <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
            <CardHeader className="border-b border-border p-5 bg-muted/30">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-foreground">
                <Download size={16} className="text-emerald-500" />
                Reporte de Ventas
              </CardTitle>
              <CardDescription className="text-xs">Exporta productos facturados con esta lista</CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-4">
              <div className="space-y-1.5">
                <Label className="text-[10px] font-black uppercase text-muted-foreground">Seleccionar Mes</Label>
                <div className="relative">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={14} />
                  <Input 
                    type="month" 
                    value={reportMonth} 
                    onChange={e => setReportMonth(e.target.value)} 
                    className="h-10 pl-9 bg-background border border-border rounded-xl text-xs"
                  />
                </div>
              </div>
              <Button 
                disabled={isGeneratingReport || !reportMonth} 
                onClick={handleDownloadMonthlyReport} 
                className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs h-10"
              >
                {isGeneratingReport ? <Loader2 size={14} className="animate-spin mr-2" /> : <FileSpreadsheet size={14} className="mr-2" />}
                Descargar Reporte Excel
              </Button>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Listado y carga Excel */}
      <div className="lg:col-span-8 space-y-4">
        {selectedListId ? (
          <>
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                <Input 
                  placeholder="Buscar en esta lista por SKU o descripción..." 
                  value={itemsSearchTerm}
                  onChange={e => setItemsSearchTerm(e.target.value)}
                  className="pl-11 h-10 bg-background border border-border rounded-xl text-xs"
                />
              </div>
              
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  type="button"
                  variant="outline"
                  disabled={downloadingTemplate}
                  onClick={handleDownloadTemplate}
                  className="rounded-xl text-xs font-bold h-10 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                >
                  {downloadingTemplate ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Download size={14} className="mr-1.5" />}
                  Plantilla Excel
                </Button>
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  onChange={handleExcelUpload} 
                  accept=".xlsx, .xls, .csv" 
                  className="hidden" 
                />
                <Button 
                  disabled={isUploading} 
                  onClick={() => fileInputRef.current?.click()} 
                  className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs h-10"
                >
                  {isUploading ? <Loader2 size={14} className="animate-spin mr-1.5" /> : <Upload size={14} className="mr-1.5" />}
                  Subir Excel
                </Button>
              </div>
            </div>

            <Card className="bg-card border-border shadow-sm rounded-2xl overflow-hidden">
              <ScrollArea className="h-[500px]">
                <Table>
                  <TableHeader className="bg-muted/40 border-b border-border">
                    <TableRow>
                      <TableHead className="text-[10px] font-black uppercase text-foreground px-5">SKU / CÓDIGO</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-foreground">Descripción / Nombre</TableHead>
                      <TableHead className="text-[10px] font-black uppercase text-right text-foreground">Precio Especial</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loadingListItems ? (
                      <TableRow><TableCell colSpan={4} className="text-center py-20"><Loader2 className="animate-spin mx-auto" /></TableCell></TableRow>
                    ) : filteredItems.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={4} className="text-center py-16 text-muted-foreground text-xs">
                          No hay productos en esta lista todavía. Haz clic en <strong>Plantilla Excel</strong>, llena la columna <code>PRECIO_ESPECIAL</code> y súbela aquí.
                        </TableCell>
                      </TableRow>
                    ) : (
                      filteredItems.map((item) => (
                        <TableRow key={item.id} className="hover:bg-muted/30 border-b border-border/50">
                          <TableCell className="font-mono text-xs font-bold px-5 py-3">{item.sku}</TableCell>
                          <TableCell className="text-xs text-muted-foreground">{item.description || 'S/D'}</TableCell>
                          <TableCell className="text-right font-mono font-black text-indigo-600 dark:text-indigo-400 text-xs">${Number(item.price).toFixed(2)}</TableCell>
                          <TableCell className="text-center">
                            <button
                              type="button"
                              onClick={() => handleDeletePriceItem(item.id)}
                              className="text-muted-foreground hover:text-rose-600 p-1"
                              title="Quitar producto de la lista"
                            >
                              <Trash2 size={13} />
                            </button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </ScrollArea>
            </Card>
          </>
        ) : (
          <Card className="bg-card border-border rounded-2xl p-12 text-center text-muted-foreground">
            <ClipboardList size={48} className="mx-auto mb-4 opacity-40" />
            <h3 className="font-bold text-foreground">Ninguna lista seleccionada</h3>
            <p className="text-xs mt-1">Crea o selecciona una lista de precios en el panel lateral para descargar la plantilla y subir sus tarifas especiales.</p>
          </Card>
        )}
      </div>

    </div>
  );
}
