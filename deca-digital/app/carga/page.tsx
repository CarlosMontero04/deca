"use client";

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '../utils/supabase/client';
import { LogOut, FileText, PlusCircle, Download, Eye, FileEdit, MessageCircle, Mail, Home, UserCircle, Package } from 'lucide-react';
import BulkDownloadModal, { type BulkItem } from '../components/BulkDownloadModal';
import { notifyCarrierOrden } from '../utils/notifyCarrierOrden';
import { useOrgLogo } from '../hooks/useOrgLogo';
import { nombreArchivoOrden } from '../utils/nombreArchivoOrden';

export default function PanelOrdenesCarga() {
  const { logoUrl: orgLogoUrl, orgName } = useOrgLogo();
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [ordenes, setOrdenes] = useState<any[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  // Rol real dentro de la organización: la descarga en paquete es solo para administradores,
  // igual que en el panel de DeCAs.
  const [isOrgAdmin, setIsOrgAdmin] = useState(false);
  const [showBulkDownload, setShowBulkDownload] = useState(false);

  const handleQuickNotify = async (orden: any, method: 'telefono' | 'email') => {
    setNotifyingId(orden.id);
    const mensaje = method === 'email'
      ? `Aquí tienes la Orden de Carga ${orden.id} adjunta en PDF.`
      : `Aquí tienes la Orden de Carga ${orden.id}.`;
    const r = await notifyCarrierOrden(supabase, method, orden.carrier_phone, orden.carrier_email, orden.id, orden.pdf_storage_path, mensaje);
    setNotifyingId(null);
    if (!r.success) alert(r.error);
  };

  const handlePreview = async (orden: any) => {
    try {
      setPreviewingId(orden.id);
      const { data, error } = await supabase.storage.from('ordenes-carga-pdf').download(orden.pdf_storage_path);
      if (error || !data) throw error;
      const url = URL.createObjectURL(data);
      const win = window.open(url, '_blank');
      if (!win) {
        alert('El navegador ha bloqueado la ventana emergente. Permite las ventanas emergentes para este sitio e inténtalo de nuevo.');
      }
    } catch (err) {
      console.error(err);
      alert('No se pudo abrir la vista previa.');
    } finally {
      setPreviewingId(null);
    }
  };

  useEffect(() => {
    const init = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) { router.push('/login'); return; }
      setUser(session.user);

      // Guardia de módulo: solo usuarios con organización pueden acceder.
      // aaaa@gmail.com (o cualquier usuario sin org) queda fuera.
      const { data: membership } = await supabase
        .from('organization_members')
        .select('org_id, role')
        .single();
      if (!membership?.org_id) { router.push('/'); return; }
      setIsOrgAdmin(membership.role === 'admin');

      const { data } = await supabase
        .from('ordenes_carga')
        .select('*')
        .order('created_at', { ascending: false });
      setOrdenes(data || []);
      setLoading(false);
    };
    init();
  }, []);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push('/login');
  };

  const handleDownload = async (orden: any) => {
    try {
      setDownloadingId(orden.id);
      const { data, error } = await supabase.storage.from('ordenes-carga-pdf').download(orden.pdf_storage_path);
      if (error || !data) throw error;
      const url = URL.createObjectURL(data);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombreArchivoOrden(orden.id, orden.carrier_name);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      console.error(err);
      alert('No se pudo descargar el PDF.');
    } finally {
      setDownloadingId(null);
    }
  };

  type Orden = (typeof ordenes)[number];

  // --- Piezas compartidas por la tabla (pantallas anchas) y las tarjetas (pantallas estrechas) ---
  // Igual que en el panel de DeCAs: ambas vistas muestran lo mismo y los botones están en un solo sitio.
  const fechaOrden = (orden: Orden) =>
    orden.fecha ? new Date(orden.fecha).toLocaleDateString('es-ES') : '—';

  const renderActions = (orden: Orden) => (
    <>
      <button
        onClick={() => handleQuickNotify(orden, 'telefono')}
        disabled={!orden.carrier_phone || notifyingId === orden.id}
        title="Reenviar por WhatsApp"
        className="h-8 w-8 flex items-center justify-center shrink-0 bg-green-600 hover:bg-green-700 text-white rounded-lg shadow-sm transition-colors disabled:opacity-50"
      >
        <MessageCircle className="w-4 h-4" />
        <span className="sr-only">Reenviar por WhatsApp</span>
      </button>

      <button
        onClick={() => handleQuickNotify(orden, 'email')}
        disabled={!orden.carrier_email || notifyingId === orden.id}
        title="Reenviar por Email"
        className="h-8 w-8 flex items-center justify-center shrink-0 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg shadow-sm transition-colors disabled:opacity-50"
      >
        <Mail className="w-4 h-4" />
        <span className="sr-only">Reenviar por Email</span>
      </button>

      <button
        onClick={() => router.push(`/carga/modificar/${orden.id}`)}
        title="Editar"
        className="h-8 w-8 flex items-center justify-center shrink-0 bg-amber-500 hover:bg-amber-600 text-white rounded-lg shadow-sm transition-colors"
      >
        <FileEdit className="w-4 h-4" />
        <span className="sr-only">Editar</span>
      </button>

      <button
        onClick={() => handlePreview(orden)}
        disabled={previewingId === orden.id}
        title="Previsualizar"
        className="h-8 w-8 flex items-center justify-center shrink-0 bg-slate-600 hover:bg-slate-700 text-white rounded-lg shadow-sm transition-colors disabled:opacity-50"
      >
        <Eye className="w-4 h-4" />
        <span className="sr-only">{previewingId === orden.id ? 'Abriendo...' : 'Ver'}</span>
      </button>

      <button
        onClick={() => handleDownload(orden)}
        disabled={downloadingId === orden.id}
        title="Descargar"
        className="h-8 w-8 flex items-center justify-center shrink-0 bg-blue-600 hover:bg-blue-700 text-white rounded-lg shadow-sm transition-colors disabled:opacity-50"
      >
        <Download className="w-4 h-4" />
        <span className="sr-only">{downloadingId === orden.id ? 'Cargando...' : 'Descargar'}</span>
      </button>
    </>
  );

  if (loading) {
    return (
      <div className="h-screen w-full flex items-center justify-center bg-slate-50">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-[#2A1670]"></div>
      </div>
    );
  }

  if (!user) return null;

  const q = searchQuery.trim().toLowerCase();
  const ordenesFiltradas = ordenes.filter(o => {
    if (q) {
      const matches = o.id?.toLowerCase().includes(q)
        || o.carrier_name?.toLowerCase().includes(q)
        || o.origen?.toLowerCase().includes(q)
        || o.destino?.toLowerCase().includes(q);
      if (!matches) return false;
    }
    const fecha = o.fecha ? String(o.fecha).slice(0, 10) : '';
    if (dateFrom && fecha < dateFrom) return false;
    if (dateTo && fecha > dateTo) return false;
    return true;
  });

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 flex flex-col">
      <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between shrink-0">
        <button onClick={() => router.push('/')} className="flex items-center gap-2" title="Ir al menú principal">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={orgLogoUrl} alt={orgName} className="w-9 h-9 object-contain" />
          <h1 className="text-lg font-bold text-slate-800">Órdenes de Carga</h1>
        </button>
        <div className="flex items-center gap-4">
          <button onClick={() => router.push('/')} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" title="Menú principal">
            <Home className="w-5 h-5" />
          </button>
          <div className="h-8 w-px bg-slate-200"></div>
          <span className="text-sm text-slate-500 hidden sm:inline">{user.email}</span>
          <button onClick={() => router.push('/cuenta')} className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" title="Mi Cuenta">
            <UserCircle className="w-5 h-5" />
          </button>
          <button onClick={handleLogout} className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors" title="Cerrar sesión">
            <LogOut className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="flex-1 p-4 sm:p-6 xl:px-8 max-w-[1800px] mx-auto w-full flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h2 className="text-2xl font-bold text-slate-800">Órdenes de Carga</h2>
            <p className="text-sm text-slate-500">Encargos a transportistas subcontratados</p>
          </div>
          <div className="flex gap-2 flex-wrap">
            {isOrgAdmin && (
              <button
                onClick={() => setShowBulkDownload(true)}
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2.5 rounded-lg text-sm font-bold shadow-sm transition-colors flex items-center gap-2"
              >
                <Package className="w-5 h-5" />
                Descargar órdenes
              </button>
            )}
            <button
              onClick={() => router.push('/carga/nueva')}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-lg text-sm font-bold shadow-sm transition-colors flex items-center gap-2"
            >
              <PlusCircle className="w-5 h-5" />
              Nueva Orden de Carga
            </button>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col sm:flex-row flex-wrap gap-3">
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Buscar por Nº orden, transportista, origen o destino..."
            className="flex-1 min-w-[200px] px-3 py-2 border rounded-lg text-sm text-slate-900"
          />
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="min-w-0 flex-1 sm:flex-none px-3 py-2 border rounded-lg text-sm text-slate-900" />
            <span className="text-slate-400 text-sm">a</span>
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="min-w-0 flex-1 sm:flex-none px-3 py-2 border rounded-lg text-sm text-slate-900" />
          </div>
          {(searchQuery || dateFrom || dateTo) && (
            <button
              onClick={() => { setSearchQuery(''); setDateFrom(''); setDateTo(''); }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-700 px-2"
            >
              Limpiar filtros
            </button>
          )}
        </div>

        {ordenesFiltradas.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 border border-slate-200 shadow-sm text-center">
            <FileText className="w-16 h-16 text-slate-200 mx-auto mb-4" />
            <h3 className="text-xl font-bold text-slate-700 mb-2">{ordenes.length === 0 ? 'No hay órdenes de carga registradas' : 'Sin resultados para esos filtros'}</h3>
            <p className="text-slate-500 max-w-md mx-auto text-sm">
              {ordenes.length === 0
                ? 'Haz clic en "Nueva Orden de Carga" para crear la primera.'
                : 'Prueba a cambiar la búsqueda o el rango de fechas.'}
            </p>
          </div>
        ) : (
          <>
            {/* PANTALLAS ANCHAS (xl, desde 1280 px): tabla de anchos fijos. El texto largo se
                ajusta en varias líneas en lugar de ensanchar la tabla, así nunca hay scroll horizontal. */}
            <div className="hidden xl:block bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[14rem]" />
                  <col className="w-[8rem]" />
                  <col />
                  <col className="w-[15rem]" />
                </colgroup>
                <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500 font-bold">
                  <tr>
                    <th className="px-3 py-4">Nº Orden</th>
                    <th className="px-3 py-4">Fecha</th>
                    <th className="px-3 py-4">Transportista</th>
                    <th className="px-3 py-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {ordenesFiltradas.map((orden) => (
                    <tr key={orden.id} className="hover:bg-slate-50 align-top">
                      <td className="px-3 py-4">
                        <div className="font-mono font-bold text-blue-900 break-all">{orden.id}</div>
                      </td>
                      <td className="px-3 py-4 whitespace-nowrap">{fechaOrden(orden)}</td>
                      <td className="px-3 py-4 break-words">
                        <div className="line-clamp-3" title={orden.carrier_name || undefined}>{orden.carrier_name}</div>
                      </td>
                      <td className="px-3 py-4">
                        <div className="flex justify-end gap-1.5">{renderActions(orden)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* PANTALLAS ESTRECHAS (móvil, tablet y portátiles pequeños): una tarjeta por orden,
                con los mismos datos y botones, que se adapta al ancho disponible. */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 gap-4">
              {ordenesFiltradas.map((orden) => (
                <div key={orden.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 flex flex-col gap-3 min-w-0">
                  <div className="font-mono font-bold text-blue-900 break-all">{orden.id}</div>

                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wide mb-0.5">Fecha</div>
                      <div>{fechaOrden(orden)}</div>
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] uppercase font-bold text-slate-400 tracking-wide mb-0.5">Transportista</div>
                      <div className="break-words">{orden.carrier_name}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap justify-end gap-1.5 pt-3 border-t border-slate-100">
                    {renderActions(orden)}
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>

      {isOrgAdmin && showBulkDownload && (
        <BulkDownloadModal
          items={ordenes.map((o): BulkItem => ({
            id: o.id,
            fileName: nombreArchivoOrden(o.id, o.carrier_name),
            path: o.pdf_storage_path,
            title: o.carrier_name || 'Sin asignar',
            detail: o.origen || o.destino ? `${o.origen ?? ''} → ${o.destino ?? ''}` : undefined,
            date: o.fecha,
            searchText: [o.id, o.carrier_name, o.origen, o.destino].filter(Boolean).join(' ').toLowerCase(),
          }))}
          supabase={supabase}
          bucket="ordenes-carga-pdf"
          publicBucket={false}
          labels={{
            titulo: 'Descargar órdenes de carga en paquete',
            singular: 'orden',
            plural: 'órdenes',
            femenino: true,
            buscar: 'Buscar por Nº orden, transportista, origen o destino...',
            zipPrefijo: 'Ordenes_de_carga',
          }}
          onClose={() => setShowBulkDownload(false)}
          initialSearch={searchQuery}
          initialDateFrom={dateFrom}
          initialDateTo={dateTo}
        />
      )}
    </div>
  );
}
