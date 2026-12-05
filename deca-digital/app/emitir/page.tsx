"use client";

import { useState, useEffect, useRef, useLayoutEffect } from 'react';
import { useRouter } from 'next/navigation';
import { FileText, ArrowLeft, Save, Truck, Eye, CheckCircle } from 'lucide-react';
import { createClient } from '../utils/supabase/client';
import { generateDecaPdf } from '../utils/pdfGenerator';
import { notifyDriver, NotificationMethod, buildEmailFallback } from '../utils/notifyDriver';
import { savePdfAs } from '../utils/savePdfAs';
import { generateDecaId } from '../utils/generateDecaId';
import { DecaDocument } from '../types';
import SearchableSelect from '../components/SearchableSelect';
import { getOrgId } from '../utils/getOrgId';
import { loadOrgBranding } from '../utils/loadOrgBranding';
import { useOrgLogo } from '../hooks/useOrgLogo';

// Dominio canónico único de la app — usado en el QR y en la URL de verificación
// para que ambos coincidan siempre (antes había dos dominios distintos mezclados).
const APP_URL = 'https://deca-ochre.vercel.app';

export default function EmitirDeca() {
  const router = useRouter();
  const { orgName } = useOrgLogo();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Previsualización antes de confirmar el envío.
  // previewPending guarda el blob, la URL y el objeto DeCA generados pero
  // todavía NO guardados — solo se persisten si el usuario confirma.
  const [previewPending, setPreviewPending] = useState<{
    blob: Blob;
    blobUrl: string;
    deca: DecaDocument;
    verificationUrl: string;
    sizeBytes: number;
    pdfStoragePath: string;
  } | null>(null);

  // Bloque A: Cargador Contractual
  const [shipperName, setShipperName] = useState('');
  const [shipperCif, setShipperCif] = useState('');
  const [shipperAddress, setShipperAddress] = useState('');
  const [shipperPhone, setShipperPhone] = useState('');
  const [shipperEmail, setShipperEmail] = useState('');

  // Bloque B: Transportista Efectivo
  const [carrierName, setCarrierName] = useState('');
  const [carrierCif, setCarrierCif] = useState('');
  const [carrierAddress, setCarrierAddress] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverDni, setDriverDni] = useState('');
  const [driverEmail, setDriverEmail] = useState('');
  const [carrierPhone, setCarrierPhone] = useState('');
  const [notifyMethod, setNotifyMethod] = useState<NotificationMethod>('telefono');

  // Bloque C: Origen y Destino
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');

  // Bloque E: Fecha de Realización del Transporte
  const [transportDate, setTransportDate] = useState('');
  const [deliveryDate, setDeliveryDate] = useState(''); // Opcional: fecha de descarga

  // Bloque D: Mercancía
  const [goodsDesc, setGoodsDesc] = useState('');
  const [packageCount, setPackageCount] = useState('');
  const [grossWeight, setGrossWeight] = useState('');

  // Bloque F: Matrículas
  const [tractorPlate, setTractorPlate] = useState('');
  const [trailerPlate, setTrailerPlate] = useState('');
  const [trailerPlate2, setTrailerPlate2] = useState('');

  // Bloque G: Observaciones
  const [observations, setObservations] = useState('');

  // Solo para tu gestión interna — no forma parte del documento legal
  const [internalTitle, setInternalTitle] = useState('');

  // Paradas intermedias (opcional, una por línea)
  const [stopsText, setStopsText] = useState('');

  // Hace que una caja de texto crezca sola según el contenido, en vez de
  // quedarse con una altura fija y barra de scroll — igual que en Órdenes de Carga.
  const autoResize = (e: React.FormEvent<HTMLTextAreaElement>) => {
    const el = e.currentTarget;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };
  const resizeEl = (el: HTMLTextAreaElement | null) => {
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  };

  const internalTitleRef = useRef<HTMLTextAreaElement>(null);
  const shipperNameRef = useRef<HTMLTextAreaElement>(null);
  const shipperCifRef = useRef<HTMLTextAreaElement>(null);
  const shipperAddressRef = useRef<HTMLTextAreaElement>(null);
  const shipperPhoneRef = useRef<HTMLTextAreaElement>(null);
  const shipperEmailRef = useRef<HTMLTextAreaElement>(null);
  const carrierNameRef = useRef<HTMLTextAreaElement>(null);
  const carrierCifRef = useRef<HTMLTextAreaElement>(null);
  const carrierAddressRef = useRef<HTMLTextAreaElement>(null);
  const driverNameRef = useRef<HTMLTextAreaElement>(null);
  const driverDniRef = useRef<HTMLTextAreaElement>(null);
  const driverEmailRef = useRef<HTMLTextAreaElement>(null);
  const carrierPhoneRef = useRef<HTMLTextAreaElement>(null);
  const originRef = useRef<HTMLTextAreaElement>(null);
  const destinationRef = useRef<HTMLTextAreaElement>(null);
  const goodsDescRef = useRef<HTMLTextAreaElement>(null);
  const packageCountRef = useRef<HTMLTextAreaElement>(null);
  const grossWeightRef = useRef<HTMLTextAreaElement>(null);
  const tractorPlateRef = useRef<HTMLTextAreaElement>(null);
  const trailerPlateRef = useRef<HTMLTextAreaElement>(null);
  const trailerPlate2Ref = useRef<HTMLTextAreaElement>(null);
  const stopsTextRef = useRef<HTMLTextAreaElement>(null);
  const observationsRef = useRef<HTMLTextAreaElement>(null);

  // Se ejecuta ante CUALQUIER cambio de estos valores — al escribir o al
  // rellenarse solo desde un desplegable de flota — así todas las cajas se
  // ajustan siempre, no solo cuando escribes directamente.
  useLayoutEffect(() => {
    [internalTitleRef, shipperNameRef, shipperCifRef, shipperAddressRef, shipperPhoneRef, shipperEmailRef,
     carrierNameRef, carrierCifRef, carrierAddressRef, driverNameRef, driverDniRef, driverEmailRef, carrierPhoneRef,
     originRef, destinationRef, goodsDescRef, packageCountRef, grossWeightRef,
     tractorPlateRef, trailerPlateRef, trailerPlate2Ref, stopsTextRef, observationsRef].forEach(r => resizeEl(r.current));
  }, [internalTitle, shipperName, shipperCif, shipperAddress, shipperPhone, shipperEmail,
      carrierName, carrierCif, carrierAddress, driverName, driverDni, driverEmail, carrierPhone,
      origin, destination, goodsDesc, packageCount, grossWeight,
      tractorPlate, trailerPlate, trailerPlate2, stopsText, observations]);



  // Tras guardar con éxito, guardamos aquí lo necesario para notificar al conductor
  // mediante un clic explícito (ver por qué en notifyDriver.ts)
  const [createdInfo, setCreatedInfo] = useState<{
    id: string; verificationUrl: string; phone: string; email?: string; method: NotificationMethod; pdfStoragePath: string;
  } | null>(null);
  const [savingAs, setSavingAs] = useState(false);

  // Flota guardada (panel /flota), para autorellenar en vez de escribir todo a mano
  const [savedCarriers, setSavedCarriers] = useState<any[]>([]);
  const [savedDrivers, setSavedDrivers] = useState<any[]>([]);
  const [savedTractors, setSavedTractors] = useState<any[]>([]);
  const [savedTrailers, setSavedTrailers] = useState<any[]>([]);
  const [savedShippers, setSavedShippers] = useState<any[]>([]);
  const [savedLocations, setSavedLocations] = useState<any[]>([]);
  const [savedGoods, setSavedGoods] = useState<any[]>([]);
  const [selectedShipperId, setSelectedShipperId] = useState('');
  // Datos de tu propia empresa (company_profile) — el Cargador Contractual
  // por defecto. Se guardan aparte para poder volver a ellos si el usuario
  // selecciona un cargador alternativo y luego se arrepiente.
  const [defaultShipper, setDefaultShipper] = useState<{ company_name: string; cif: string; address: string; phone: string; email: string } | null>(null);
  const [selectedCarrierId, setSelectedCarrierId] = useState('');
  const [fleetSaveMessage, setFleetSaveMessage] = useState('');
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [notifySending, setNotifySending] = useState(false);
  const [notifyResult, setNotifyResult] = useState<{ success: boolean; error?: string } | null>(null);
  // Solo los administradores de la organización pueden añadir datos nuevos a
  // la flota — el resto de miembros solo puede elegir entre los ya guardados
  // con los desplegables, así que los botones de "Guardar X en mi flota" se
  // ocultan para ellos.
  const [isOrgAdmin, setIsOrgAdmin] = useState(false);

  const supabase = createClient();

  useEffect(() => {
    const loadFleet = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      const uid = session.user.id;

      const { data: membership } = await supabase
        .from('organization_members')
        .select('role')
        .single();
      setIsOrgAdmin(membership?.role === 'admin');

      const [c, d, t, tr, company, s, loc, gds] = await Promise.all([
        supabase.from('carriers').select('*').order('company_name'),
        supabase.from('drivers').select('*').order('name'),
        supabase.from('tractors').select('*').order('tractor_plate'),
        supabase.from('trailers').select('*').order('trailer_plate'),
        supabase.from('company_profile').select('*').eq('user_id', uid).maybeSingle(),
        supabase.from('alternative_shippers').select('*').order('company_name'),
        supabase.from('locations').select('*').order('title'),
        supabase.from('goods').select('*').order('description'),
      ]);
      setSavedCarriers(c.data || []);
      setSavedDrivers(d.data || []);
      setSavedTractors(t.data || []);
      setSavedTrailers(tr.data || []);
      setSavedShippers(s.data || []);
      setSavedLocations(loc.data || []);
      setSavedGoods(gds.data || []);
      // Tu empresa es el Cargador Contractual por defecto (art. 4 Orden
      // FOM/2861/2012): se precarga sola, pero sigue siendo editable, y se
      // puede sustituir por otro cargador guardado en Flota si hace falta.
      // Nombre/CIF/dirección/teléfono/email son datos de identidad de la
      // empresa: si tu propia ficha no tiene alguno rellenado, se completa
      // (campo a campo) con el de cualquier otro miembro de tu organización
      // que sí lo tenga (igual que ya pasa con el logo).
      let companyName = company.data?.company_name || '';
      let cif = company.data?.cif || '';
      let address = company.data?.address || '';
      let phone = company.data?.phone || '';
      let email = company.data?.email || '';

      if (!companyName || !phone || !email) {
        try {
          const orgId = await getOrgId(supabase);
          const { data: otraFicha } = await supabase
            .from('company_profile')
            .select('company_name, cif, address, phone, email')
            .eq('org_id', orgId)
            .order('company_name', { ascending: true, nullsFirst: false })
            .limit(1)
            .maybeSingle();
          if (!companyName && otraFicha?.company_name) {
            companyName = otraFicha.company_name;
            cif = otraFicha.cif || '';
            address = otraFicha.address || '';
          }
          if (!phone && otraFicha?.phone) phone = otraFicha.phone;
          if (!email && otraFicha?.email) email = otraFicha.email;
        } catch {
          // Si no se puede determinar la organización, seguimos sin datos
          // de empresa precargados — el usuario puede rellenarlos a mano.
        }
      }

      if (companyName || phone || email) {
        const datosEmpresa = { company_name: companyName, cif, address, phone, email };
        setDefaultShipper(datosEmpresa);
        setShipperName(datosEmpresa.company_name);
        setShipperCif(datosEmpresa.cif);
        setShipperAddress(datosEmpresa.address);
        setShipperPhone(datosEmpresa.phone);
        setShipperEmail(datosEmpresa.email);
      }
    };
    loadFleet();
  }, []);

  // Al elegir un cargador contractual alternativo se sustituyen los campos
  // del Bloque A por sus datos; al volver a "-- Seleccionar --" se restauran
  // los datos de tu propia empresa (el cargador contractual por defecto).
  const handleSelectShipper = (shipperId: string) => {
    setSelectedShipperId(shipperId);
    if (!shipperId) {
      if (defaultShipper) {
        setShipperName(defaultShipper.company_name);
        setShipperCif(defaultShipper.cif);
        setShipperAddress(defaultShipper.address);
        setShipperPhone(defaultShipper.phone);
        setShipperEmail(defaultShipper.email);
      }
      return;
    }
    const s = savedShippers.find(s => s.id === shipperId);
    if (s) {
      setShipperName(s.company_name);
      setShipperCif(s.cif);
      setShipperAddress(s.address || '');
      setShipperPhone(s.phone || '');
      setShipperEmail(s.email || '');
    }
  };

  const handleSelectCarrier = (carrierId: string) => {
    setSelectedCarrierId(carrierId);
    const c = savedCarriers.find(c => c.id === carrierId);
    if (c) {
      setCarrierName(c.company_name);
      setCarrierCif(c.cif);
      setCarrierAddress(c.address || '');
      setCarrierPhone(c.phone || '');
    }
  };

  const handleSelectDriver = (driverId: string) => {
    const d = savedDrivers.find(d => d.id === driverId);
    if (d) {
      setDriverName(d.name);
      setDriverDni(d.dni || '');
      setDriverEmail(d.email || '');
      if (d.phone) setCarrierPhone(d.phone);
    }
  };

  const handleSelectTractor = (tractorId: string) => {
    const t = savedTractors.find(t => t.id === tractorId);
    if (t) {
      setTractorPlate(t.tractor_plate);
    }
  };

  const handleSelectTrailer = (trailerId: string) => {
    const t = savedTrailers.find(t => t.id === trailerId);
    if (t) {
      setTrailerPlate(t.trailer_plate);
    }
  };

  const handleSelectTrailer2 = (trailerId: string) => {
    const t = savedTrailers.find(t => t.id === trailerId);
    if (t) {
      setTrailerPlate2(t.trailer_plate);
    }
  };

  const handleSelectOrigenLocation = (locId: string) => {
    const l = savedLocations.find(l => l.id === locId);
    if (l) setOrigin(l.address);
  };

  const handleSelectDestinoLocation = (locId: string) => {
    const l = savedLocations.find(l => l.id === locId);
    if (l) setDestination(l.address);
  };

  // Las Paradas Intermedias se guardan una por línea (se parten por '\n' al
  // emitir), así que cada ubicación añadida tiene que quedar en una sola
  // línea — si su dirección guardada tiene saltos de línea propios, se
  // aplanan aquí para que no se cuele como dos paradas sueltas.
  const handleAddStopLocation = (locId: string) => {
    const l = savedLocations.find(l => l.id === locId);
    if (!l) return;
    const direccionUnaLinea = (l.address || '').replace(/\s*\n+\s*/g, ' ').trim();
    if (!direccionUnaLinea) return;
    setStopsText(prev => {
      const actual = prev.replace(/\n+$/, '');
      return actual ? `${actual}\n${direccionUnaLinea}` : direccionUnaLinea;
    });
  };

  const handleSelectGoods = (goodsId: string) => {
    const g = savedGoods.find(g => g.id === goodsId);
    if (g) setGoodsDesc(g.description);
  };

  const flashFleetMessage = (msg: string) => {
    setFleetSaveMessage(msg);
    setTimeout(() => setFleetSaveMessage(''), 3000);
  };

  const refreshFleet = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const uid = session.user.id;
    const [c, d, t, tr] = await Promise.all([
      supabase.from('carriers').select('*').order('company_name'),
      supabase.from('drivers').select('*').order('name'),
      supabase.from('tractors').select('*').order('tractor_plate'),
      supabase.from('trailers').select('*').order('trailer_plate'),
    ]);
    setSavedCarriers(c.data || []);
    setSavedDrivers(d.data || []);
    setSavedTractors(t.data || []);
    setSavedTrailers(tr.data || []);
  };

  const saveCarrierToFleet = async () => {
    if (!carrierName || !carrierCif) { flashFleetMessage('Rellena empresa y CIF primero'); return; }
    const yaExiste = savedCarriers.some(c => c.cif.toLowerCase() === carrierCif.toLowerCase());
    if (yaExiste) { flashFleetMessage('Ya estaba guardado'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const orgId = await getOrgId(supabase);
    await supabase.from('carriers').insert([{
      company_name: carrierName, cif: carrierCif, address: carrierAddress, phone: carrierPhone,
      user_id: session.user.id, org_id: orgId
    }]);
    await refreshFleet();
    flashFleetMessage('✓ Transportista guardado');
  };

  const saveDriverToFleet = async () => {
    if (!driverName) { flashFleetMessage('Rellena el nombre primero'); return; }
    // Mismo conductor = mismo DNI. Sin DNI, mismo nombre (sin mayúsculas ni tildes) y mismo transportista.
    const norm = (v?: string | null) => (v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLowerCase();
    const existente = savedDrivers.find(d => driverDni.trim()
      ? norm(d.dni) === norm(driverDni)
      : norm(d.name) === norm(driverName) && (d.carrier_id || '') === (selectedCarrierId || ''));
    if (existente) {
      // Ya está guardado: se completan o corrigen solo los campos que se han rellenado ahora.
      // Un campo vacío del formulario nunca borra lo que ya había. El teléfono no se toca.
      const cambios: Record<string, string> = {};
      const cambiados: string[] = [];
      if (driverName.trim() && driverName.trim() !== (existente.name ?? '')) { cambios.name = driverName.trim(); cambiados.push('nombre'); }
      if (driverDni.trim() && driverDni.trim() !== (existente.dni ?? '')) { cambios.dni = driverDni.trim(); cambiados.push('DNI'); }
      if (driverEmail.trim() && driverEmail.trim() !== (existente.email ?? '')) { cambios.email = driverEmail.trim(); cambiados.push('email'); }
      if (selectedCarrierId && selectedCarrierId !== (existente.carrier_id ?? '')) { cambios.carrier_id = selectedCarrierId; cambiados.push('transportista'); }
      if (cambiados.length === 0) { flashFleetMessage('Ya estaba guardado, sin cambios'); return; }
      const { error } = await supabase.from('drivers').update(cambios).eq('id', existente.id);
      if (error) { flashFleetMessage('✗ No se pudo actualizar el conductor'); return; }
      await refreshFleet();
      flashFleetMessage(`✓ Conductor actualizado (${cambiados.join(', ')})`);
      return;
    }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const orgId = await getOrgId(supabase);
    await supabase.from('drivers').insert([{
      name: driverName, dni: driverDni, email: driverEmail || null, phone: carrierPhone,
      carrier_id: selectedCarrierId || null, user_id: session.user.id, org_id: orgId
    }]);
    await refreshFleet();
    flashFleetMessage('✓ Conductor guardado');
  };

  const saveTractorToFleet = async () => {
    if (!tractorPlate) { flashFleetMessage('Rellena la matrícula primero'); return; }
    const yaExiste = savedTractors.some(t => t.tractor_plate.toLowerCase() === tractorPlate.toLowerCase());
    if (yaExiste) { flashFleetMessage('Ya estaba guardada'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const orgId = await getOrgId(supabase);
    await supabase.from('tractors').insert([{
      tractor_plate: tractorPlate,
      carrier_id: selectedCarrierId || null, user_id: session.user.id, org_id: orgId
    }]);
    await refreshFleet();
    flashFleetMessage('✓ Tractora guardada');
  };

  const saveTrailerPlateToFleet = async (plate: string) => {
    if (!plate) { flashFleetMessage('Rellena la matrícula del remolque primero'); return; }
    const yaExiste = savedTrailers.some(t => t.trailer_plate.toLowerCase() === plate.toLowerCase());
    if (yaExiste) { flashFleetMessage('Ya estaba guardado'); return; }
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;
    const orgId = await getOrgId(supabase);
    await supabase.from('trailers').insert([{
      trailer_plate: plate,
      carrier_id: selectedCarrierId || null, user_id: session.user.id, org_id: orgId
    }]);
    await refreshFleet();
    flashFleetMessage('✓ Remolque guardado');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (transportDate && transportDate < new Date().toISOString().slice(0, 10)) {
      const confirmar = confirm('La fecha de transporte ya ha pasado. La norma exige generar el DeCA antes de iniciar el servicio; emitirlo con fecha pasada puede ser sancionable. ¿Seguro que quieres continuar?');
      if (!confirmar) return;
    }

    setLoading(true);
    setError(null);

    try {
      const decaId = generateDecaId();
      const now = new Date().toISOString();

      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;
      if (!userId) throw new Error('No hay sesión activa.');

      const verificationUrl = `${APP_URL}/verificar/${decaId}`;

      const newDeca: DecaDocument = {
        id: decaId,
        version: 1,
        creationDate: now,
        status: 'EN_TRANSITO',
        carrier: {
          companyName: carrierName,
          cif: carrierCif,
          address: carrierAddress,
          driverName: driverName,
          driverDni: driverDni,
          driverEmail: driverEmail || undefined,
          tractorPlate: tractorPlate,
          trailerPlate: trailerPlate,
          trailerPlate2: trailerPlate2 || undefined,
          phone: carrierPhone,
        },
        contractualShipper: {
          companyName: shipperName,
          cif: shipperCif,
          address: shipperAddress,
          contactName: shipperName,
          phone: shipperPhone || undefined,
          email: shipperEmail || undefined,
        },
        shipments: [
          {
            id: '1',
            trackingNumber: `TRK-${Math.floor(100 + Math.random() * 900)}`,
            originAddress: origin,
            originCity: origin,
            originPostalCode: '28001',
            destinationAddress: destination,
            destinationCity: destination,
            destinationPostalCode: '08001',
            goodsDescription: goodsDesc,
            goodsCategory: 'General',
            packageCount: packageCount,
            grossWeightKg: parseFloat(grossWeight) || 0,
            shipperName: shipperName,
            consigneeName: destination,
          }
        ],
        route: {
          originMain: origin,
          destinationMain: destination,
          plannedStartDate: new Date(transportDate).toISOString(),
          plannedDeliveryDate: deliveryDate ? new Date(deliveryDate).toISOString() : undefined,
        },
        history: [],
        digitalSignature: `SHA256-DIGITAL-SIGNATURE-${decaId}-${Date.now()}`,
        fileSizeBytes: 0,
        legalRetentionExpiresDate: new Date(Date.now() + 31536000000).toISOString(),
        observations: observations,
        internalTitle: internalTitle || undefined,
        stops: stopsText.split('\n').map(s => s.trim()).filter(Boolean),
        qrUrl: verificationUrl
      };

      const { blob, sizeBytes } = await generateDecaPdf(newDeca, verificationUrl, await loadOrgBranding(supabase));
      newDeca.fileSizeBytes = sizeBytes;

      const MAX_PDF_BYTES = 5 * 1024 * 1024;
      if (sizeBytes > MAX_PDF_BYTES) {
        throw new Error(`El PDF generado pesa ${(sizeBytes / 1024 / 1024).toFixed(2)} MB, por encima del límite legal de 5 MB.`);
      }

      const pdfStoragePath = `${userId}/${decaId}.pdf`;
      // Mostramos el PDF al usuario antes de persistirlo —
      // así puede revisarlo y volver a editar si algo no está bien.
      const blobUrl = URL.createObjectURL(blob);
      setPreviewPending({ blob, blobUrl, deca: newDeca, verificationUrl, sizeBytes, pdfStoragePath });
      setLoading(false);

    } catch (err: any) {
      setError(err.message);
      setLoading(false);
    }
  };

  // Confirmación: el usuario ha revisado el PDF y da el OK.
  // Solo ahora se sube el archivo y se inserta en la base de datos.
  const handleConfirm = async () => {
    if (!previewPending) return;
    const { blob, blobUrl, deca, verificationUrl, pdfStoragePath } = previewPending;

    setLoading(true);
    setError(null);

    try {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;
      if (!userId) throw new Error('No hay sesión activa.');

      const orgId = await getOrgId(supabase);

      const { error: uploadError } = await supabase.storage
        .from('decas-pdf')
        .upload(pdfStoragePath, blob, { contentType: 'application/pdf', upsert: true, cacheControl: '0' });
      if (uploadError) throw uploadError;

      const { error: dbError } = await supabase.from('decas').insert([{
        id: deca.id,
        version: deca.version,
        status: deca.status,
        carrier: deca.carrier,
        contractual_shipper: deca.contractualShipper,
        route: deca.route,
        shipments: deca.shipments,
        digital_signature: deca.digitalSignature,
        file_size_bytes: deca.fileSizeBytes,
        qr_url: deca.qrUrl,
        pdf_storage_path: pdfStoragePath,
        observations: deca.observations || null,
        internal_title: deca.internalTitle || null,
        stops: deca.stops || [],
        legal_retention_expires_date: deca.legalRetentionExpiresDate,
        user_id: userId,
        org_id: orgId
      }]);
      if (dbError) throw dbError;

      // Liberamos el blob URL temporal antes de pasar a la pantalla siguiente
      URL.revokeObjectURL(blobUrl);
      setPreviewPending(null);

      setCreatedInfo({
        id: deca.id,
        verificationUrl,
        phone: deca.carrier.phone,
        email: deca.carrier.driverEmail,
        method: notifyMethod,
        pdfStoragePath
      });
      setLoading(false);

    } catch (err: any) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 p-6 sm:p-10">
      <div className="max-w-4xl mx-auto w-full">
        
        <button 
          onClick={() => router.push('/deca')}
          className="flex items-center gap-2 text-slate-500 hover:text-blue-600 font-semibold mb-6 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver al Tablero
        </button>
        
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 mb-6">
          <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
            <FileText className="w-6 h-6 text-blue-600" />
            Emisión de Documento de Control (Orden FOM/2861/2012)
          </h2>
          <p className="text-slate-500 mt-1">
            Rellene los campos obligatorios correspondientes a la carta de porte y transporte por carretera.
          </p>
        </div>

        {error && (
          <div className="mb-6 bg-rose-50 text-rose-600 p-4 rounded-xl text-sm border border-rose-200">
            {error}
          </div>
        )}

        {/* PASO 2 — PREVISUALIZACIÓN: el PDF se ha generado pero aún NO está guardado.
             El usuario lo revisa aquí y decide si confirmar o volver a editar. */}
        {previewPending && !createdInfo && (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-lg flex items-center gap-2">
                <Eye className="w-5 h-5 text-blue-600" />
                Revisión del DeCA
              </h3>
              <span className="text-xs text-slate-400 font-semibold">Nº {previewPending.deca.id}</span>
            </div>
            <p className="text-sm text-slate-500">
              Revisa el documento antes de emitirlo. <strong>Aún no se ha guardado nada</strong> — si ves algún error, vuelve a editar sin perder nada de lo que has rellenado.
            </p>

            <iframe
              src={previewPending.blobUrl}
              className="w-full rounded-xl border border-slate-200"
              style={{ height: '70vh' }}
              title="Previsualización del DeCA"
            />

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">{error}</div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(previewPending.blobUrl);
                  setPreviewPending(null);
                  setError(null);
                }}
                className="flex-1 border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold py-3 rounded-xl flex items-center justify-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" /> Volver a editar
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={loading}
                className="flex-1 bg-[#2A1670] hover:bg-[#1e1050] text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <CheckCircle className="w-4 h-4" />
                {loading ? 'Emitiendo...' : 'Confirmar y emitir DeCA'}
              </button>
            </div>
          </div>
        )}

        {createdInfo ? (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 space-y-6 text-center">
            <div className="text-emerald-600 text-lg font-bold">✅ DeCA {createdInfo.id} emitido correctamente</div>
            <p className="text-sm text-slate-500">
              El conductor debe disponer de este documento antes de iniciar el servicio. Pulsa el botón para {createdInfo.method === 'telefono' ? 'abrir WhatsApp' : 'enviarle el correo'} con el mensaje ya preparado.
            </p>
            <button
              type="button"
              disabled={notifySending}
              onClick={async () => {
                setNotifySending(true);
                setNotifyResult(null);
                const result = await notifyDriver(createdInfo.method, createdInfo.phone, createdInfo.email,
                  `Aquí tienes tu Documento de Control (DeCA) ${createdInfo.id}. Debes llevarlo contigo (PDF o QR) antes de iniciar el servicio.`,
                  createdInfo.verificationUrl, orgName);
                setNotifySending(false);
                setNotifyResult(result);
              }}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl shadow-md transition disabled:opacity-50"
            >
              {notifySending ? 'Enviando...' : `Notificar al conductor ${createdInfo.method === 'telefono' ? 'por WhatsApp' : 'por Email'}`}
            </button>
            <button
              type="button"
              disabled={savingAs}
              onClick={async () => {
                setSavingAs(true);
                const result = await savePdfAs(
                  async () => {
                    const { data, error } = await supabase.storage.from('decas-pdf').download(createdInfo.pdfStoragePath);
                    if (error || !data) throw new Error('No se pudo descargar el PDF.');
                    return data;
                  },
                  `${createdInfo.id}.pdf`
                );
                setSavingAs(false);
                if (!result.success && !result.cancelled) alert(result.error || 'No se pudo guardar el PDF.');
              }}
              className="w-full bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 font-bold py-3 rounded-xl transition disabled:opacity-50"
            >
              {savingAs ? 'Guardando...' : 'Guardar como...'}
            </button>
            {notifyResult?.success && (
              <p className="text-sm text-emerald-600 font-semibold">✓ {createdInfo.method === 'email' ? 'Correo enviado' : 'WhatsApp abierto'}</p>
            )}
            {notifyResult && !notifyResult.success && (
              <p className="text-sm text-rose-600 font-semibold">✗ {notifyResult.error}</p>
            )}
            {createdInfo.method === 'email' && (!notifyResult || !notifyResult.success) && (
              <div className="text-left">
                <p className="text-xs text-slate-400 mb-1">Si el envío falla, copia este mensaje y pégalo donde quieras:</p>
                <textarea
                  readOnly
                  value={buildEmailFallback(createdInfo.email, `Aquí tienes tu Documento de Control (DeCA) ${createdInfo.id}. Debes llevarlo contigo (PDF o QR) antes de iniciar el servicio.`, createdInfo.verificationUrl, orgName)}
                  rows={5}
                  className="w-full px-3 py-2 border rounded-lg text-xs text-slate-700 bg-slate-50 font-mono"
                />
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(buildEmailFallback(createdInfo.email, `Aquí tienes tu Documento de Control (DeCA) ${createdInfo.id}. Debes llevarlo contigo (PDF o QR) antes de iniciar el servicio.`, createdInfo.verificationUrl, orgName));
                    setCopiedMessage(true);
                    setTimeout(() => setCopiedMessage(false), 2000);
                  }}
                  className="mt-2 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg"
                >
                  {copiedMessage ? '✓ Copiado' : 'Copiar mensaje'}
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={() => router.push('/deca')}
              className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-3 rounded-xl transition"
            >
              Ir al Tablero
            </button>
          </div>
        ) : (
        <>
        {!previewPending && (
        <form onSubmit={handleSubmit} className="space-y-6">

          {/* Título interno: solo para tu gestión, no forma parte del documento legal */}
          <div className="bg-slate-100 rounded-2xl border border-slate-200 p-4">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Título Interno (opcional)</label>
              <textarea ref={internalTitleRef} value={internalTitle} onChange={e => { setInternalTitle(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. Envío Mercadona semana 36" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
          </div>

          {/* BLOQUE A: Cargador Contractual */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <div className="flex items-center justify-between border-b pb-2">
              <h3 className="font-bold text-slate-800">A. Cargador Contractual</h3>
              <a href="/flota" className="text-xs font-semibold text-blue-600 hover:text-blue-700">Editar datos de {orgName || 'tu empresa'} →</a>
            </div>

            {savedShippers.length > 0 && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Usar otro Cargador Contractual (opcional)</label>
                <SearchableSelect
                  value={selectedShipperId}
                  onChange={handleSelectShipper}
                  options={savedShippers.map(s => ({ value: s.id, label: s.company_name }))}
                  placeholder="-- Usar datos de tu empresa (por defecto) --"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre / Denominación Social</label>
                <textarea ref={shipperNameRef} required value={shipperName} onChange={e => { setShipperName(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. CITRICOS CUELLO SL" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">NIF / CIF</label>
                <textarea ref={shipperCifRef} required value={shipperCif} onChange={e => { setShipperCif(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. B-30411136" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Dirección y Población</label>
                <textarea ref={shipperAddressRef} required value={shipperAddress} onChange={e => { setShipperAddress(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. C/ ORILLA DE AZARBE 243, 30139 EL RAAL (MURCIA)" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Teléfono</label>
                <textarea ref={shipperPhoneRef} inputMode="tel" value={shipperPhone} onChange={e => { setShipperPhone(e.target.value); autoResize(e); }} rows={1} className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
                <textarea ref={shipperEmailRef} inputMode="email" value={shipperEmail} onChange={e => { setShipperEmail(e.target.value); autoResize(e); }} rows={1} className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
            </div>
          </div>

          {/* BLOQUE B: Transportista Efectivo */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-800 flex items-center gap-2 border-b pb-2">
              <Truck className="w-5 h-5 text-blue-600" /> B. Transportista Efectivo y Conductor
            </h3>

            {(savedCarriers.length > 0 || savedDrivers.length > 0) && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {savedCarriers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar desde transportista guardado</label>
                    <SearchableSelect
                      value={selectedCarrierId}
                      onChange={handleSelectCarrier}
                      options={savedCarriers.map(c => ({ value: c.id, label: c.company_name }))}
                      placeholder="-- Escribir a mano --"
                    />
                  </div>
                )}
                {savedDrivers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar desde conductor guardado</label>
                    <SearchableSelect
                      value=""
                      onChange={handleSelectDriver}
                      options={[
                        ...(selectedCarrierId && savedDrivers.some(d => d.carrier_id === selectedCarrierId)
                          ? savedDrivers.filter(d => d.carrier_id === selectedCarrierId).map(d => ({ value: d.id, label: `★ ${d.name}` }))
                          : []),
                        ...savedDrivers.map(d => ({ value: d.id, label: d.name }))
                      ].filter((opt, idx, arr) => arr.findIndex(o => o.value === opt.value) === idx)}
                      placeholder="-- Escribir a mano --"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Empresa Transportista</label>
                <textarea ref={carrierNameRef} required value={carrierName} onChange={e => { setCarrierName(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. PEPILLO A. MIGUEL, S.L." className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">CIF Transportista</label>
                <textarea ref={carrierCifRef} required value={carrierCif} onChange={e => { setCarrierCif(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. B-30463178" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Domicilio Empresa</label>
                <textarea ref={carrierAddressRef} required value={carrierAddress} onChange={e => { setCarrierAddress(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. Ctra. Balsicas, 78, 30730 SAN JAVIER (Murcia)" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Nombre Conductor</label>
                <textarea ref={driverNameRef} required value={driverName} onChange={e => { setDriverName(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. PASCUAL MARTINEZ" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">DNI Conductor</label>
                <textarea ref={driverDniRef} required value={driverDni} onChange={e => { setDriverDni(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. 24060486-D" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Email Conductor</label>
                <textarea ref={driverEmailRef} inputMode="email" value={driverEmail} onChange={e => { setDriverEmail(e.target.value); autoResize(e); }} rows={1} placeholder="conductor@ejemplo.com" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Teléfono de Contacto</label>
                <textarea ref={carrierPhoneRef} required inputMode="tel" value={carrierPhone} onChange={e => { setCarrierPhone(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. 600123456" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
            </div>

            {isOrgAdmin && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={saveCarrierToFleet} className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Guardar transportista en mi flota
              </button>
              <button type="button" onClick={saveDriverToFleet} className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Guardar conductor en mi flota
              </button>
              {fleetSaveMessage && <span className="text-xs text-emerald-600 font-semibold self-center">{fleetSaveMessage}</span>}
            </div>
            )}

            <div className="border-t pt-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-600 uppercase">Notificar al conductor la emisión del DeCA</h4>
              <div className="flex gap-4">
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="radio" name="notifyMethod" checked={notifyMethod === 'telefono'} onChange={() => setNotifyMethod('telefono')} />
                  Por teléfono (WhatsApp)
                </label>
                <label className="flex items-center gap-2 text-sm text-slate-700">
                  <input type="radio" name="notifyMethod" checked={notifyMethod === 'email'} onChange={() => setNotifyMethod('email')} />
                  Por email
                </label>
              </div>
            </div>
          </div>

          {/* BLOQUE C: Origen y Destino */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-800 border-b pb-2">C. Lugar de Origen y Destino del Envío</h3>

            {savedLocations.length > 0 && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar origen desde ubicación guardada</label>
                  <SearchableSelect
                    value=""
                    onChange={handleSelectOrigenLocation}
                    options={savedLocations.map(l => ({ value: l.id, label: l.title }))}
                    placeholder="-- Escribir a mano --"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar destino desde ubicación guardada</label>
                  <SearchableSelect
                    value=""
                    onChange={handleSelectDestinoLocation}
                    options={savedLocations.map(l => ({ value: l.id, label: l.title }))}
                    placeholder="-- Escribir a mano --"
                  />
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Lugar de Origen</label>
                <textarea ref={originRef} required value={origin} onChange={e => { setOrigin(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. CTRA A-499 SIN, 21590 VILLABLANCA (HUELVA)" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Lugar de Destino</label>
                <textarea ref={destinationRef} required value={destination} onChange={e => { setDestination(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. CLICOIN, 30-100 ESPINARDO (MURCIA)" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Paradas Intermedias (opcional, una por línea)</label>
                {savedLocations.length > 0 && (
                  <div className="mb-2 bg-blue-50 border border-blue-100 rounded-xl p-3">
                    <label className="block text-xs font-semibold text-blue-800 mb-1">Añadir parada desde ubicación guardada</label>
                    <SearchableSelect
                      value=""
                      onChange={handleAddStopLocation}
                      options={savedLocations.map(l => ({ value: l.id, label: l.title }))}
                      placeholder="-- Elegir ubicación a añadir --"
                    />
                  </div>
                )}
                <textarea ref={stopsTextRef} value={stopsText} onChange={e => { setStopsText(e.target.value); autoResize(e); }} rows={2} placeholder={"Ej.\nÁrea de servicio Despeñaperros\nAlmacén de tránsito Bailén"} className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 placeholder:text-slate-400 resize-none overflow-hidden" />
              </div>
            </div>
          </div>

          {/* BLOQUE D: Naturaleza y Peso de la Mercancía */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-800 border-b pb-2">D. Naturaleza y Peso de la Mercancía</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-3">
                <label className="block text-xs font-semibold text-slate-600 mb-1">Descripción de la Mercancía</label>
                {savedGoods.length > 0 && (
                  <div className="mb-2">
                    <SearchableSelect
                      value=""
                      onChange={handleSelectGoods}
                      options={savedGoods.map(g => ({ value: g.id, label: g.description }))}
                      placeholder="-- Rellenar desde mercancía guardada --"
                    />
                  </div>
                )}
                <textarea ref={goodsDescRef} required value={goodsDesc} onChange={e => { setGoodsDesc(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. NARANJA A GRANEL" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Magnitud / Bultos</label>
                <textarea ref={packageCountRef} required value={packageCount} onChange={e => { setPackageCount(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. 24 palets" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Peso Bruto (Kg)</label>
                <textarea ref={grossWeightRef} required value={grossWeight} onChange={e => { setGrossWeight(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. 420" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
            </div>
          </div>

          {/* BLOQUE E: Fecha de Realización del Transporte */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-800 border-b pb-2">E. Fecha de Realización del Transporte</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Fecha del Servicio</label>
                <input type="date" required value={transportDate} onChange={e => setTransportDate(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Fecha de Descarga <span className="font-normal text-slate-400">(opcional)</span>
                </label>
                <input type="date" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900" />
                <p className="text-xs text-slate-400 mt-1">Rellénala solo si ya la conoces al emitir el DeCA.</p>
              </div>
            </div>
            {transportDate && transportDate < new Date().toISOString().slice(0, 10) && (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Esta fecha ya ha pasado. La norma exige que el DeCA exista antes de iniciar el servicio — emitirlo con fecha pasada puede considerarse infracción sancionable.
              </p>
            )}
          </div>

          {/* BLOQUE F: Matrículas de los Vehículos */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-800 border-b pb-2">F. Matrícula/s del/os Vehículo/s</h3>

            {(savedTractors.length > 0 || savedTrailers.length > 0) && (
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {savedTractors.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar desde tractora guardada</label>
                    <SearchableSelect
                      value=""
                      onChange={handleSelectTractor}
                      options={[
                        ...(selectedCarrierId && savedTractors.some(t => t.carrier_id === selectedCarrierId)
                          ? savedTractors.filter(t => t.carrier_id === selectedCarrierId).map(t => ({ value: t.id, label: t.internal_title ? `★ ${t.tractor_plate} — ${t.internal_title}` : `★ ${t.tractor_plate}` }))
                          : []),
                        ...savedTractors.map(t => ({ value: t.id, label: t.internal_title ? `${t.tractor_plate} — ${t.internal_title}` : t.tractor_plate }))
                      ].filter((opt, idx, arr) => arr.findIndex(o => o.value === opt.value) === idx)}
                      placeholder="-- Escribir a mano --"
                    />
                  </div>
                )}
                {savedTrailers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar desde remolque guardado</label>
                    <SearchableSelect
                      value=""
                      onChange={handleSelectTrailer}
                      options={[
                        ...(selectedCarrierId && savedTrailers.some(t => t.carrier_id === selectedCarrierId)
                          ? savedTrailers.filter(t => t.carrier_id === selectedCarrierId).map(t => ({ value: t.id, label: t.internal_title ? `★ ${t.trailer_plate} — ${t.internal_title}` : `★ ${t.trailer_plate}` }))
                          : []),
                        ...savedTrailers.map(t => ({ value: t.id, label: t.internal_title ? `${t.trailer_plate} — ${t.internal_title}` : t.trailer_plate }))
                      ].filter((opt, idx, arr) => arr.findIndex(o => o.value === opt.value) === idx)}
                      placeholder="-- Escribir a mano --"
                    />
                  </div>
                )}
                {savedTrailers.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-blue-800 mb-1">Rellenar 2º remolque desde guardado (opcional)</label>
                    <SearchableSelect
                      value=""
                      onChange={handleSelectTrailer2}
                      options={[
                        ...(selectedCarrierId && savedTrailers.some(t => t.carrier_id === selectedCarrierId)
                          ? savedTrailers.filter(t => t.carrier_id === selectedCarrierId).map(t => ({ value: t.id, label: t.internal_title ? `★ ${t.trailer_plate} — ${t.internal_title}` : `★ ${t.trailer_plate}` }))
                          : []),
                        ...savedTrailers.map(t => ({ value: t.id, label: t.internal_title ? `${t.trailer_plate} — ${t.internal_title}` : t.trailer_plate }))
                      ].filter((opt, idx, arr) => arr.findIndex(o => o.value === opt.value) === idx)}
                      placeholder="-- Escribir a mano --"
                    />
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Matrícula Tractor</label>
                <textarea ref={tractorPlateRef} required value={tractorPlate} onChange={e => { setTractorPlate(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. 9121-LNG" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Matrícula Remolque / Semirremolque</label>
                <textarea ref={trailerPlateRef} value={trailerPlate} onChange={e => { setTrailerPlate(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. R-0803-BCN" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">2º Remolque (opcional, tren de carretera)</label>
                <textarea ref={trailerPlate2Ref} value={trailerPlate2} onChange={e => { setTrailerPlate2(e.target.value); autoResize(e); }} rows={1} placeholder="Ej. R-1234-XYZ" className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
              </div>
            </div>

            {isOrgAdmin && (
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={saveTractorToFleet} className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Guardar tractora en mi flota
              </button>
              <button type="button" onClick={() => saveTrailerPlateToFleet(trailerPlate)} className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                <Save className="w-3.5 h-3.5" /> Guardar remolque en mi flota
              </button>
              {trailerPlate2 && (
                <button type="button" onClick={() => saveTrailerPlateToFleet(trailerPlate2)} className="text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 px-3 py-1.5 rounded-lg flex items-center gap-1.5">
                  <Save className="w-3.5 h-3.5" /> Guardar 2º remolque en mi flota
                </button>
              )}
              {fleetSaveMessage && <span className="text-xs text-emerald-600 font-semibold self-center">{fleetSaveMessage}</span>}
            </div>
            )}
          </div>

          {/* BLOQUE G: Observaciones */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
            <h3 className="font-bold text-slate-800 border-b pb-2">G. Observaciones / Reservas</h3>
            <div>
              <textarea ref={observationsRef} value={observations} onChange={e => { setObservations(e.target.value); autoResize(e); }} placeholder="Indique cualquier observación o reserva útil..." rows={3} className="w-full px-3 py-2 border rounded-lg text-sm text-slate-900 resize-none overflow-hidden" />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded-xl shadow-md transition flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Save className="w-5 h-5" />
            {loading ? 'Generando Documento...' : 'Emitir y Guardar DeCA Oficial'}
          </button>
        </form>
        )}
        </>
        )}
      </div>
    </div>
  );
}