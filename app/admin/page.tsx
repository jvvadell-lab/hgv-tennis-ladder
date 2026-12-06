'use client'
import { useState, useEffect, Fragment } from 'react'
import { createClient } from '@supabase/supabase-js'
import * as XLSX from 'xlsx'
import { comprimirImagen } from '@/lib/comprimirImagen'
import Delegacion from './Delegacion'
import ConfirmacionReserva, { type InfoConfirmacion } from './ConfirmacionReserva'
import BloqueosCancha from './BloqueosCancha'
import TorneoAdmin from './TorneoAdmin'
import PagosTorneo from './PagosTorneo'
import TodosLosRecibos from './TodosLosRecibos'
import { cargarJugadoresActivosAdmin, contarJugadoresActivosAdmin } from '@/lib/jugadoresActivosAdmin'
import TasaBcv from '@/app/components/TasaBcv'
import { evaluarSet, construirSets, pideTiebreak, generarMarcadores, calcularGanador } from '@/lib/resultados'
import {
  hoyEnCaracas, instanteEnCaracas, sumarDiasEnCaracas, fechaISOEnCaracas,
  finDelDiaEnCaracas, formatearFechaCorta, minutosDesdeMedianocheEnCaracas,
} from '@/lib/tiempo'
import { ESTADOS_RESERVA_OCUPAN_CANCHA } from '@/lib/reservas'
import MantenimientoAdmin from './MantenimientoAdmin'
import PatrocinantesAdmin from './PatrocinantesAdmin'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
)

const CATEGORIAS = [
  { value: 'sexta_novatos', label: 'Sexta Novato' },
  { value: 'sexta', label: 'Sexta' },
  { value: 'quinta', label: 'Quinta' },
  { value: 'cuarta', label: 'Cuarta' },
]
const GENEROS = [
  { value: 'caballeros', label: 'Caballeros' },
  { value: 'damas', label: 'Damas' },
]

// Estado de la invitación que trajo a un invitado (pestaña Jugadores).
const ETIQUETA_ESTADO_INVITACION: Record<string, string> = {
  pendiente: 'invitación pendiente',
  aceptada: 'aceptada',
  rechazada: 'rechazó',
  vencida: 'invitación vencida',
  cancelada: 'invitación anulada',
}

export default function AdminPage() {
  const [session, setSession] = useState<any>(null)
  const [checkingSession, setCheckingSession] = useState(true)
  const [activeSection, setActiveSection] = useState('dashboard')
  const [players, setPlayers] = useState<any[]>([])
  const [inscritosTempActivaIds, setInscritosTempActivaIds] = useState<Set<string>>(new Set())
  const [nombreTempActivaParaBadge, setNombreTempActivaParaBadge] = useState<string | null>(null)

  const [jugadorModal, setJugadorModal] = useState<any>(null)
  const [trayectoriaModal, setTrayectoriaModal] = useState<any>(null)
  const [cargandoTrayectoriaModal, setCargandoTrayectoriaModal] = useState(false)
  const [panelModalAbierto, setPanelModalAbierto] = useState<string | null>(null)
  const [carnetAmpliado, setCarnetAmpliado] = useState<string | null>(null)

  const abrirTrayectoria = async (jugadorId: string) => {
    setJugadorModal({ id: jugadorId })
    setTrayectoriaModal(null)
    setPanelModalAbierto(null)
    setCargandoTrayectoriaModal(true)
    try {
      const res = await fetch('/api/publico/trayectoria', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId }),
      })
      const data = await res.json()
      if (res.ok) {
        setJugadorModal(data.jugador)
        setTrayectoriaModal(data.trayectoria)
      }
    } finally {
      setCargandoTrayectoriaModal(false)
    }
  }

  const [editandoJugadorId, setEditandoJugadorId] = useState<string | null>(null)
  const [editJugadorForm, setEditJugadorForm] = useState<any>({})
  const [guardandoJugador, setGuardandoJugador] = useState(false)
  const [editJugadorMsg, setEditJugadorMsg] = useState('')
  const [loading, setLoading] = useState(false)
  const [filterCategoria, setFilterCategoria] = useState('')
  const [filterGenero, setFilterGenero] = useState('')
  const [filterInscripcion, setFilterInscripcion] = useState<'todos' | 'inscritos' | 'no_inscritos'>('todos')
  // Representantes (padres que no juegan) van en su propia lista.
  const [filterTipoCuenta, setFilterTipoCuenta] = useState<'jugadores' | 'representantes'>('jugadores')

  const [temporadaActiva, setTemporadaActiva] = useState<any>(null)
  const [ladderPreview, setLadderPreview] = useState<Record<string, any[]>>({})
  const [ladderStats, setLadderStats] = useState<Record<string, any>>({})
  const [standbyMap, setStandbyMap] = useState<Record<string, { dias: number; fecha_inicio: string; fecha_fin: string }>>({})
  const [activandoStandbyId, setActivandoStandbyId] = useState<string | null>(null)
  const [pagos, setPagos] = useState<any[]>([])
  const [filtroFechaDesde, setFiltroFechaDesde] = useState('')
  const [filtroFechaHasta, setFiltroFechaHasta] = useState('')
  const [loadingPagos, setLoadingPagos] = useState(true)
  const [temporadaActivaPagos, setTemporadaActivaPagos] = useState<any>(null)
  const [jugadoresParaPago, setJugadoresParaPago] = useState<any[]>([])
  // Pagos → Escalera (tabla pagos, lo de siempre) | Torneo (inscripciones del torneo interno) | Delegación (torneos inter-clubes y uniformes)
  const [subPagos, setSubPagos] = useState<'escalera' | 'torneo' | 'delegacion' | 'recibos'>('escalera')
  const [pagosTorneoPorValidar, setPagosTorneoPorValidar] = useState(0)
  const [inscritos, setInscritos] = useState<any[]>([])
  const [pagoJugadorId, setPagoJugadorId] = useState('')
  const [pagoTipo, setPagoTipo] = useState('pago_movil')
  const [pagoMontoCentavos, setPagoMontoCentavos] = useState('')
  const [pagoReferencia, setPagoReferencia] = useState('')
  const [pagoFecha, setPagoFecha] = useState(hoyEnCaracas())
  const [registrandoPago, setRegistrandoPago] = useState(false)
  const [validandoPago, setValidandoPago] = useState<string | null>(null)
  const [rechazandoPago, setRechazandoPago] = useState<string | null>(null)
  const [pagoMsg, setPagoMsg] = useState('')
  const [sorteando, setSorteando] = useState(false)

  const [retos, setRetos] = useState<any[]>([])
  const [retosConResultado, setRetosConResultado] = useState<Set<string>>(new Set())
  const [loadingRetos, setLoadingRetos] = useState(false)
  const [reporteRechazosAbierto, setReporteRechazosAbierto] = useState(false)
  const [reporteRechazos, setReporteRechazos] = useState<{ id: string; nombre: string; rechazos: number; cancelados: number }[]>([])
  const [loadingReporteRechazos, setLoadingReporteRechazos] = useState(false)
  const [temporadaActivaRechazos, setTemporadaActivaRechazos] = useState<any>(null)
  const [fechaReservas, setFechaReservas] = useState(hoyEnCaracas())
  const [reservasDelDia, setReservasDelDia] = useState<any[]>([])
  const [reservasCasualesDelDia, setReservasCasualesDelDia] = useState<any[]>([])
  const [loadingReservas, setLoadingReservas] = useState(false)
  const [permisosMedicosPendientes, setPermisosMedicosPendientes] = useState<any[]>([])
  const [permisosMedicosActivos, setPermisosMedicosActivos] = useState<any[]>([])
  const [loadingPermisosMedicos, setLoadingPermisosMedicos] = useState(false)
  const [diasAprobarPermiso, setDiasAprobarPermiso] = useState<Record<string, string>>({})
  const [procesandoPermisoId, setProcesandoPermisoId] = useState<string | null>(null)
  const [jugadoresParaPermiso, setJugadoresParaPermiso] = useState<any[]>([])
  const [jugadorDirectoId, setJugadorDirectoId] = useState('')
  const [diasDirecto, setDiasDirecto] = useState('')
  const [motivoDirecto, setMotivoDirecto] = useState('')
  const [informeDirectoArchivo, setInformeDirectoArchivo] = useState<File | null>(null)
  const [activandoDirecto, setActivandoDirecto] = useState(false)
  const [permisoMedicoMsgAdmin, setPermisoMedicoMsgAdmin] = useState('')
  const [fuerzaMayorActivo, setFuerzaMayorActivo] = useState(false)
  const [cargandoFuerzaMayor, setCargandoFuerzaMayor] = useState(false)
  const [temporadaActivaCooldownId, setTemporadaActivaCooldownId] = useState<string | null>(null)
  const [cooldownPausadoActivo, setCooldownPausadoActivo] = useState(false)
  const [cooldownPausadoInfo, setCooldownPausadoInfo] = useState<{ at: string | null; por: string | null } | null>(null)
  const [cargandoCooldownPausado, setCargandoCooldownPausado] = useState(false)
  const [historialReservas, setHistorialReservas] = useState<any[]>([])
  // Cómo se confirmó cada reserva casual (📍/⚠️/👤) — no legible con la clave anónima, se pide al servidor.
  const [confirmacionesReservas, setConfirmacionesReservas] = useState<Record<string, InfoConfirmacion>>({})
  const [loadingHistorialReservas, setLoadingHistorialReservas] = useState(false)
  const [historialReservasDesde, setHistorialReservasDesde] = useState('')
  const [historialReservasHasta, setHistorialReservasHasta] = useState('')
  const [filterEstado, setFilterEstado] = useState('')

  // Reporte "Uso de cancha" (Reservas > esporádicos vs. inscritos) — Tarea 2
  const [reporteDesde, setReporteDesde] = useState('')
  const [reporteHasta, setReporteHasta] = useState('')
  const [reporteFiltroTipo, setReporteFiltroTipo] = useState<'todos' | 'esporadicos' | 'inscritos'>('todos')
  const [reporteData, setReporteData] = useState<any[]>([])
  const [loadingReporteUso, setLoadingReporteUso] = useState(false)

  // Reporte "Ocupación de cancha" (Reservas + Retos combinados) — Paso 2
  const [temporadasParaOcupacion, setTemporadasParaOcupacion] = useState<any[]>([])
  const [ocupacionModo, setOcupacionModo] = useState<'fechas' | 'temporada'>('fechas')
  const [ocupacionDesde, setOcupacionDesde] = useState('')
  const [ocupacionHasta, setOcupacionHasta] = useState('')
  const [ocupacionTemporadaId, setOcupacionTemporadaId] = useState('')
  const [ocupacionReservas, setOcupacionReservas] = useState<any[]>([])
  const [ocupacionRetos, setOcupacionRetos] = useState<any[]>([])
  const [loadingOcupacion, setLoadingOcupacion] = useState(false)

  const [dashStats, setDashStats] = useState({ jugadores: 0, desafiosActivos: 0, partidosJugados: 0, esteMes: 0 })
  const [anuncioTitulo, setAnuncioTitulo] = useState('')
  const [anuncioDescripcion, setAnuncioDescripcion] = useState('')
  const [anuncioActivo, setAnuncioActivo] = useState(false)
  const [guardandoAnuncio, setGuardandoAnuncio] = useState(false)
  const [anuncioMsg, setAnuncioMsg] = useState('')
  const [loadingDash, setLoadingDash] = useState(false)

  const [resultados, setResultados] = useState<any[]>([])
  const [loadingResultados, setLoadingResultados] = useState(false)
  const [aprobando, setAprobando] = useState<string | null>(null)
  const [editandoResultadoId, setEditandoResultadoId] = useState<string | null>(null)
  const [editMarcadorRetador, setEditMarcadorRetador] = useState('')
  const [editMarcadorRetado, setEditMarcadorRetado] = useState('')
  const [editGanadorId, setEditGanadorId] = useState('')
  const [guardandoEditResultado, setGuardandoEditResultado] = useState(false)
  const [resultadosMsg, setResultadosMsg] = useState('')
  const [retosSinResultado, setRetosSinResultado] = useState<any[]>([])
  const [retoDirectoId, setRetoDirectoId] = useState('')
  const [set1RetadorD, setSet1RetadorD] = useState('')
  const [set1RetadoD, setSet1RetadoD] = useState('')
  const [set2RetadorD, setSet2RetadorD] = useState('')
  const [set2RetadoD, setSet2RetadoD] = useState('')
  const [set1TbRetadorD, setSet1TbRetadorD] = useState('')
  const [set1TbRetadoD, setSet1TbRetadoD] = useState('')
  const [set2TbRetadorD, setSet2TbRetadorD] = useState('')
  const [set2TbRetadoD, setSet2TbRetadoD] = useState('')
  const [tbRetadorD, setTbRetadorD] = useState('')
  const [tbRetadoD, setTbRetadoD] = useState('')
  const [noPresentadoDirectoId, setNoPresentadoDirectoId] = useState('')
  const [setUnicoDirecto, setSetUnicoDirecto] = useState(false)
  const [retiroDirecto, setRetiroDirecto] = useState(false)
  const [jugadorRetiradoDirectoId, setJugadorRetiradoDirectoId] = useState('')
  const [notaRetiroDirecto, setNotaRetiroDirecto] = useState('')
  const [fotoDirectoFile, setFotoDirectoFile] = useState<File | null>(null)
  const [guardandoDirecto, setGuardandoDirecto] = useState(false)
  const [subiendoFotoResultadoId, setSubiendoFotoResultadoId] = useState<string | null>(null)

  const [fotosGaleria, setFotosGaleria] = useState<any[]>([])
  const [loadingFotos, setLoadingFotos] = useState(false)
  const [eliminandoFoto, setEliminandoFoto] = useState<string | null>(null)
  const [fotosMsg, setFotosMsg] = useState('')

  useEffect(() => {
    fetch('/api/me')
      .then((r) => r.json())
      .then((data) => {
        setSession(data.session)
        if (data.session?.role === 'admin' && data.session?.nivel === 'pagos') {
          setActiveSection('payments')
        }
      })
      .finally(() => setCheckingSession(false))
  }, [])

  useEffect(() => {
    if (activeSection === 'results') {
      fetchResultados()
      fetchRetosSinResultado()
    }
  }, [activeSection])

  const fetchRetosSinResultado = async () => {
    const { data: resultadosExistentes } = await supabase.from('resultados').select('reto_id')
    const idsConResultado = new Set((resultadosExistentes || []).map((r: any) => r.reto_id))

    const { data: todosLosRetos } = await supabase
      .from('retos')
      .select('id, estado, fecha_propuesta, retador_id, retado_id, retador:retador_id(nombre), retado:retado_id(nombre)')
      .eq('estado', 'aceptado')
      .order('created_at', { ascending: false })

    setRetosSinResultado((todosLosRetos || []).filter((r: any) => !idsConResultado.has(r.id)))
  }

  const limpiarFormularioDirecto = () => {
    setRetoDirectoId('')
    setSet1RetadorD(''); setSet1RetadoD(''); setSet2RetadorD(''); setSet2RetadoD('')
    setSet1TbRetadorD(''); setSet1TbRetadoD(''); setSet2TbRetadorD(''); setSet2TbRetadoD('')
    setTbRetadorD(''); setTbRetadoD('')
    setNoPresentadoDirectoId('')
    setSetUnicoDirecto(false)
    setRetiroDirecto(false)
    setJugadorRetiradoDirectoId('')
    setNotaRetiroDirecto('')
    setFotoDirectoFile(null)
  }

  const cargarResultadoDirecto = async () => {
    const reto = retosSinResultado.find((r: any) => r.id === retoDirectoId)
    if (!reto) {
      setResultadosMsg('❌ Elige el partido.')
      return
    }

    let sets: any[] | null = null
    if (!noPresentadoDirectoId) {
      const resultado = construirSets({
        set1: { golesRetador: set1RetadorD, golesRetado: set1RetadoD, tbRetador: set1TbRetadorD, tbRetado: set1TbRetadoD },
        set2: { golesRetador: set2RetadorD, golesRetado: set2RetadoD, tbRetador: set2TbRetadorD, tbRetado: set2TbRetadoD },
        st: { golesRetador: tbRetadorD, golesRetado: tbRetadoD },
        retiro: retiroDirecto,
        setUnico: setUnicoDirecto,
      })
      if ('error' in resultado) {
        setResultadosMsg('❌ ' + resultado.error + ', o marca "No se presentó".')
        return
      }
      if (!setUnicoDirecto && retiroDirecto && !jugadorRetiradoDirectoId) {
        setResultadosMsg('❌ Indica quién se retiró')
        return
      }
      sets = resultado.sets
    }

    setGuardandoDirecto(true)
    setResultadosMsg('')
    try {
      let fotoUrl: string | null = null
      if (fotoDirectoFile) {
        const fotoComprimida = await comprimirImagen(fotoDirectoFile, 1600)
        const ext = fotoComprimida.name.split('.').pop()
        const path = `${reto.id}-${Date.now()}.${ext}`
        const { error: errSubida } = await supabase.storage.from('fotos-partidos').upload(path, fotoComprimida)
        if (errSubida) throw errSubida
        const { data: urlData } = supabase.storage.from('fotos-partidos').getPublicUrl(path)
        fotoUrl = urlData.publicUrl
      }

      const res = await fetch('/api/admin/registrar-resultado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          retoId: reto.id,
          noPresentadoId: noPresentadoDirectoId || null,
          sets,
          tipoResultado: !setUnicoDirecto && retiroDirecto ? 'retiro' : 'normal',
          setUnico: setUnicoDirecto,
          jugadorRetiradoId: !setUnicoDirecto && retiroDirecto ? jugadorRetiradoDirectoId : null,
          nota: !setUnicoDirecto && retiroDirecto ? notaRetiroDirecto : null,
          fotoUrl,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')

      setResultadosMsg('✅ Resultado cargado — queda en "Pendientes de validar" para aprobarlo abajo.')
      limpiarFormularioDirecto()
      fetchRetosSinResultado()
      fetchResultados()
    } catch (err: any) {
      setResultadosMsg('❌ ' + err.message)
    } finally {
      setGuardandoDirecto(false)
    }
  }

  const fetchResultados = async () => {
    setLoadingResultados(true)
    const { data } = await supabase
      .from('resultados')
      .select(`
        id, marcador_retador, marcador_retado, posiciones_intercambiadas, observaciones, created_at, validado, ganador_id, no_presentado, foto_url,
        tipo_resultado, jugador_retirado_id, nota,
        ganador:ganador_id(nombre),
        jugador_retirado:jugador_retirado_id(nombre),
        retos:reto_id(
          id, temporada_id, retador_id, retado_id, cancha, nombre_cancha_foranea, fecha_propuesta, escalera_express,
          retador:retador_id(nombre, categoria, genero),
          retado:retado_id(nombre)
        )
      `)
      .order('created_at', { ascending: false })
    setResultados(data || [])
    setLoadingResultados(false)
  }

  const abrirEdicionResultado = (r: any) => {
    setEditandoResultadoId(r.id)
    setEditMarcadorRetador(r.marcador_retador || '')
    setEditMarcadorRetado(r.marcador_retado || '')
    setEditGanadorId(r.ganador_id || '')
  }

  const guardarEdicionResultado = async (r: any) => {
    if (!editMarcadorRetador.trim() || !editMarcadorRetado.trim() || !editGanadorId) {
      setResultadosMsg('❌ Completa el marcador de ambos lados y elige el ganador.')
      return
    }
    setGuardandoEditResultado(true)
    setResultadosMsg('')
    try {
      const res = await fetch('/api/admin/editar-resultado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          resultadoId: r.id,
          marcadorRetador: editMarcadorRetador,
          marcadorRetado: editMarcadorRetado,
          ganadorId: editGanadorId,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')

      setResultadosMsg('✅ Marcador actualizado.')
      setEditandoResultadoId(null)
      fetchResultados()
    } catch (err: any) {
      setResultadosMsg('❌ ' + err.message)
    } finally {
      setGuardandoEditResultado(false)
    }
  }

  const aprobarResultado = async (resultado: any) => {
    if (!confirm('¿Aprobar este resultado? Esto actualizará el ranking si corresponde.')) return

    setAprobando(resultado.id)
    setResultadosMsg('')

    try {
      const res = await fetch('/api/admin/aprobar-resultado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultadoId: resultado.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al aprobar')

      setResultadosMsg('✅ Resultado aprobado y ranking actualizado.')
      fetchResultados()
    } catch (err: any) {
      setResultadosMsg('❌ Error al aprobar: ' + err.message)
    } finally {
      setAprobando(null)
    }
  }

  const subirFotoResultadoAdmin = async (resultadoId: string, file: File) => {
    setSubiendoFotoResultadoId(resultadoId)
    try {
      const fotoComprimida = await comprimirImagen(file, 1600)
      const ext = fotoComprimida.name.split('.').pop()
      const path = `${resultadoId}-${Date.now()}.${ext}`
      const { error: errSubida } = await supabase.storage.from('fotos-partidos').upload(path, fotoComprimida)
      if (errSubida) throw errSubida
      const { data: urlData } = supabase.storage.from('fotos-partidos').getPublicUrl(path)

      const res = await fetch('/api/admin/agregar-foto-resultado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultadoId, fotoUrl: urlData.publicUrl }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar la foto')

      setResultadosMsg('✅ Foto agregada.')
      fetchResultados()
    } catch (err: any) {
      setResultadosMsg('❌ Error al subir la foto: ' + err.message)
    } finally {
      setSubiendoFotoResultadoId(null)
    }
  }

  useEffect(() => {
    if (activeSection === 'galeria') {
      fetchFotosGaleria()
    }
  }, [activeSection])

  const fetchFotosGaleria = async () => {
    setLoadingFotos(true)
    const { data } = await supabase
      .from('resultados')
      .select('id, foto_url, created_at, retos:reto_id(cancha, nombre_cancha_foranea, fecha_propuesta, retador:retador_id(nombre), retado:retado_id(nombre))')
      .not('foto_url', 'is', null)
      .order('created_at', { ascending: false })
    setFotosGaleria(data || [])
    setLoadingFotos(false)
  }

  const eliminarFoto = async (resultadoId: string) => {
    if (!confirm('¿Eliminar esta foto de la galería? El resultado del partido no se ve afectado, solo se quita la foto.')) return
    setEliminandoFoto(resultadoId)
    setFotosMsg('')
    try {
      const res = await fetch('/api/admin/eliminar-foto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resultadoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')
      setFotosMsg('✅ Foto eliminada de la galería.')
      fetchFotosGaleria()
    } catch (err: any) {
      setFotosMsg('❌ ' + err.message)
    } finally {
      setEliminandoFoto(null)
    }
  }

  const fetchAnuncio = async () => {
    const { data } = await supabase.from('anuncio').select('titulo, descripcion, activo').eq('id', 1).maybeSingle()
    if (data) {
      setAnuncioTitulo(data.titulo || '')
      setAnuncioDescripcion(data.descripcion || '')
      setAnuncioActivo(!!data.activo)
    }
  }

  const guardarAnuncio = async () => {
    setGuardandoAnuncio(true)
    setAnuncioMsg('')
    try {
      const res = await fetch('/api/admin/guardar-anuncio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ titulo: anuncioTitulo, descripcion: anuncioDescripcion, activo: anuncioActivo }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')
      setAnuncioMsg('✅ Anuncio guardado.')
    } catch (err: any) {
      setAnuncioMsg('❌ ' + err.message)
    } finally {
      setGuardandoAnuncio(false)
    }
  }

  useEffect(() => {
    if (activeSection === 'dashboard') {
      fetchDashboardStats()
      fetchAnuncio()
    }
  }, [activeSection])

  // Contador de la pestaña Pagos → Torneo (pagos de inscripción por validar).
  useEffect(() => {
    if (activeSection !== 'payments') return
    fetch('/api/admin/torneo/pagos?conteo=1', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setPagosTorneoPorValidar(d.porValidar || 0) })
      .catch(() => {})
  }, [activeSection])

  const fetchDashboardStats = async () => {
    setLoadingDash(true)

    // Desde el servidor: es_prueba no es legible con la clave anónima.
    const totalJugadores = await contarJugadoresActivosAdmin()

    const { count: activos } = await supabase
      .from('retos')
      .select('id', { count: 'exact', head: true })
      .in('estado', ['pendiente', 'aceptado'])

    const { count: jugados } = await supabase
      .from('retos')
      .select('id', { count: 'exact', head: true })
      .eq('estado', 'jugado')

    const [anioHoy, mesHoy] = hoyEnCaracas().split('-').map(Number)
    const inicioMes = instanteEnCaracas(`${anioHoy}-${String(mesHoy).padStart(2, '0')}-01`)

    const { count: esteMes } = await supabase
      .from('retos')
      .select('id', { count: 'exact', head: true })
      .eq('estado', 'jugado')
      .gte('fecha_propuesta', inicioMes.toISOString())

    setDashStats({
      jugadores: totalJugadores || 0,
      desafiosActivos: activos || 0,
      partidosJugados: jugados || 0,
      esteMes: esteMes || 0,
    })
    setLoadingDash(false)
  }

  useEffect(() => {
    if (activeSection === 'challenges') {
      fetchRetos()
      fetchReporteRechazos()
      fetchCooldownPausado()
      supabase.from('fuerza_mayor').select('activo, fecha').eq('id', 1).maybeSingle().then(({ data }) => {
        const hoy = hoyEnCaracas()
        setFuerzaMayorActivo(!!data?.activo && data?.fecha === hoy)
      })
    }
    if (activeSection === 'reservas') {
      fetchReservasDelDia(fechaReservas)
      if (!historialReservasDesde || !historialReservasHasta) {
        const hasta = hoyEnCaracas()
        const desde = fechaISOEnCaracas(sumarDiasEnCaracas(instanteEnCaracas(hasta), -30))
        setHistorialReservasDesde(desde)
        setHistorialReservasHasta(hasta)
        fetchHistorialReservas(desde, hasta)
      } else {
        fetchHistorialReservas()
      }

      fetchInscritosTempActiva()
      if (!reporteDesde || !reporteHasta) {
        const [anioHoy, mesHoy] = hoyEnCaracas().split('-').map(Number)
        const primerDiaMes = `${anioHoy}-${String(mesHoy).padStart(2, '0')}-01`
        const ultimoDiaMes = `${anioHoy}-${String(mesHoy).padStart(2, '0')}-${String(new Date(anioHoy, mesHoy, 0).getDate()).padStart(2, '0')}`
        setReporteDesde(primerDiaMes)
        setReporteHasta(ultimoDiaMes)
        fetchReporteUsoCancha(primerDiaMes, ultimoDiaMes)
      } else {
        fetchReporteUsoCancha()
      }

      fetchTemporadasParaOcupacion()
      if (!ocupacionDesde || !ocupacionHasta) {
        const [anioHoy, mesHoy] = hoyEnCaracas().split('-').map(Number)
        const primerDiaMes = `${anioHoy}-${String(mesHoy).padStart(2, '0')}-01`
        const ultimoDiaMes = `${anioHoy}-${String(mesHoy).padStart(2, '0')}-${String(new Date(anioHoy, mesHoy, 0).getDate()).padStart(2, '0')}`
        setOcupacionDesde(primerDiaMes)
        setOcupacionHasta(ultimoDiaMes)
        fetchOcupacionCancha(primerDiaMes, ultimoDiaMes)
      } else {
        fetchOcupacionCancha()
      }
    }
    if (activeSection === 'permisos') {
      fetchPermisosMedicos()
    }
  }, [activeSection])

  useEffect(() => {
    if (activeSection === 'reservas') {
      fetchReservasDelDia(fechaReservas)
    }
  }, [fechaReservas])

  const fetchReservasDelDia = async (fecha: string) => {
    setLoadingReservas(true)
    const inicio = instanteEnCaracas(fecha)
    const fin = finDelDiaEnCaracas(inicio)
    const { data } = await supabase
      .from('retos')
      .select('id, cancha, nombre_cancha_foranea, fecha_propuesta, estado, retador:retador_id(nombre, categoria, genero), retado:retado_id(nombre)')
      .in('estado', ['pendiente', 'aceptado', 'jugado', 'no_presentado'])
      .gte('fecha_propuesta', inicio.toISOString())
      .lte('fecha_propuesta', fin.toISOString())
      .order('fecha_propuesta', { ascending: true })
    setReservasDelDia(data || [])

    const { data: casuales } = await supabase
      .from('reservas_cancha')
      .select('id, cancha, fecha_hora, estado, duracion_min, tipo_juego, jugadores:jugador_id(nombre)')
      .in('estado', ESTADOS_RESERVA_OCUPAN_CANCHA)
      .gte('fecha_hora', inicio.toISOString())
      .lte('fecha_hora', fin.toISOString())
      .order('fecha_hora', { ascending: true })
    setReservasCasualesDelDia(casuales || [])
    cargarConfirmacionesReservas((casuales || []).map((r: { id: string }) => r.id))

    setLoadingReservas(false)
  }

  const cargarConfirmacionesReservas = async (ids: string[]) => {
    if (!ids.length) return
    try {
      const res = await fetch('/api/admin/reservas/confirmaciones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids }),
      })
      const data = await res.json()
      if (res.ok) setConfirmacionesReservas((prev) => ({ ...prev, ...data.confirmaciones }))
    } catch {
      // Sin esto solo se pierde el detalle de la confirmación; la lista se ve igual.
    }
  }

  // Tras "Marcar usada" / "Quitar penalidad": recarga el día y el historial.
  const recargarReservas = () => {
    fetchReservasDelDia(fechaReservas)
    if (historialReservas.length) fetchHistorialReservas()
  }

  const fetchHistorialReservas = async (desde?: string, hasta?: string) => {
    const fDesde = desde || historialReservasDesde
    const fHasta = hasta || historialReservasHasta
    if (!fDesde || !fHasta) return
    setLoadingHistorialReservas(true)
    const inicio = instanteEnCaracas(fDesde)
    const fin = finDelDiaEnCaracas(instanteEnCaracas(fHasta))
    const { data } = await supabase
      .from('reservas_cancha')
      .select('id, cancha, fecha_hora, estado, duracion_min, tipo_juego, jugadores:jugador_id(nombre)')
      .gte('fecha_hora', inicio.toISOString())
      .lte('fecha_hora', fin.toISOString())
      .order('fecha_hora', { ascending: false })
    setHistorialReservas(data || [])
    cargarConfirmacionesReservas((data || []).map((r: { id: string }) => r.id))
    setLoadingHistorialReservas(false)
  }

  // Reporte "Uso de cancha" — solo reservas_cancha (casuales), para medir esporádicos vs. inscritos.
  const fetchReporteUsoCancha = async (desde?: string, hasta?: string) => {
    const fDesde = desde || reporteDesde
    const fHasta = hasta || reporteHasta
    if (!fDesde || !fHasta) return
    setLoadingReporteUso(true)
    const inicio = instanteEnCaracas(fDesde)
    const fin = finDelDiaEnCaracas(instanteEnCaracas(fHasta))
    const { data } = await supabase
      .from('reservas_cancha')
      .select('id, jugador_id, cancha, fecha_hora, duracion_min, estado, jugadores:jugador_id(nombre)')
      .neq('estado', 'cancelada')
      .gte('fecha_hora', inicio.toISOString())
      .lte('fecha_hora', fin.toISOString())
    setReporteData(data || [])
    setLoadingReporteUso(false)
  }

  const fetchTemporadasParaOcupacion = async () => {
    const { data } = await supabase
      .from('temporadas')
      .select('id, nombre, fecha_inicio, fecha_fin')
      .order('fecha_inicio', { ascending: false })
    setTemporadasParaOcupacion(data || [])
  }

  // Reporte "Ocupación de cancha" — combina reservas_cancha (casuales) con retos (partidos de
  // escalera). Los retos no guardan duración real ni horario "jugado" por separado: usamos
  // fecha_propuesta (que se sobreescribe en cada reagendamiento — refleja el horario VIGENTE al
  // momento de generar el reporte, no un historial de reprogramaciones) y una duración fija de
  // 90 min, la misma que ya usa la app para bloquear la cancha (ver DURACION_PARTIDO_MS en
  // ladder/page.tsx, reagendar-reto y responder-reto).
  const fetchOcupacionCancha = async (desde?: string, hasta?: string) => {
    const fDesde = desde || ocupacionDesde
    const fHasta = hasta || ocupacionHasta
    if (!fDesde || !fHasta) return
    setLoadingOcupacion(true)
    const inicio = instanteEnCaracas(fDesde)
    const fin = finDelDiaEnCaracas(instanteEnCaracas(fHasta))

    const { data: reservas } = await supabase
      .from('reservas_cancha')
      .select('id, cancha, fecha_hora, duracion_min, estado')
      .neq('estado', 'cancelada')
      .gte('fecha_hora', inicio.toISOString())
      .lte('fecha_hora', fin.toISOString())
    setOcupacionReservas(reservas || [])

    const { data: retos } = await supabase
      .from('retos')
      .select('id, cancha, fecha_propuesta, estado')
      .in('estado', ['aceptado', 'jugado', 'no_presentado'])
      .gte('fecha_propuesta', inicio.toISOString())
      .lte('fecha_propuesta', fin.toISOString())
    setOcupacionRetos(retos || [])

    setLoadingOcupacion(false)
  }

  const fetchPermisosMedicos = async () => {
    setLoadingPermisosMedicos(true)
    // Motivo e informe médico ya no se leen con la clave anónima: van por el servidor.
    const res = await fetch('/api/admin/permisos-medicos', { cache: 'no-store' })
    const permisos = await res.json().catch(() => ({}))
    setPermisosMedicosPendientes(res.ok ? permisos.pendientes || [] : [])
    setPermisosMedicosActivos(res.ok ? permisos.activos || [] : [])

    setJugadoresParaPermiso(await cargarJugadoresActivosAdmin())

    setLoadingPermisosMedicos(false)
  }

  const aprobarPermisoMedico = async (permisoId: string) => {
    const dias = Number(diasAprobarPermiso[permisoId])
    if (!dias || dias < 1) {
      alert('Escribe cuántos días de reposo indicó el médico.')
      return
    }
    setProcesandoPermisoId(permisoId)
    try {
      const res = await fetch('/api/admin/permisos-medicos/aprobar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permisoId, dias }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al aprobar')
      fetchPermisosMedicos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setProcesandoPermisoId(null)
    }
  }

  const rechazarPermisoMedico = async (permisoId: string) => {
    if (!confirm('¿Rechazar esta solicitud de permiso médico?')) return
    setProcesandoPermisoId(permisoId)
    try {
      const res = await fetch('/api/admin/permisos-medicos/rechazar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permisoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al rechazar')
      fetchPermisosMedicos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setProcesandoPermisoId(null)
    }
  }

  const desactivarPermisoMedico = async (permisoId: string) => {
    if (!confirm('¿Desactivar este permiso médico? El jugador queda libre para retar y ser retado de inmediato.')) return
    setProcesandoPermisoId(permisoId)
    try {
      const res = await fetch('/api/admin/permisos-medicos/desactivar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ permisoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al desactivar')
      fetchPermisosMedicos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setProcesandoPermisoId(null)
    }
  }

  const activarPermisoMedicoDirecto = async () => {
    setPermisoMedicoMsgAdmin('')
    const dias = Number(diasDirecto)
    if (!jugadorDirectoId) {
      setPermisoMedicoMsgAdmin('❌ Elige el jugador.')
      return
    }
    if (!dias || dias < 1) {
      setPermisoMedicoMsgAdmin('❌ Escribe la cantidad de días.')
      return
    }
    setActivandoDirecto(true)
    try {
      let informeUrl: string | null = null
      if (informeDirectoArchivo) {
        const informeComprimido = await comprimirImagen(informeDirectoArchivo, 1600)
        const extension = informeComprimido.name.split('.').pop() || 'jpg'
        const nombreArchivo = `informes-medicos/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`
        const { error: errorSubida } = await supabase.storage
          .from('fotos-partidos')
          .upload(nombreArchivo, informeComprimido)
        if (errorSubida) throw new Error('No se pudo subir el informe: ' + errorSubida.message)

        const { data: publicUrlData } = supabase.storage
          .from('fotos-partidos')
          .getPublicUrl(nombreArchivo)
        informeUrl = publicUrlData.publicUrl
      }

      const res = await fetch('/api/admin/permisos-medicos/activar-directo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId: jugadorDirectoId, dias, motivo: motivoDirecto, informeUrl }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al activar')
      setPermisoMedicoMsgAdmin('✅ Permiso médico activado.')
      setJugadorDirectoId('')
      setDiasDirecto('')
      setMotivoDirecto('')
      setInformeDirectoArchivo(null)
      fetchPermisosMedicos()
    } catch (err: any) {
      setPermisoMedicoMsgAdmin('❌ ' + err.message)
    } finally {
      setActivandoDirecto(false)
    }
  }

  const fetchCooldownPausado = async () => {
    const { data } = await supabase
      .from('temporadas')
      .select('id, cooldown_pausado, cooldown_pausado_at, cooldown_pausado_por, administrador_pausa:cooldown_pausado_por(nombre)')
      .eq('estado', 'activa')
      .maybeSingle()
    setTemporadaActivaCooldownId(data?.id || null)
    setCooldownPausadoActivo(!!data?.cooldown_pausado)
    setCooldownPausadoInfo(
      data?.cooldown_pausado
        ? { at: data.cooldown_pausado_at, por: (data as any).administrador_pausa?.nombre || null }
        : null
    )
  }

  const toggleCooldownPausado = async () => {
    const pausar = !cooldownPausadoActivo
    const mensaje = pausar
      ? '¿Pausar el cooldown de 5 días para TODA la temporada? Cualquier jugador va a poder retar sin importar cuándo jugó o le rechazaron su último reto, hasta que lo reactives a mano.'
      : '¿Reactivar el cooldown de 5 días? Vuelve a funcionar exactamente igual que antes de pausarlo, para todos los jugadores.'
    if (!confirm(mensaje)) return
    setCargandoCooldownPausado(true)
    try {
      const res = await fetch('/api/admin/pausar-cooldown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporadaId: temporadaActivaCooldownId, pausar }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al actualizar')
      await fetchCooldownPausado()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setCargandoCooldownPausado(false)
    }
  }

  const toggleFuerzaMayor = async () => {
    const activar = !fuerzaMayorActivo
    if (activar && !confirm('¿Activar el reagendamiento por fuerza mayor para HOY? Los jugadores con partido programado hoy van a poder cambiarle la fecha/hora.')) return
    setCargandoFuerzaMayor(true)
    try {
      const res = await fetch('/api/admin/fuerza-mayor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activar }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al actualizar')
      setFuerzaMayorActivo(activar)
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setCargandoFuerzaMayor(false)
    }
  }

  const cancelarReto = async (retoId: string) => {
    if (!confirm('¿Cancelar este reto? Ambos jugadores quedarán libres para retar de nuevo. Úsalo solo si el reto quedó trabado (por ejemplo, uno de los dos fue desactivado).')) return
    try {
      const res = await fetch('/api/admin/cancelar-reto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al cancelar')
      fetchRetos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    }
  }

  const [eliminandoReto, setEliminandoReto] = useState<string | null>(null)

  const eliminarReto = async (retoId: string) => {
    if (!confirm('¿Eliminar este reto por completo? No se puede deshacer.')) return
    setEliminandoReto(retoId)
    try {
      const res = await fetch('/api/admin/eliminar-reto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')
      fetchRetos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setEliminandoReto(null)
    }
  }

  const [reenviandoNotifId, setReenviandoNotifId] = useState<string | null>(null)

  const reenviarNotificacionPrueba = async (retoId: string) => {
    setReenviandoNotifId(retoId)
    try {
      const res = await fetch('/api/admin/reenviar-notificacion-reto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ retoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al reenviar')
      alert(data.tieneTelefonoRetador
        ? '✅ Correo de prueba reenviado — el retador sí tiene teléfono registrado, debería salir el bloque de WhatsApp.'
        : '✅ Correo de prueba reenviado — OJO: el retador NO tiene teléfono registrado, por eso no va a salir el bloque de WhatsApp.')
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setReenviandoNotifId(null)
    }
  }

  const fetchRetos = async () => {
    setLoadingRetos(true)
    const { data: resultadosExistentes } = await supabase.from('resultados').select('reto_id')
    setRetosConResultado(new Set((resultadosExistentes || []).map((r: any) => r.reto_id)))

    const { data } = await supabase
      .from('retos')
      .select('id, estado, fecha_propuesta, cancha, nombre_cancha_foranea, comentarios, created_at, resultado_anticipado_autorizado, escalera_express, retador:retador_id(nombre, categoria, genero), retado:retado_id(nombre)')
      .order('created_at', { ascending: false })
    setRetos(data || [])
    setLoadingRetos(false)
  }

  // Reagendar reto (admin completo) — reemplaza el reagendo manual directo en
  // Supabase, que ayer chocó con un juego ya pautado sin que nadie lo detectara.
  const [reagendarModal, setReagendarModal] = useState<any>(null)
  const [reagendarFecha, setReagendarFecha] = useState('')
  const [reagendarCancha, setReagendarCancha] = useState('')
  const [reagendarNombreForanea, setReagendarNombreForanea] = useState('')
  const [reagendando, setReagendando] = useState(false)
  const [reagendarError, setReagendarError] = useState('')

  // Formatea un instante a "YYYY-MM-DDTHH:mm" en hora de Caracas, para
  // precargar el <input type="datetime-local"> — que no acepta zona horaria,
  // así que si no se ajusta a Caracas quedaría en la hora local del navegador.
  const datetimeLocalEnCaracas = (instante: string) => {
    const fechaISO = fechaISOEnCaracas(instante)
    const minutos = minutosDesdeMedianocheEnCaracas(new Date(instante))
    const hh = String(Math.floor(minutos / 60)).padStart(2, '0')
    const mm = String(minutos % 60).padStart(2, '0')
    return `${fechaISO}T${hh}:${mm}`
  }

  const abrirReagendarModal = (r: any) => {
    setReagendarModal(r)
    setReagendarFecha(datetimeLocalEnCaracas(r.fecha_propuesta))
    setReagendarCancha(r.cancha)
    setReagendarNombreForanea(r.nombre_cancha_foranea || '')
    setReagendarError('')
  }

  const confirmarReagendar = async () => {
    if (!reagendarModal || !reagendarFecha) return
    setReagendando(true)
    setReagendarError('')
    try {
      // El input datetime-local entrega "YYYY-MM-DDTHH:mm" sin zona horaria —
      // se interpreta como hora de pared en Caracas, no en la del navegador.
      const [fechaISO, horaHHMM] = reagendarFecha.split('T')
      const nuevaFechaPropuesta = instanteEnCaracas(fechaISO, horaHHMM).toISOString()
      const enviar = (confirmaciones: Record<string, boolean>) => fetch('/api/admin/reagendar-reto', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          retoId: reagendarModal.id,
          nuevaFechaPropuesta,
          nuevaCancha: reagendarCancha,
          nuevoNombreCanchaForanea: reagendarNombreForanea,
          ...confirmaciones,
        }),
      })
      // El servidor pide confirmación explícita (una por vez, cada una con su
      // `flag`) si la nueva fecha ya pasó o queda después del cierre de temporada
      // — solo el admin puede hacerlo. Se reenvía acumulando las confirmaciones.
      const confirmaciones: Record<string, boolean> = {}
      let res = await enviar(confirmaciones)
      let data = await res.json()
      while (data.requiereConfirmacion && data.flag && !confirmaciones[data.flag]) {
        if (!confirm(data.mensaje)) return
        confirmaciones[data.flag] = true
        res = await enviar(confirmaciones)
        data = await res.json()
      }
      if (!res.ok) throw new Error(data.error || 'Error al reagendar')
      setReagendarModal(null)
      fetchRetos()
    } catch (err: any) {
      setReagendarError(err.message)
    } finally {
      setReagendando(false)
    }
  }

  // Reporte "Rechazos y cancelaciones" — para la temporada activa, cuenta por
  // jugador cuántos retos rechazó él mismo (estado='rechazado' — el primero es
  // gratis, del segundo en adelante baja 1 posición, ver responder-reto/route.ts)
  // y cuántos retos donde participó fueron cancelados por un admin (estado='cancelado', solo informativo).
  const fetchReporteRechazos = async () => {
    setLoadingReporteRechazos(true)
    const { data: temporada } = await supabase.from('temporadas').select('id, nombre').eq('estado', 'activa').maybeSingle()
    setTemporadaActivaRechazos(temporada || null)
    if (!temporada) {
      setReporteRechazos([])
      setLoadingReporteRechazos(false)
      return
    }

    const [{ data: rechazados }, { data: cancelados }] = await Promise.all([
      supabase
        .from('retos')
        .select('retado_id, retado:retado_id(nombre)')
        .eq('temporada_id', temporada.id)
        .eq('estado', 'rechazado'),
      supabase
        .from('retos')
        .select('retador_id, retado_id, retador:retador_id(nombre), retado:retado_id(nombre)')
        .eq('temporada_id', temporada.id)
        .eq('estado', 'cancelado'),
    ])

    const porJugador: Record<string, { id: string; nombre: string; rechazos: number; cancelados: number }> = {}
    const asegurar = (id: string, nombre: string) => {
      if (!porJugador[id]) porJugador[id] = { id, nombre: nombre || '—', rechazos: 0, cancelados: 0 }
      return porJugador[id]
    }

    for (const r of rechazados || []) {
      asegurar(r.retado_id, (r.retado as any)?.nombre).rechazos++
    }
    for (const r of cancelados || []) {
      asegurar(r.retador_id, (r.retador as any)?.nombre).cancelados++
      asegurar(r.retado_id, (r.retado as any)?.nombre).cancelados++
    }

    const filas = Object.values(porJugador).sort((a, b) => b.rechazos - a.rechazos || b.cancelados - a.cancelados)
    setReporteRechazos(filas)
    setLoadingReporteRechazos(false)
  }

  // Días calendario en Caracas desde una fecha pasada hasta hoy — misma
  // cuenta que usa el cron (procesar-retos) para sus recordatorios.
  const diasDesdeEnCaracas = (fechaISO: string): number => {
    const a = new Date(fechaISO + 'T00:00:00Z').getTime()
    const b = new Date(hoyEnCaracas() + 'T00:00:00Z').getTime()
    return Math.round((b - a) / (24 * 60 * 60 * 1000))
  }

  const autorizarAnticipado = async (retoId: string) => {
    if (!confirm('¿Autorizar que se cargue el resultado de este partido antes de la fecha/hora programada?')) return
    const res = await fetch('/api/admin/autorizar-anticipado', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ retoId }),
    })
    if (res.ok) fetchRetos()
  }

  const filteredRetos = retos.filter(r => (filterEstado ? r.estado === filterEstado : true))

  const estadoColor = (estado: string): { bg: string; color: string } => {
    const map: Record<string, { bg: string; color: string }> = {
      pendiente: { bg: '#fff3cd', color: '#856404' },
      aceptado: { bg: '#d1ecf1', color: '#0c5460' },
      rechazado: { bg: '#f8d7da', color: '#721c24' },
      cancelado: { bg: '#e2e3e5', color: '#383d41' },
      jugado: { bg: '#d4edda', color: '#155724' },
      no_presentado: { bg: '#e2e3e5', color: '#383d41' },
    }
    return map[estado] || { bg: '#eee', color: '#333' }
  }

  // Franja horaria en hora de Venezuela, usada por los reportes de uso/ocupación de cancha.
  const franjaDe = (fechaISO: string): 'Mañana' | 'Tarde' | 'Noche' => {
    const partes = new Intl.DateTimeFormat('en-US', { hour: 'numeric', hour12: false, timeZone: 'America/Caracas' }).formatToParts(new Date(fechaISO))
    const hora = parseInt(partes.find(p => p.type === 'hour')?.value || '0', 10) % 24
    if (hora >= 6 && hora < 12) return 'Mañana'
    if (hora >= 12 && hora < 18) return 'Tarde'
    return 'Noche'
  }

  const [sorteoMsg, setSorteoMsg] = useState('')
  const [cerrando, setCerrando] = useState(false)
  const [eliminandoTemp, setEliminandoTemp] = useState<string | null>(null)

  const [historial, setHistorial] = useState<any[]>([])
  const [historialAbierto, setHistorialAbierto] = useState<string | null>(null)
  const [historialPosiciones, setHistorialPosiciones] = useState<Record<string, Record<string, any[]>>>({})
  const [historialStats, setHistorialStats] = useState<Record<string, Record<string, any>>>({})

  const [nuevaTempNombre, setNuevaTempNombre] = useState('')
  const [nuevaTempInicio, setNuevaTempInicio] = useState('')
  const [nuevaTempFin, setNuevaTempFin] = useState('')
  const [nuevaTempPlazoDias, setNuevaTempPlazoDias] = useState('7')
  const [creandoTemp, setCreandoTemp] = useState(false)
  const [nuevaTempMsg, setNuevaTempMsg] = useState('')

  const [editandoTemp, setEditandoTemp] = useState(false)
  const [editTempNombre, setEditTempNombre] = useState('')
  const [editTempInicio, setEditTempInicio] = useState('')
  const [editTempFin, setEditTempFin] = useState('')
  const [editTempLimite, setEditTempLimite] = useState('')
  const [guardandoEdicion, setGuardandoEdicion] = useState(false)
  const [editTempMsg, setEditTempMsg] = useState('')

  const [jugadorManualId, setJugadorManualId] = useState('')
  const [agregandoManual, setAgregandoManual] = useState(false)
  const [agregarManualMsg, setAgregarManualMsg] = useState('')
  const [retirandoPosicionId, setRetirandoPosicionId] = useState<string | null>(null)
  const [jugadoresDisponibles, setJugadoresDisponibles] = useState<any[]>([])

  useEffect(() => {
    if (activeSection === 'ladder') {
      fetchTemporadaYLadder()
      fetchHistorial()
    }
    if (activeSection === 'payments') {
      fetchTemporadaActivaSimple()
      fetchJugadoresActivos()
      fetchPagos()
    }
  }, [activeSection])

  const fetchTemporadaActivaSimple = async () => {
    const { data } = await supabase.from('temporadas').select('id, nombre').eq('estado', 'activa').maybeSingle()
    setTemporadaActivaPagos(data || null)
    if (data) {
      const { data: anotados } = await supabase
        .from('ladder_posiciones')
        .select('jugador_id, categoria, genero, jugadores:jugador_id(nombre)')
        .eq('temporada_id', data.id)
        .order('categoria', { ascending: true })
      setInscritos(anotados || [])
      fetchRecordatorios(data.id)
    } else {
      setInscritos([])
    }
  }

  const fetchJugadoresActivos = async () => {
    setJugadoresParaPago(await cargarJugadoresActivosAdmin())
  }

  const fetchPagos = async () => {
    setLoadingPagos(true)
    try {
      const res = await fetch('/api/admin/listar-pagos', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      })
      const data = await res.json()
      if (res.ok) setPagos(data.pagos || [])
    } finally {
      setLoadingPagos(false)
    }
  }

  const [notificando, setNotificando] = useState<string | null>(null)
  const [recordatorios, setRecordatorios] = useState<any[]>([]) // {jugador_id, enviado_at}[]

  const fetchRecordatorios = async (temporadaId: string) => {
    const res = await fetch('/api/admin/listar-recordatorios', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ temporadaId }),
    })
    const data = await res.json()
    if (res.ok) setRecordatorios(data.recordatorios || [])
  }

  const recordatoriosDe = (jugadorId: string) =>
    recordatorios.filter((r) => r.jugador_id === jugadorId).sort((a, b) => (a.enviado_at < b.enviado_at ? 1 : -1))

  const notificarPagoPendiente = async (jugadorId: string) => {
    const previos = recordatoriosDe(jugadorId)
    if (previos.length > 0) {
      const ultima = new Date(previos[0].enviado_at).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Caracas' })
      const continuar = confirm(`Ya se le enviaron ${previos.length} recordatorio(s) a este jugador — el último el ${ultima}. ¿Enviar otro de todas formas?`)
      if (!continuar) return
    }

    setNotificando(jugadorId)
    try {
      const res = await fetch('/api/admin/notificar-pago-pendiente', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId, temporadaId: temporadaActivaPagos?.id, temporadaNombre: temporadaActivaPagos?.nombre }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al enviar')
      if (temporadaActivaPagos?.id) fetchRecordatorios(temporadaActivaPagos.id)
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setNotificando(null)
    }
  }

  const validarPago = async (pagoId: string) => {
    setValidandoPago(pagoId)
    try {
      const res = await fetch('/api/admin/validar-pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pagoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al validar')
      fetchPagos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setValidandoPago(null)
    }
  }

  const registrarPago = async () => {
    if (!temporadaActivaPagos) {
      setPagoMsg('❌ No hay una temporada activa para registrar el pago.')
      return
    }
    if (!pagoJugadorId || !pagoMontoCentavos) {
      setPagoMsg('❌ Selecciona el jugador y escribe el monto')
      return
    }

    setRegistrandoPago(true)
    setPagoMsg('')
    try {
      const res = await fetch('/api/admin/crear-pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jugadorId: pagoJugadorId,
          temporadaId: temporadaActivaPagos.id,
          tipoPago: pagoTipo,
          monto: montoNumerico(pagoMontoCentavos),
          fecha: pagoFecha,
          referencia: pagoReferencia,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al registrar')

      setPagoMsg(`✅ Pago registrado — recibo #${data.numeroRecibo}`)
      setPagoJugadorId('')
      setPagoMontoCentavos('')
      setPagoReferencia('')
      fetchPagos()
    } catch (err: any) {
      setPagoMsg('❌ ' + err.message)
    } finally {
      setRegistrandoPago(false)
    }
  }

  const eliminarPago = async (pagoId: string) => {
    if (!confirm('¿Eliminar este pago? Úsalo solo si fue un error de registro.')) return
    try {
      const res = await fetch('/api/admin/eliminar-pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pagoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')
      fetchPagos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    }
  }

  const [editandoMontoPagoId, setEditandoMontoPagoId] = useState<string | null>(null)
  const [nuevoMontoInput, setNuevoMontoInput] = useState('')
  const [guardandoMonto, setGuardandoMonto] = useState(false)
  const [modoSorteoManual, setModoSorteoManual] = useState(false)
  const [posicionesManualInput, setPosicionesManualInput] = useState<Record<string, string>>({})
  const [guardandoSorteoManual, setGuardandoSorteoManual] = useState(false)

  const abrirEdicionMonto = (pago: any) => {
    setEditandoMontoPagoId(pago.id)
    setNuevoMontoInput(String(pago.monto))
  }

  const guardarNuevoMonto = async (pagoId: string) => {
    setGuardandoMonto(true)
    try {
      const res = await fetch('/api/admin/editar-monto-pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pagoId, monto: nuevoMontoInput }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')
      setEditandoMontoPagoId(null)
      fetchPagos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setGuardandoMonto(false)
    }
  }

  // Rechazar un pago reportado por el jugador (el dinero nunca llegó a la cuenta).
  // Lo elimina y le manda un correo avisándole y con el contacto de Yelitza.
  const rechazarPago = async (pagoId: string) => {
    if (!confirm('¿Rechazar este pago? Se eliminará y se le enviará un correo al jugador avisándole que verifique los datos y lo cargue de nuevo.')) return
    setRechazandoPago(pagoId)
    try {
      const res = await fetch('/api/admin/rechazar-pago', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pagoId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al rechazar')
      fetchPagos()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setRechazandoPago(null)
    }
  }

  // El efectivo se registra en dólares; pago móvil y transferencia, en bolívares —
  // por eso se totalizan por separado, no tiene sentido sumarlos juntos.
  const monedaDe = (tipoPago: string) => (tipoPago === 'efectivo' ? '$' : 'Bs.')

  const pagosPendientes = pagos.filter((p) => !p.validado)
  const pagosValidados = pagos.filter((p) => p.validado)

  const pagaronSet = new Set(pagosValidados.map((p) => p.jugador_id))

  const pagosFiltrados = pagosValidados.filter((p) => {
    if (filtroFechaDesde && p.fecha < filtroFechaDesde) return false
    if (filtroFechaHasta && p.fecha > filtroFechaHasta) return false
    return true
  })

  const totalesPorMoneda = pagosFiltrados.reduce(
    (acc, p) => {
      if (p.tipo_pago === 'efectivo') acc.dolares += Number(p.monto)
      else acc.bolivares += Number(p.monto)
      return acc
    },
    { bolivares: 0, dolares: 0 }
  )

  const rangoTexto = filtroFechaDesde || filtroFechaHasta
    ? `Del ${filtroFechaDesde || '(inicio)'} al ${filtroFechaHasta || '(hoy)'}`
    : 'Todos los pagos registrados'

  const exportarExcel = () => {
    const filas = pagosFiltrados.map((p) => ({
      'N° Recibo': p.numero_recibo,
      'Jugador': p.jugadores?.nombre || '',
      'Tipo de pago': p.tipo_pago.replace('_', ' '),
      'Moneda': monedaDe(p.tipo_pago),
      'Monto': Number(p.monto),
      'Referencia': p.referencia || '',
      'Fecha': p.fecha,
    }))
    // Filas en blanco + totales al final del reporte
    filas.push({ 'N° Recibo': '' as any, 'Jugador': '', 'Tipo de pago': '', 'Moneda': '', 'Monto': '' as any, 'Referencia': '', 'Fecha': '' })
    filas.push({ 'N° Recibo': '' as any, 'Jugador': '', 'Tipo de pago': '', 'Moneda': 'Bs.', 'Monto': totalesPorMoneda.bolivares, 'Referencia': 'TOTAL bolívares', 'Fecha': '' })
    filas.push({ 'N° Recibo': '' as any, 'Jugador': '', 'Tipo de pago': '', 'Moneda': '$', 'Monto': totalesPorMoneda.dolares, 'Referencia': 'TOTAL dólares', 'Fecha': '' })

    const hoja = XLSX.utils.json_to_sheet(filas)
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, hoja, 'Pagos')
    const nombreArchivo = `pagos-hgv-${temporadaActivaPagos?.nombre || 'temporada'}.xlsx`.replace(/\s+/g, '-')
    XLSX.writeFile(libro, nombreArchivo)
  }

  const imprimirPagos = () => {
    window.print()
  }

  // --- Reporte "Uso de cancha" (esporádicos vs. inscritos) ---

  const reporteFiltrado = reporteData.filter((r: any) => {
    if (reporteFiltroTipo === 'todos') return true
    const inscrito = inscritosTempActivaIds.has(r.jugador_id)
    return reporteFiltroTipo === 'inscritos' ? inscrito : !inscrito
  })

  const reportePorJugador = (() => {
    const mapa: Record<string, { nombre: string; cantidad: number; minutos: number; canchas: Record<string, number>; franjas: Record<string, number> }> = {}
    reporteFiltrado.forEach((r: any) => {
      const key = r.jugador_id
      if (!mapa[key]) mapa[key] = { nombre: r.jugadores?.nombre || '—', cantidad: 0, minutos: 0, canchas: {}, franjas: {} }
      mapa[key].cantidad += 1
      mapa[key].minutos += r.duracion_min || 60
      mapa[key].canchas[r.cancha] = (mapa[key].canchas[r.cancha] || 0) + 1
      const franja = franjaDe(r.fecha_hora)
      mapa[key].franjas[franja] = (mapa[key].franjas[franja] || 0) + 1
    })
    return Object.entries(mapa).map(([jugadorId, v]) => {
      const maxCancha = Math.max(...Object.values(v.canchas))
      const canchaTop = Object.entries(v.canchas).filter(([, c]) => c === maxCancha).map(([c]) => c === 'HGV1' ? 'HGV 1' : 'HGV 2').join(' / ')
      const maxFranja = Math.max(...Object.values(v.franjas))
      const franjaTop = Object.entries(v.franjas).filter(([, c]) => c === maxFranja).map(([f]) => f).join(' / ')
      return {
        jugadorId,
        nombre: v.nombre,
        cantidad: v.cantidad,
        horas: Math.round((v.minutos / 60) * 10) / 10,
        canchaTop,
        franjaTop,
        inscrito: inscritosTempActivaIds.has(jugadorId),
      }
    }).sort((a, b) => b.cantidad - a.cantidad)
  })()

  const totalReporteUso = reporteFiltrado.length
  const totalEsporadicosReporte = reporteFiltrado.filter((r: any) => !inscritosTempActivaIds.has(r.jugador_id)).length
  const pctEsporadicosReporte = totalReporteUso > 0 ? Math.round((totalEsporadicosReporte / totalReporteUso) * 100) : 0
  const canchaTopReporteUso = (() => {
    const porCancha: Record<string, number> = {}
    reporteFiltrado.forEach((r: any) => { porCancha[r.cancha] = (porCancha[r.cancha] || 0) + (r.duracion_min || 60) })
    const entries = Object.entries(porCancha).sort((a, b) => b[1] - a[1])
    return entries.length > 0 ? (entries[0][0] === 'HGV1' ? 'HGV 1' : 'HGV 2') : '—'
  })()

  const exportarReporteUsoCancha = () => {
    const filas = reportePorJugador.map((j) => ({
      'Jugador': j.nombre,
      'Tipo': j.inscrito ? 'Inscrito' : 'Esporádico',
      'Cantidad de reservas': j.cantidad,
      'Horas totales': j.horas,
      'Cancha(s) más usada(s)': j.canchaTop,
      'Franja más frecuente': j.franjaTop,
    }))
    filas.push({ 'Jugador': '', 'Tipo': '', 'Cantidad de reservas': '' as any, 'Horas totales': '' as any, 'Cancha(s) más usada(s)': '', 'Franja más frecuente': '' })
    filas.push({ 'Jugador': 'TOTAL reservas en el período', 'Tipo': '', 'Cantidad de reservas': totalReporteUso, 'Horas totales': '' as any, 'Cancha(s) más usada(s)': '', 'Franja más frecuente': '' })
    filas.push({ 'Jugador': '% esporádicos', 'Tipo': '', 'Cantidad de reservas': `${pctEsporadicosReporte}%` as any, 'Horas totales': '' as any, 'Cancha(s) más usada(s)': '', 'Franja más frecuente': '' })
    filas.push({ 'Jugador': 'Cancha con más demanda', 'Tipo': '', 'Cantidad de reservas': '' as any, 'Horas totales': '' as any, 'Cancha(s) más usada(s)': canchaTopReporteUso, 'Franja más frecuente': '' })

    const hoja = XLSX.utils.json_to_sheet(filas)
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, hoja, 'Uso de cancha')
    XLSX.writeFile(libro, `uso-cancha-hgv-${reporteDesde}-a-${reporteHasta}.xlsx`)
  }

  // --- Reporte "Ocupación de cancha" (reservas + retos combinados) ---

  const DURACION_RETO_MIN = 90 // misma asunción que DURACION_PARTIDO_MS en ladder/page.tsx — los retos no guardan duración real

  const ocupacionResumen = (() => {
    const retosPropios = ocupacionRetos.filter((r: any) => r.cancha !== 'FORANEA')
    const retosForaneos = ocupacionRetos.length - retosPropios.length

    const minutosReservas = ocupacionReservas.reduce((sum: number, r: any) => sum + (r.duracion_min || 60), 0)
    const minutosRetos = retosPropios.length * DURACION_RETO_MIN
    const horasTotales = Math.round(((minutosReservas + minutosRetos) / 60) * 10) / 10

    const porCancha: Record<string, number> = {}
    ocupacionReservas.forEach((r: any) => { porCancha[r.cancha] = (porCancha[r.cancha] || 0) + (r.duracion_min || 60) })
    retosPropios.forEach((r: any) => { porCancha[r.cancha] = (porCancha[r.cancha] || 0) + DURACION_RETO_MIN })
    const canchaEntries = Object.entries(porCancha).sort((a, b) => b[1] - a[1])
    const canchaTop = canchaEntries.length > 0 ? (canchaEntries[0][0] === 'HGV1' ? 'HGV 1' : 'HGV 2') : '—'

    const porFranja: Record<string, number> = {}
    ocupacionReservas.forEach((r: any) => { const f = franjaDe(r.fecha_hora); porFranja[f] = (porFranja[f] || 0) + 1 })
    retosPropios.forEach((r: any) => { const f = franjaDe(r.fecha_propuesta); porFranja[f] = (porFranja[f] || 0) + 1 })
    const franjaEntries = Object.entries(porFranja).sort((a, b) => b[1] - a[1])
    const franjaTop = franjaEntries.length > 0 ? franjaEntries[0][0] : '—'

    return {
      totalReservas: ocupacionReservas.length,
      totalRetos: ocupacionRetos.length,
      retosPropios: retosPropios.length,
      retosForaneos,
      totalCombinado: ocupacionReservas.length + ocupacionRetos.length,
      horasTotales,
      canchaTop,
      franjaTop,
    }
  })()

  const exportarOcupacionCancha = () => {
    const filas = [
      { 'Métrica': 'Total combinado (reservas + retos)', 'Valor': ocupacionResumen.totalCombinado },
      { 'Métrica': 'Reservas casuales', 'Valor': ocupacionResumen.totalReservas },
      { 'Métrica': 'Partidos de escalera (cancha propia)', 'Valor': ocupacionResumen.retosPropios },
      { 'Métrica': 'Partidos de escalera (cancha foránea)', 'Valor': ocupacionResumen.retosForaneos },
      { 'Métrica': 'Horas totales ocupadas (cancha propia)', 'Valor': ocupacionResumen.horasTotales },
      { 'Métrica': 'Franja horaria más usada', 'Valor': ocupacionResumen.franjaTop },
      { 'Métrica': 'Cancha más usada', 'Valor': ocupacionResumen.canchaTop },
      { 'Métrica': '', 'Valor': '' },
      { 'Métrica': 'Nota', 'Valor': 'Los partidos de escalera usan una duración fija de 90 min (no hay duración real registrada). El horario de cada partido es el vigente al momento de exportar — si se reagendó, no queda historial de la fecha original.' },
    ]
    const hoja = XLSX.utils.json_to_sheet(filas)
    const libro = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(libro, hoja, 'Ocupación de cancha')
    XLSX.writeFile(libro, `ocupacion-cancha-hgv-${ocupacionDesde}-a-${ocupacionHasta}.xlsx`)
  }

  const fetchHistorial = async () => {
    const { data } = await supabase
      .from('temporadas')
      .select('id, nombre, estado, fecha_inicio, fecha_fin')
      .eq('estado', 'finalizada')
      .order('fecha_fin', { ascending: false })
    setHistorial(data || [])
  }

  const verHistorialTemporada = async (temporadaId: string) => {
    if (historialAbierto === temporadaId) {
      setHistorialAbierto(null)
      return
    }
    setHistorialAbierto(temporadaId)

    if (!historialPosiciones[temporadaId]) {
      const { data: posiciones } = await supabase
        .from('ladder_posiciones')
        .select('id, jugador_id, categoria, genero, posicion, posicion_inicial, jugadores(nombre)')
        .eq('temporada_id', temporadaId)
        .order('categoria', { ascending: true })
        .order('genero', { ascending: true })
        .order('posicion', { ascending: true })
        .order('created_at', { ascending: true })

      const agrupado: Record<string, any[]> = {}
      ;(posiciones || []).forEach((p: any) => {
        const key = `${p.categoria}__${p.genero}`
        if (!agrupado[key]) agrupado[key] = []
        agrupado[key].push(p)
      })
      setHistorialPosiciones((prev) => ({ ...prev, [temporadaId]: agrupado }))
    }

    if (!historialStats[temporadaId]) {
      const { data: retosTemp } = await supabase
        .from('retos')
        .select('id, retador_id, retado_id')
        .eq('temporada_id', temporadaId)

      const retoIds = (retosTemp || []).map((r: any) => r.id)
      const retosMap: Record<string, any> = {}
      ;(retosTemp || []).forEach((r: any) => { retosMap[r.id] = r })

      const stats: Record<string, any> = {}

      if (retoIds.length > 0) {
        const { data: resultadosTemp } = await supabase
          .from('resultados')
          .select('reto_id, ganador_id, no_presentado, validado')
          .in('reto_id', retoIds)
          .eq('validado', true)

        ;(resultadosTemp || []).forEach((res: any) => {
          const reto = retosMap[res.reto_id]
          if (!reto) return
          const participantes = [reto.retador_id, reto.retado_id]

          participantes.forEach((p: string) => {
            if (!stats[p]) stats[p] = { jugados: 0, ganados: 0, perdidos: 0, noPresentado: 0 }

            if (res.no_presentado) {
              if (p === res.ganador_id) {
                stats[p].jugados += 1
                stats[p].ganados += 1
              } else {
                stats[p].noPresentado += 1
              }
            } else {
              stats[p].jugados += 1
              if (p === res.ganador_id) {
                stats[p].ganados += 1
              } else {
                stats[p].perdidos += 1
              }
            }
          })
        })
      }

      setHistorialStats((prev) => ({ ...prev, [temporadaId]: stats }))
    }
  }

  const abrirEdicionTemporada = () => {
    if (!temporadaActiva) return
    setEditTempNombre(temporadaActiva.nombre)
    setEditTempInicio(temporadaActiva.fecha_inicio || '')
    setEditTempFin(temporadaActiva.fecha_fin || '')
    setEditTempLimite(temporadaActiva.fecha_limite_inscripcion || '')
    setEditTempMsg('')
    setEditandoTemp(true)
  }

  const guardarEdicionTemporada = async () => {
    if (!temporadaActiva) return
    if (!editTempNombre.trim() || !editTempInicio || !editTempFin) {
      setEditTempMsg('❌ Completa nombre, fecha de inicio y fecha de fin')
      return
    }

    setGuardandoEdicion(true)
    setEditTempMsg('')
    try {
      const res = await fetch('/api/admin/editar-temporada', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          temporadaId: temporadaActiva.id,
          nombre: editTempNombre,
          fechaInicio: editTempInicio,
          fechaFin: editTempFin,
          fechaLimite: editTempLimite,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')

      setEditandoTemp(false)
      fetchTemporadaYLadder()
    } catch (err: any) {
      setEditTempMsg('❌ Error al guardar: ' + err.message)
    } finally {
      setGuardandoEdicion(false)
    }
  }

  const eliminarTemporada = async (temporadaId: string, nombreTemp: string) => {
    const confirmacion1 = confirm(`¿Eliminar por completo "${nombreTemp}"? Esto borra TODOS sus datos: jugadores anotados, retos, resultados, pagos y recordatorios de esa temporada. No se puede deshacer.`)
    if (!confirmacion1) return
    const confirmacion2 = confirm('Confirma una vez más: esta acción es permanente. ¿Continuar?')
    if (!confirmacion2) return

    setEliminandoTemp(temporadaId)
    try {
      const res = await fetch('/api/admin/eliminar-temporada', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporadaId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')

      fetchTemporadaYLadder()
      fetchHistorial()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setEliminandoTemp(null)
    }
  }

  const cerrarTemporada = async () => {
    if (!temporadaActiva) return
    if (!temporadaActiva.sorteo_realizado) {
      if (!confirm(`⚠️ "${temporadaActiva.nombre}" todavía no tiene sorteo — si tiene jugadores anotados, van a quedar sin posición en el historial. ¿Seguro que quieres cerrarla así, sin sortear?`)) return
    } else if (!confirm(`¿Cerrar "${temporadaActiva.nombre}"? El ranking quedará congelado como historial y ya no se podrán retar jugadores en esta temporada. Esta acción no se puede deshacer desde aquí.`)) {
      return
    }

    setCerrando(true)
    setSorteoMsg('')
    try {
      let res = await fetch('/api/admin/cerrar-temporada', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporadaId: temporadaActiva.id }),
      })
      let data = await res.json()

      if (!res.ok && data.requiereConfirmacion) {
        if (!confirm(`${data.error}\n\n¿Cerrar de todas formas?`)) {
          setCerrando(false)
          return
        }
        res = await fetch('/api/admin/cerrar-temporada', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ temporadaId: temporadaActiva.id, force: true }),
        })
        data = await res.json()
      }

      if (!res.ok) throw new Error(data.error || 'Error al cerrar')

      setSorteoMsg('✅ Temporada cerrada. El ranking final quedó guardado en el historial.')
      fetchTemporadaYLadder()
      fetchHistorial()
    } catch (err: any) {
      setSorteoMsg('❌ Error al cerrar la temporada: ' + err.message)
    } finally {
      setCerrando(false)
    }
  }

  const crearTemporada = async () => {
    if (!nuevaTempNombre.trim() || !nuevaTempInicio || !nuevaTempFin) {
      setNuevaTempMsg('❌ Completa nombre, fecha de inicio y fecha de fin')
      return
    }

    setCreandoTemp(true)
    setNuevaTempMsg('')
    try {
      const res = await fetch('/api/admin/crear-temporada', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nombre: nuevaTempNombre,
          fechaInicio: nuevaTempInicio,
          fechaFin: nuevaTempFin,
          plazoDias: nuevaTempPlazoDias,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al crear la temporada')

      setNuevaTempMsg(`✅ Nueva temporada creada y activada. Inscripciones abiertas hasta ${data.fechaLimite}.`)
      setNuevaTempNombre('')
      setNuevaTempInicio('')
      setNuevaTempFin('')
      fetchTemporadaYLadder()
      fetchHistorial()
    } catch (err: any) {
      setNuevaTempMsg('❌ ' + err.message)
    } finally {
      setCreandoTemp(false)
    }
  }

  const fetchTemporadaYLadder = async () => {
    setLoading(true)
    const { data: temporada } = await supabase
      .from('temporadas')
      .select('id, nombre, estado, sorteo_realizado, fecha_limite_inscripcion, fecha_inicio, fecha_fin')
      .eq('estado', 'activa')
      .maybeSingle()
    setTemporadaActiva(temporada || null)

    if (temporada) {
      const { data: posiciones } = await supabase
        .from('ladder_posiciones')
        .select('id, jugador_id, categoria, genero, posicion, posicion_inicial, jugadores(nombre)')
        .eq('temporada_id', temporada.id)
        .order('categoria', { ascending: true })
        .order('genero', { ascending: true })
        .order('posicion', { ascending: true })
        .order('created_at', { ascending: true })

      const agrupado: Record<string, any[]> = {}
      const idsAnotados = new Set<string>()
      ;(posiciones || []).forEach((p: any) => {
        const key = `${p.categoria}__${p.genero}`
        if (!agrupado[key]) agrupado[key] = []
        agrupado[key].push(p)
        idsAnotados.add(p.jugador_id)
      })
      setLadderPreview(agrupado)

      // Estadísticas de la temporada activa (partidos jugados/ganados/perdidos/no presentado)
      const { data: retosTemp } = await supabase
        .from('retos')
        .select('id, retador_id, retado_id')
        .eq('temporada_id', temporada.id)

      const retoIds = (retosTemp || []).map((r: any) => r.id)
      const retosMap: Record<string, any> = {}
      ;(retosTemp || []).forEach((r: any) => { retosMap[r.id] = r })

      const stats: Record<string, any> = {}

      if (retoIds.length > 0) {
        const { data: resultadosTemp } = await supabase
          .from('resultados')
          .select('reto_id, ganador_id, no_presentado, validado')
          .in('reto_id', retoIds)
          .eq('validado', true)

        ;(resultadosTemp || []).forEach((res: any) => {
          const reto = retosMap[res.reto_id]
          if (!reto) return
          const participantes = [reto.retador_id, reto.retado_id]

          participantes.forEach((p: string) => {
            if (!stats[p]) stats[p] = { jugados: 0, ganados: 0, perdidos: 0, noPresentado: 0 }

            if (res.no_presentado) {
              if (p === res.ganador_id) {
                stats[p].jugados += 1
                stats[p].ganados += 1
              } else {
                stats[p].noPresentado += 1
              }
            } else {
              stats[p].jugados += 1
              if (p === res.ganador_id) {
                stats[p].ganados += 1
              } else {
                stats[p].perdidos += 1
              }
            }
          })
        })
      }

      setLadderStats(stats)

      const { data: standbyRows } = await supabase
        .from('standby')
        .select('jugador_id, dias, fecha_inicio, fecha_fin')
        .eq('temporada_id', temporada.id)
      const mapaStandby: Record<string, { dias: number; fecha_inicio: string; fecha_fin: string }> = {}
      ;(standbyRows || []).forEach((s: any) => {
        mapaStandby[s.jugador_id] = { dias: s.dias, fecha_inicio: s.fecha_inicio, fecha_fin: s.fecha_fin }
      })
      setStandbyMap(mapaStandby)

      const todosJugadores = await cargarJugadoresActivosAdmin()

      setJugadoresDisponibles(todosJugadores.filter((j) => !idsAnotados.has(j.id)))
    }
    setLoading(false)
  }

  const agregarJugadorManual = async () => {
    if (!temporadaActiva || !jugadorManualId) return

    setAgregandoManual(true)
    setAgregarManualMsg('')
    try {
      const res = await fetch('/api/admin/agregar-jugador-manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporadaId: temporadaActiva.id, jugadorId: jugadorManualId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al agregar')

      setAgregarManualMsg(`✅ ${data.nombre} fue agregado al final del escalafón.`)
      setJugadorManualId('')
      fetchTemporadaYLadder()
    } catch (err: any) {
      setAgregarManualMsg('❌ ' + err.message)
    } finally {
      setAgregandoManual(false)
    }
  }

  // "Hoy" comparado como texto YYYY-MM-DD, igual que en /ladder, para evitar líos de huso horario.
  const enStandby = (jugadorId: string) => {
    const s = standbyMap[jugadorId]
    if (!s) return false
    const hoy = hoyEnCaracas()
    return hoy >= s.fecha_inicio && hoy <= s.fecha_fin
  }

  const activarStandbyAdmin = async (jugadorId: string, nombreJugador: string) => {
    const respuesta = prompt(`¿Cuántos días de standby para ${nombreJugador}? Escribe 3 o 5.`)
    if (!respuesta) return
    const dias = Number(respuesta.trim())
    if (![3, 5].includes(dias)) {
      alert('❌ Solo se acepta 3 o 5 días.')
      return
    }
    if (!confirm(`¿Activar standby de ${dias} días para ${nombreJugador}? Es una única vez por temporada — no se puede repetir ni deshacer.`)) return

    setActivandoStandbyId(jugadorId)
    try {
      const res = await fetch('/api/admin/activar-standby', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId, temporadaId: temporadaActiva.id, dias }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al activar')
      setSorteoMsg(`✅ Standby de ${dias} días activado para ${data.nombre}, hasta el ${formatearFechaCorta(instanteEnCaracas(data.fechaFin))}.`)
      fetchTemporadaYLadder()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setActivandoStandbyId(null)
    }
  }

  const retirarDeEscalafon = async (posicionId: string, nombreJugador: string) => {
    if (!confirm(`¿Retirar a ${nombreJugador} del escalafón de esta temporada? Úsalo cuando quedó anotado en la categoría o género equivocado — su historial de partidos no se toca. Después corrígele la categoría/género en la pestaña Jugadores y vuelve a anotarlo (o pídele que se anote él mismo).`)) return

    setRetirandoPosicionId(posicionId)
    setSorteoMsg('')
    try {
      const res = await fetch('/api/admin/retirar-de-escalafon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ posicionId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al retirar')

      setSorteoMsg(`✅ ${data.nombre} fue retirado del escalafón de esta temporada.`)
      fetchTemporadaYLadder()
    } catch (err: any) {
      setSorteoMsg('❌ ' + err.message)
    } finally {
      setRetirandoPosicionId(null)
    }
  }

  const confirmarSorteoManual = async () => {
    if (!temporadaActiva) return
    const jugadoresAnotados = Object.values(ladderPreview).flat()

    const faltantes = jugadoresAnotados.filter((p: any) => !posicionesManualInput[p.jugador_id]?.trim())
    if (faltantes.length > 0) {
      setSorteoMsg(`❌ Falta ponerle posición a ${faltantes.length} jugador(es) — completa todos antes de confirmar.`)
      return
    }

    const asignaciones = jugadoresAnotados.map((p: any) => ({
      jugadorId: p.jugador_id,
      posicion: Number(posicionesManualInput[p.jugador_id]),
    }))

    if (!confirm('¿Confirmar el sorteo manual con estas posiciones? Esta acción no se puede repetir ni deshacer.')) return

    setGuardandoSorteoManual(true)
    setSorteoMsg('')
    try {
      const res = await fetch('/api/admin/sorteo-manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporadaId: temporadaActiva.id, asignaciones }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')

      setSorteoMsg(`✅ Sorteo manual confirmado — ${data.count} jugadores ubicados en el escalafón.`)
      setModoSorteoManual(false)
      setPosicionesManualInput({})
      fetchTemporadaYLadder()
    } catch (err: any) {
      setSorteoMsg('❌ ' + err.message)
    } finally {
      setGuardandoSorteoManual(false)
    }
  }

  const realizarSorteo = async () => {
    if (!temporadaActiva) return
    if (temporadaActiva.sorteo_realizado) {
      setSorteoMsg('❌ El sorteo de esta temporada ya se realizó y no puede repetirse.')
      return
    }

    if (!confirm('¿Realizar el sorteo aleatorio de posiciones entre los jugadores que ya se anotaron a esta temporada? Esta acción no se puede repetir.')) return

    setSorteando(true)
    setSorteoMsg('')

    try {
      const res = await fetch('/api/admin/realizar-sorteo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ temporadaId: temporadaActiva.id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al sortear')

      setSorteoMsg(`✅ Sorteo realizado — ${data.count} jugadores ubicados en el escalafón.`)
      fetchTemporadaYLadder()
    } catch (err: any) {
      setSorteoMsg('❌ ' + err.message)
    } finally {
      setSorteando(false)
    }
  }

  useEffect(() => {
    if (activeSection === 'players') {
      fetchPlayers()
    }
  }, [activeSection])

  const fetchPlayers = async () => {
    setLoading(true)
    // Correo, teléfono, verificación... ya no se leen con la clave anónima.
    const res = await fetch('/api/admin/jugadores').catch(() => null)
    const data = res?.ok ? await res.json() : null
    if (data?.ok) setPlayers(data.jugadores)
    await fetchInscritosTempActiva()
    setLoading(false)
  }

  // Solo para el badge "Escalafón" de la pestaña Jugadores — no confundir con
  // fetchTemporadaYLadder, que trae el detalle completo (posiciones, stats) para la pestaña Escalafón.
  const fetchInscritosTempActiva = async () => {
    const { data: temporada } = await supabase
      .from('temporadas')
      .select('id, nombre')
      .eq('estado', 'activa')
      .maybeSingle()

    if (!temporada) {
      setNombreTempActivaParaBadge(null)
      setInscritosTempActivaIds(new Set())
      return
    }
    setNombreTempActivaParaBadge(temporada.nombre)

    const { data: inscritos } = await supabase
      .from('ladder_posiciones')
      .select('jugador_id')
      .eq('temporada_id', temporada.id)
    setInscritosTempActivaIds(new Set((inscritos || []).map((i: any) => i.jugador_id)))
  }

  const [verificando, setVerificando] = useState<string | null>(null)
  const [verificandoCorreo, setVerificandoCorreo] = useState<string | null>(null)

  const verificarCorreoManual = async (jugadorId: string) => {
    if (!confirm('¿Marcar el correo de este jugador como verificado? Úsalo solo si estás seguro de que el correo es correcto.')) return
    setVerificandoCorreo(jugadorId)
    try {
      const res = await fetch('/api/admin/verificar-correo-manual', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al verificar el correo')
      fetchPlayers()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setVerificandoCorreo(null)
    }
  }

  const verificarJugador = async (jugadorId: string, estado: string) => {
    setVerificando(jugadorId)
    try {
      const res = await fetch('/api/admin/verificar-jugador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId, estado }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al actualizar')
      fetchPlayers()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setVerificando(null)
    }
  }

  // Invitado (no socio): sin habilitar solo juega torneos; habilitado entra a escalera, retos y reservas.
  const habilitarInvitado = async (jugadorId: string, habilitar: boolean) => {
    if (!confirm(habilitar
      ? '¿Habilitar a este invitado para la escalera, los retos y las reservas?'
      : '¿Quitarle la habilitación? Solo podrá jugar los torneos a los que lo invite el club.')) return
    setVerificando(jugadorId)
    try {
      const res = await fetch('/api/admin/habilitar-invitado', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId, habilitar }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al actualizar')
      fetchPlayers()
    } catch (err: any) {
      alert('❌ ' + err.message)
    } finally {
      setVerificando(null)
    }
  }

  const deletePlayer = async (id: string) => {
    if (!confirm('¿Seguro que quieres eliminar este jugador?')) return
    try {
      const res = await fetch('/api/admin/delete-jugador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId: id }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al eliminar')
      fetchPlayers()
    } catch (err: any) {
      alert('❌ ' + err.message)
    }
  }

  const abrirEdicionJugador = (jugador: any) => {
    setEditandoJugadorId(jugador.id)
    setEditJugadorForm({
      nombre: jugador.nombre || '',
      email: jugador.email || '',
      telefono: jugador.telefono || '',
      categoria: jugador.categoria || '',
      genero: jugador.genero || '',
      numeroAccion: jugador.numero_accion || '',
      activo: jugador.activo !== false,
      esRepresentante: !!jugador.es_representante,
      // Categoría oficial de torneo (la que usa la Copa); '' = sin certificar.
      categoriaTorneo: jugador.categoria_torneo || '',
      categoriaTorneoAntes: jugador.categoria_torneo || '',
    })
    setEditJugadorMsg('')
  }

  const guardarEdicionJugador = async () => {
    if (!editandoJugadorId) return
    if (!editJugadorForm.nombre?.trim() || !editJugadorForm.email?.trim()) {
      setEditJugadorMsg('❌ Nombre y email son obligatorios')
      return
    }

    setGuardandoJugador(true)
    setEditJugadorMsg('')
    try {
      const { categoriaTorneo, categoriaTorneoAntes, ...datosJugador } = editJugadorForm
      const res = await fetch('/api/admin/editar-jugador', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jugadorId: editandoJugadorId, ...datosJugador }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al guardar')

      // La categoría de torneo va por su propio endpoint: recalcula sus
      // inscripciones de la Copa (pueden confirmarse o volver a pendiente).
      if (!editJugadorForm.esRepresentante && categoriaTorneo !== categoriaTorneoAntes) {
        const rc = await fetch('/api/admin/torneo/categoria-jugador', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jugadorId: editandoJugadorId, categoria: categoriaTorneo || null }),
        })
        const dc = await rc.json()
        if (!rc.ok) throw new Error('Se guardaron los datos, pero no la categoría de torneo: ' + (dc.error || 'error'))
      }

      setEditandoJugadorId(null)
      fetchPlayers()
    } catch (err: any) {
      setEditJugadorMsg('❌ ' + err.message)
    } finally {
      setGuardandoJugador(false)
    }
  }

  const totalRepresentantes = players.filter((p) => p.es_representante).length
  const filteredPlayers = players.filter(p => {
    if (!!p.es_representante !== (filterTipoCuenta === 'representantes')) return false
    const matchCat = filterCategoria ? p.categoria === filterCategoria : true
    const matchGen = filterGenero ? p.genero === filterGenero : true
    const inscrito = inscritosTempActivaIds.has(p.id)
    const matchInscripcion =
      filterInscripcion === 'inscritos' ? inscrito :
      filterInscripcion === 'no_inscritos' ? !inscrito :
      true
    return matchCat && matchGen && matchInscripcion
  })

  const esAdminLimitado = session?.role === 'admin' && session?.nivel === 'pagos'

  const menuItemsCompletos = [
    { id: 'dashboard', icon: '📊', label: 'Dashboard' },
    { id: 'players', icon: '👥', label: 'Jugadores' },
    { id: 'challenges', icon: '⚔️', label: 'Desafíos' },
    { id: 'results', icon: '🏆', label: 'Resultados' },
    { id: 'ladder', icon: '🎾', label: 'Escalafón' },
    { id: 'permisos', icon: '🩹', label: 'Permisos médicos' },
    { id: 'reservas', icon: '📅', label: 'Reservas' },
    { id: 'galeria', icon: '🖼️', label: 'Galería' },
    { id: 'payments', icon: '💳', label: 'Pagos' },
    { id: 'torneo', icon: '🎄', label: 'Torneo' },
  ]

  const menuItems = esAdminLimitado
    ? menuItemsCompletos.filter((m) => m.id === 'players' || m.id === 'payments' || m.id === 'torneo')
    : menuItemsCompletos

  const categoriaLabel = (value: string) => CATEGORIAS.find(c => c.value === value)?.label || value

  // El admin escribe solo dígitos (como si tecleara centavos, ej: "150000" -> Bs. 1.500,00)
  // y esto lo muestra formateado con punto de miles y coma decimal.
  const formatearMontoDesdeCentavos = (digitos: string) => {
    const num = parseInt(digitos || '0', 10)
    return (num / 100).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  }
  const montoNumerico = (digitos: string) => parseInt(digitos || '0', 10) / 100
  const generoLabel = (value: string) => GENEROS.find(g => g.value === value)?.label || value

  const getCategoriaColor = (cat: string) => {
    const colors: any = {
      sexta_novatos: '#8B4513',
      sexta: 'var(--color-court)',
      quinta: '#C0C0C0',
      cuarta: 'var(--color-ball)'
    }
    return colors[cat] || '#666'
  }

  const FotoResultadoControl = ({ r }: { r: any }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
      {r.foto_url && (
        <img
          src={r.foto_url}
          alt="Foto del partido"
          style={{ width: '40px', height: '40px', objectFit: 'cover', borderRadius: '6px', border: '1px solid #ddd' }}
        />
      )}
      <label style={{
        fontSize: '11px', color: 'var(--color-court)', fontWeight: 'bold', cursor: 'pointer',
        border: '1px solid var(--color-court)', borderRadius: '6px', padding: '4px 8px', whiteSpace: 'nowrap',
      }}>
        {subiendoFotoResultadoId === r.id ? '⏳...' : r.foto_url ? '📷 Cambiar' : '📷 Agregar'}
        <input
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          disabled={subiendoFotoResultadoId === r.id}
          onChange={(e) => {
            const file = e.target.files?.[0]
            if (file) subirFotoResultadoAdmin(r.id, file)
            e.target.value = ''
          }}
        />
      </label>
    </div>
  )

  if (checkingSession) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }} className="loading-row">
        <span className="spinner" /> Cargando…
      </div>
    )
  }

  if (!session || session.role !== 'admin') {
    return (
      <div className="court-bg" style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '20px', textAlign: 'center' }}>
        <p style={{ color: 'var(--color-chalk)', fontSize: '18px', marginBottom: '16px' }}>🔒 Acceso restringido — necesitas iniciar sesión como administrador.</p>
        <a href="/login" style={{ color: 'var(--color-ball)', fontWeight: 'bold' }}>Iniciar sesión</a>
      </div>
    )
  }

  return (
    <div className="admin-shell" style={{ fontFamily: 'var(--font-body)' }}>

      {/* SIDEBAR */}
      <div className="admin-sidebar court-bg" style={{
        padding: '20px 0',
        display: 'flex',
        flexDirection: 'column'
      }}>
        <div className="admin-sidebar-header" style={{ textAlign: 'center', padding: '20px', borderBottom: '1px solid rgba(255,255,255,0.2)' }}>
          <img src="/logo-hgv.png" alt="Escudo HGV" style={{ width: '62px', height: '62px', objectFit: 'contain', margin: '0 auto', display: 'block' }} />
          <div style={{ fontFamily: 'var(--font-display)', fontWeight: 900, color: 'var(--color-chalk)', fontSize: '15px', marginTop: '8px' }}>HGV Tennis</div>
          <div style={{ color: 'rgba(255,255,255,0.6)', fontSize: '12px' }}>
            Panel Admin{esAdminLimitado ? ' — Pagos' : ''}
          </div>
        </div>

        <nav className="admin-nav" style={{ marginTop: '20px', flex: 1 }}>
          {menuItems.map(item => (
            <button
              key={item.id}
              data-active={activeSection === item.id}
              onClick={() => setActiveSection(item.id)}
              style={{
                width: '100%',
                padding: '14px 20px',
                background: activeSection === item.id ? 'rgba(255,255,255,0.2)' : 'transparent',
                border: 'none',
                color: 'var(--color-chalk)',
                textAlign: 'left',
                cursor: 'pointer',
                fontSize: '15px',
                borderLeft: activeSection === item.id ? '4px solid var(--color-ball)' : '4px solid transparent',
                display: 'flex',
                alignItems: 'center',
                gap: '10px'
              }}
            >
              {item.icon} {item.label}
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-footer" style={{ padding: '20px', borderTop: '1px solid rgba(255,255,255,0.2)' }}>
          <a href="/" style={{ color: 'var(--color-chalk)', fontSize: '14px', fontWeight: 600, textDecoration: 'none' }}>
            🎾 Volver al inicio
          </a>
        </div>
      </div>

      {/* CONTENIDO PRINCIPAL */}
      <div className="admin-content" style={{ background: '#f5f5f5', overflow: 'auto' }}>

        {/* HEADER */}
        <div style={{
          background: 'var(--color-chalk)',
          padding: '20px 30px',
          borderBottom: '1px solid #ddd',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
        }}>
          <h1 style={{ margin: 0, color: 'var(--color-ink)', fontSize: '24px' }}>
            {menuItems.find(m => m.id === activeSection)?.icon}{' '}
            {menuItems.find(m => m.id === activeSection)?.label}
          </h1>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <span style={{ color: '#6b6b6b', fontSize: '14px' }}>
              🕐 {new Date().toLocaleDateString('es-ES', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Caracas' })}
            </span>
            <a href="/" style={{
              color: 'var(--color-court)', fontSize: '14px', fontWeight: 700, textDecoration: 'none',
              border: '1px solid var(--color-court)', borderRadius: '6px', padding: '6px 14px', whiteSpace: 'nowrap',
            }}>
              🎾 Volver al inicio
            </a>
          </div>
        </div>

        <div className="admin-content-inner" style={{ padding: '30px' }}>

          {/* DASHBOARD */}
          {activeSection === 'dashboard' && (
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '20px', marginBottom: '30px' }}>
                {[
                  { icon: '👥', label: 'Jugadores', value: loadingDash ? '…' : dashStats.jugadores, color: 'var(--color-ink)' },
                  { icon: '⚔️', label: 'Desafíos Activos', value: loadingDash ? '…' : dashStats.desafiosActivos, color: '#e67e22' },
                  { icon: '🏆', label: 'Partidos Jugados', value: loadingDash ? '…' : dashStats.partidosJugados, color: '#3498db' },
                  { icon: '📅', label: 'Este Mes', value: loadingDash ? '…' : dashStats.esteMes, color: '#9b59b6' },
                ].map((card, i) => (
                  <div key={i} style={{
                    background: 'var(--color-chalk)',
                    borderRadius: '12px',
                    padding: '24px',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                    borderTop: `4px solid ${card.color}`
                  }}>
                    <div style={{ fontSize: '32px' }}>{card.icon}</div>
                    <div style={{ fontFamily: 'var(--font-mono)', fontSize: '28px', fontWeight: 'bold', color: card.color, margin: '8px 0' }}>{card.value}</div>
                    <div style={{ color: '#6b6b6b', fontSize: '14px' }}>{card.label}</div>
                  </div>
                ))}
              </div>
              <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', marginBottom: '30px' }}>
                <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>📢 Anuncio del club</h3>
                <p style={{ color: '#6b6b6b', fontSize: '13px', margin: '0 0 16px 0' }}>
                  Se muestra como banner en la página de inicio cuando está activo.
                </p>
                <div style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>Título</label>
                  <input
                    type="text"
                    value={anuncioTitulo}
                    onChange={(e) => setAnuncioTitulo(e.target.value)}
                    placeholder="Ej: Torneo de aniversario — 15 de agosto"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', boxSizing: 'border-box' }}
                  />
                </div>
                <div style={{ marginBottom: '14px' }}>
                  <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>Descripción (opcional)</label>
                  <textarea
                    value={anuncioDescripcion}
                    onChange={(e) => setAnuncioDescripcion(e.target.value)}
                    placeholder="Ej: Inscríbete antes del 10 de agosto en la recepción del club."
                    rows={2}
                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #ddd', fontSize: '14px', boxSizing: 'border-box', fontFamily: 'inherit', resize: 'vertical' }}
                  />
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#333', marginBottom: '14px', cursor: 'pointer' }}>
                  <input type="checkbox" checked={anuncioActivo} onChange={(e) => setAnuncioActivo(e.target.checked)} />
                  Mostrar este anuncio en la página de inicio
                </label>
                <button
                  onClick={guardarAnuncio}
                  disabled={guardandoAnuncio}
                  style={{
                    background: guardandoAnuncio ? '#ccc' : 'var(--color-court)', color: 'white', border: 'none',
                    padding: '10px 20px', borderRadius: '8px', cursor: guardandoAnuncio ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 'bold'
                  }}
                >
                  {guardandoAnuncio ? 'Guardando...' : '✅ Guardar anuncio'}
                </button>
                {anuncioMsg && (
                  <div style={{
                    marginTop: '12px', padding: '10px', borderRadius: '8px', fontSize: '13px',
                    background: anuncioMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                    color: anuncioMsg.includes('✅') ? '#155724' : '#721c24',
                  }}>
                    {anuncioMsg}
                  </div>
                )}
              </div>
              {session?.role === 'admin' && !esAdminLimitado && <MantenimientoAdmin />}
              {!esAdminLimitado && <PatrocinantesAdmin />}
              <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>👋 Bienvenido al Panel de Administración</h3>
                <p style={{ color: '#666' }}>Desde aquí puedes gestionar jugadores, desafíos, resultados y el escalafón del club.</p>
                <button
                  onClick={() => setActiveSection('players')}
                  style={{
                    background: 'var(--color-court)', color: 'var(--color-chalk)', border: 'none',
                    padding: '10px 20px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px'
                  }}
                >
                  👥 Ver Jugadores
                </button>
              </div>
            </div>
          )}

          {/* JUGADORES */}
          {activeSection === 'players' && (
            <div>
              {/* Filtros */}
              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap'
              }}>
                <span style={{ fontWeight: 'bold', color: '#333' }}>🔍 Filtrar:</span>

                <select
                  value={filterTipoCuenta}
                  onChange={(e) => setFilterTipoCuenta(e.target.value as 'jugadores' | 'representantes')}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', fontWeight: 'bold' }}
                >
                  <option value="jugadores">🎾 Jugadores</option>
                  <option value="representantes">👨‍👧 Representantes ({totalRepresentantes})</option>
                </select>

                <select
                  value={filterGenero}
                  onChange={(e) => setFilterGenero(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                >
                  <option value="">👥 Todos los géneros</option>
                  {GENEROS.map(g => (
                    <option key={g.value} value={g.value}>{g.label}</option>
                  ))}
                </select>

                <select
                  value={filterCategoria}
                  onChange={(e) => setFilterCategoria(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                >
                  <option value="">🏆 Todas las categorías</option>
                  {CATEGORIAS.map(c => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>

                <select
                  value={filterInscripcion}
                  onChange={(e) => setFilterInscripcion(e.target.value as 'todos' | 'inscritos' | 'no_inscritos')}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                >
                  <option value="todos">🎾 Todos</option>
                  <option value="inscritos">🎾 Inscritos</option>
                  <option value="no_inscritos">No inscritos</option>
                </select>

                <button
                  onClick={fetchPlayers}
                  style={{
                    background: 'var(--color-court)', color: 'var(--color-chalk)', border: 'none',
                    padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px'
                  }}
                >
                  🔄 Actualizar
                </button>

                <span style={{ marginLeft: 'auto', color: '#6b6b6b', fontSize: '14px' }}>
                  Total: <strong>{filteredPlayers.length}</strong> {filterTipoCuenta === 'representantes' ? 'representantes' : 'jugadores'}
                </span>
              </div>

              {/* Tabla */}
              {loading ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando jugadores...</div>
              ) : (
                <div className="table-scroll" style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>#</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>👤 Nombre</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>📧 Email</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>📱 Teléfono</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>🎫 Acción</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>👥 Género</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>🏆 Categoría</th>
                        <th style={{ padding: '14px 16px', textAlign: 'center' }}>🎾 Escalafón</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>🪪 Membresía</th>
                        <th style={{ padding: '14px 16px', textAlign: 'center' }}>🖼️ Carné</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>📅 Registro</th>
                        <th style={{ padding: '14px 16px', textAlign: 'center' }}>⚙️ Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPlayers.length === 0 ? (
                        <tr>
                          <td colSpan={12} style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }}>
                            {filterTipoCuenta === 'representantes' ? 'No hay representantes registrados' : '😔 No hay jugadores registrados aún'}
                          </td>
                        </tr>
                      ) : (
                        filteredPlayers.map((player, index) => (
                          <Fragment key={player.id}>
                          <tr style={{
                            borderBottom: '1px solid #f0f0f0',
                            background: index % 2 === 0 ? 'var(--color-chalk)' : '#fafafa'
                          }}>
                            <td style={{ padding: '12px 16px', color: '#6b6b6b', fontSize: '14px' }}>{index + 1}</td>
                            <td
                              onClick={() => abrirTrayectoria(player.id)}
                              style={{ padding: '12px 16px', fontWeight: '600', color: '#333', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: '3px' }}
                              title="Ver trayectoria"
                            >
                              {player.nombre}
                              {player.hijos?.length > 0 && (
                                <div style={{ fontSize: '12px', fontWeight: 'normal', color: '#5b6b2a', marginTop: '3px', textDecoration: 'none' }}>
                                  👧 Representa a: {player.hijos.map((h: any) => h.nombre).join(', ')}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '12px 16px', color: '#555', fontSize: '14px' }}>
                              {player.email}
                              <div style={{ marginTop: '4px' }}>
                                {player.email_verificado ? (
                                  <span style={{ color: '#28a745', fontWeight: 'bold', fontSize: '11px' }}>✅ Correo verificado</span>
                                ) : (
                                  <>
                                    <span style={{ color: '#e67e22', fontWeight: 'bold', fontSize: '11px' }}>✉️ Sin verificar</span>
                                    <button
                                      onClick={() => verificarCorreoManual(player.id)}
                                      disabled={verificandoCorreo === player.id}
                                      title="Para cuando el jugador escribió mal su correo y no puede recibir el enlace de verificación"
                                      style={{ display: 'block', marginTop: '2px', background: 'none', border: '1px solid #e67e22', color: '#e67e22', padding: '2px 6px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px' }}
                                    >
                                      {verificandoCorreo === player.id ? 'Verificando…' : 'Verificar correo manualmente'}
                                    </button>
                                  </>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '12px 16px', color: '#555', fontSize: '14px' }}>{player.telefono}</td>
                            <td style={{ padding: '12px 16px', color: '#555', fontSize: '14px' }}>
                              {player.es_invitado ? (
                                <div>
                                  <span style={{ fontSize: '11px', fontWeight: 'bold', color: '#5b2a86', background: '#efe3ff', padding: '2px 8px', borderRadius: '8px' }}>
                                    Invitado{player.invitado_habilitado_at ? ' · habilitado' : ''}
                                  </span>
                                  <div style={{ fontSize: '12px', color: '#5b2a86', marginTop: '4px' }}>
                                    {player.invitado_por
                                      ? <>Invitado por <strong>{player.invitado_por.nombre}</strong>{player.invitado_por.categoria ? ` · ${player.invitado_por.categoria}` : ''}{player.invitado_por.estado !== 'aceptada' ? ` (${ETIQUETA_ESTADO_INVITACION[player.invitado_por.estado] || player.invitado_por.estado})` : ''}</>
                                      : <span style={{ color: '#999' }}>Sin invitación en el torneo</span>}
                                  </div>
                                  <button
                                    onClick={() => habilitarInvitado(player.id, !player.invitado_habilitado_at)}
                                    disabled={verificando === player.id}
                                    title="Habilitado: puede entrar a la escalera, retar y reservar. Sin habilitar: solo torneos a los que lo invite el club."
                                    style={{ display: 'block', marginTop: '4px', background: 'none', border: '1px solid #5b2a86', color: '#5b2a86', padding: '2px 6px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px' }}
                                  >
                                    {player.invitado_habilitado_at ? 'Quitar habilitación' : 'Habilitar escalera y reservas'}
                                  </button>
                                </div>
                              ) : (player.numero_accion || '—')}
                              {player.es_prueba && (
                                <span style={{ display: 'inline-block', marginLeft: '6px', fontSize: '11px', fontWeight: 'bold', color: '#7a5d00', background: '#fff3c4', padding: '2px 8px', borderRadius: '8px' }}>
                                  Prueba
                                </span>
                              )}
                              {player.numero_accion_coincide === false && (
                                <span
                                  title={`La IA leyó "${player.numero_accion_ocr}" en el carné, pero el jugador escribió "${player.numero_accion}" — revisa la foto antes de verificarlo.`}
                                  style={{ marginLeft: '6px', fontSize: '11px', fontWeight: 'bold', color: '#c0392b', background: '#fee2e2', padding: '2px 6px', borderRadius: '8px', cursor: 'help' }}
                                >
                                  ⚠️ no coincide
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              {player.es_representante ? <span style={{ color: '#9ca3af' }}>—</span> : <span style={{
                                background: player.genero === 'caballeros' ? '#dbeafe' : '#fce7f3',
                                color: player.genero === 'caballeros' ? '#1e40af' : '#9d174d',
                                padding: '4px 10px',
                                borderRadius: '20px',
                                fontSize: '13px',
                                fontWeight: '600'
                              }}>
                                {player.genero === 'caballeros' ? '♂️' : '♀️'} {generoLabel(player.genero)}
                              </span>}
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              {player.es_representante ? (
                                <span style={{ background: '#eef3d6', color: '#4d5a12', padding: '4px 10px', borderRadius: '20px', fontSize: '13px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                  👨‍👧 Representante
                                </span>
                              ) : <span style={{
                                background: getCategoriaColor(player.categoria),
                                color: 'var(--color-chalk)',
                                padding: '4px 10px',
                                borderRadius: '20px',
                                fontSize: '13px',
                                fontWeight: '600'
                              }}>
                                {categoriaLabel(player.categoria)}
                              </span>}
                              {/* La Copa usa la categoría oficial de torneo, que puede ser otra: si lo es, se avisa aquí. */}
                              {!player.es_representante && player.categoria_torneo && player.categoria_torneo !== player.categoria && (
                                <div title="Categoría oficial de torneo (la que usa la Copa para decidir en qué categorías puede jugar). Se cambia con Editar → 🎄 Categoría de torneo." style={{ marginTop: '6px', fontSize: '11px', fontWeight: 'bold', color: '#8a5a00', background: '#fff4d6', padding: '2px 8px', borderRadius: '8px', display: 'inline-block', whiteSpace: 'nowrap' }}>
                                  🎄 Torneo: {categoriaLabel(player.categoria_torneo)}
                                </div>
                              )}
                            </td>
                            <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                              {!nombreTempActivaParaBadge ? (
                                <span style={{ color: '#9ca3af', fontSize: '12px' }} title="No hay temporada activa">—</span>
                              ) : inscritosTempActivaIds.has(player.id) ? (
                                <span
                                  title={`Inscrito en "${nombreTempActivaParaBadge}"`}
                                  style={{ background: '#d1fae5', color: '#065f46', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 600 }}
                                >
                                  🎾 Inscrito
                                </span>
                              ) : (
                                <span
                                  title={`No está anotado en "${nombreTempActivaParaBadge}" — es un usuario del sistema (ej. para Reservas) que no participa en el escalafón de esta temporada`}
                                  style={{ background: '#f3f4f6', color: '#6b7280', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: 600 }}
                                >
                                  No inscrito
                                </span>
                              )}
                            </td>
                            <td style={{ padding: '12px 16px' }}>
                              {player.estado_verificacion === 'verificado' ? (
                                <span style={{ color: '#28a745', fontWeight: 'bold', fontSize: '13px' }}>✅ Verificado</span>
                              ) : player.estado_verificacion === 'no_permitido' ? (
                                <span style={{ color: '#dc2626', fontWeight: 'bold', fontSize: '13px' }}>🚫 No permitido</span>
                              ) : (
                                <span style={{ color: '#e67e22', fontWeight: 'bold', fontSize: '13px' }}>⏳ Pendiente</span>
                              )}
                              <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
                                {player.estado_verificacion !== 'verificado' && (
                                  <button
                                    onClick={() => verificarJugador(player.id, 'verificado')}
                                    disabled={verificando === player.id}
                                    style={{ background: '#d4edda', color: '#155724', border: 'none', padding: '3px 8px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px' }}
                                  >
                                    Verificar
                                  </button>
                                )}
                                {player.estado_verificacion !== 'no_permitido' && (
                                  <button
                                    onClick={() => verificarJugador(player.id, 'no_permitido')}
                                    disabled={verificando === player.id}
                                    style={{ background: '#fee2e2', color: '#dc2626', border: 'none', padding: '3px 8px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px' }}
                                  >
                                    No permitir
                                  </button>
                                )}
                                {player.estado_verificacion && player.estado_verificacion !== 'pendiente' && (
                                  <button
                                    onClick={() => verificarJugador(player.id, 'pendiente')}
                                    disabled={verificando === player.id}
                                    style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '3px 8px', borderRadius: '5px', cursor: 'pointer', fontSize: '11px' }}
                                  >
                                    Reiniciar
                                  </button>
                                )}
                              </div>
                            </td>
                            <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                              {player.foto_carnet_url ? (
                                <img
                                  src={player.foto_carnet_url}
                                  alt="Carné de socio"
                                  onClick={() => setCarnetAmpliado(player.foto_carnet_url)}
                                  style={{ width: '44px', height: '32px', objectFit: 'cover', borderRadius: '4px', cursor: 'zoom-in', border: '1px solid #ddd' }}
                                />
                              ) : (
                                <span style={{ color: '#bbb', fontSize: '12px' }}>—</span>
                              )}
                            </td>
                            <td style={{ padding: '12px 16px', color: '#6b6b6b', fontSize: '13px' }}>
                              {player.created_at ? new Date(player.created_at).toLocaleDateString('es-ES', { timeZone: 'America/Caracas' }) : '—'}
                            </td>
                            <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                              <button
                                onClick={() => abrirEdicionJugador(player)}
                                style={{
                                  background: '#dbeafe', color: '#1e40af', border: 'none',
                                  padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', marginRight: '6px'
                                }}
                              >
                                ✏️ Editar
                              </button>
                              <button
                                onClick={() => deletePlayer(player.id)}
                                style={{
                                  background: '#fee2e2', color: '#dc2626', border: 'none',
                                  padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px'
                                }}
                              >
                                🗑️ Eliminar
                              </button>
                            </td>
                          </tr>
                          {editandoJugadorId === player.id && (
                            <tr>
                              <td colSpan={10} style={{ padding: '16px', background: '#f8f9fa' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Nombre</label>
                                    <input
                                      type="text"
                                      value={editJugadorForm.nombre}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, nombre: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Email</label>
                                    <input
                                      type="email"
                                      value={editJugadorForm.email}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, email: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Teléfono</label>
                                    <input
                                      type="text"
                                      value={editJugadorForm.telefono}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, telefono: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Número de acción</label>
                                    <input
                                      type="text"
                                      value={editJugadorForm.numeroAccion}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, numeroAccion: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    />
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Tipo de cuenta</label>
                                    <select
                                      value={editJugadorForm.esRepresentante ? 'representante' : 'jugador'}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, esRepresentante: e.target.value === 'representante' })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    >
                                      <option value="jugador">🎾 Jugador</option>
                                      <option value="representante">👨‍👧 Representante (no juega)</option>
                                    </select>
                                  </div>
                                  {!editJugadorForm.esRepresentante && <>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Género</label>
                                    <select
                                      value={editJugadorForm.genero}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, genero: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    >
                                      <option value="">-- Elige --</option>
                                      {GENEROS.map(g => <option key={g.value} value={g.value}>{g.label}</option>)}
                                    </select>
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Categoría</label>
                                    <select
                                      value={editJugadorForm.categoria}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, categoria: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    >
                                      <option value="">-- Elige --</option>
                                      {CATEGORIAS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                                    </select>
                                  </div>
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }} title="La que usa la Copa para decidir en qué categorías puede jugar. Normalmente igual a la de la escalera.">🎄 Categoría de torneo</label>
                                    <select
                                      value={editJugadorForm.categoriaTorneo}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, categoriaTorneo: e.target.value })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    >
                                      <option value="">Sin certificar</option>
                                      {CATEGORIAS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                                    </select>
                                  </div>
                                  </>}
                                  <div>
                                    <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Activo</label>
                                    <select
                                      value={editJugadorForm.activo ? 'si' : 'no'}
                                      onChange={(e) => setEditJugadorForm({ ...editJugadorForm, activo: e.target.value === 'si' })}
                                      style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                                    >
                                      <option value="si">Sí</option>
                                      <option value="no">No</option>
                                    </select>
                                  </div>
                                </div>
                                <div style={{ display: 'flex', gap: '8px' }}>
                                  <button
                                    onClick={guardarEdicionJugador}
                                    disabled={guardandoJugador}
                                    style={{ background: guardandoJugador ? '#ccc' : 'var(--color-court)', color: 'white', border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: guardandoJugador ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                                  >
                                    {guardandoJugador ? 'Guardando...' : '✅ Guardar cambios'}
                                  </button>
                                  <button
                                    onClick={() => setEditandoJugadorId(null)}
                                    style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px' }}
                                  >
                                    Cancelar
                                  </button>
                                </div>
                                {editJugadorMsg && (
                                  <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '6px', background: '#f8d7da', color: '#721c24', fontSize: '13px' }}>
                                    {editJugadorMsg}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                          </Fragment>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* DESAFÍOS */}
          {activeSection === 'challenges' && (
            <div>
              <div style={{
                background: cooldownPausadoActivo ? '#f8d7da' : 'var(--color-chalk)',
                border: cooldownPausadoActivo ? '2px solid #dc2626' : 'none',
                borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap'
              }}>
                <span style={{ fontWeight: 'bold', color: '#333' }}>
                  ⏸️ Cooldown de 5 días: {cooldownPausadoActivo ? '🔴 PAUSADO' : '🟢 Activo (comportamiento normal)'}
                </span>
                {cooldownPausadoActivo && cooldownPausadoInfo && (
                  <span style={{ fontSize: '13px', color: '#7f1d1d', fontWeight: 600 }}>
                    Pausado desde el {cooldownPausadoInfo.at ? formatearFechaCorta(cooldownPausadoInfo.at) : '—'}
                    {cooldownPausadoInfo.por ? ` por ${cooldownPausadoInfo.por}` : ''}
                  </span>
                )}
                <p style={{ margin: 0, fontSize: '13px', color: '#6b6b6b', flex: '1 1 260px' }}>
                  Al pausarlo, cualquier jugador puede retar sin importar si perdió recientemente o le rechazaron un reto. El resto de las reglas (rango, un reto activo, inscripción) sigue intacto. No se auto-reactiva.
                </p>
                <button
                  onClick={toggleCooldownPausado}
                  disabled={cargandoCooldownPausado || !temporadaActivaCooldownId}
                  style={{
                    background: cargandoCooldownPausado ? '#ccc' : (cooldownPausadoActivo ? '#16a34a' : '#dc2626'),
                    color: 'white', border: 'none', padding: '10px 20px', borderRadius: '8px',
                    cursor: cargandoCooldownPausado ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 'bold',
                  }}
                >
                  {cargandoCooldownPausado ? '⏳...' : cooldownPausadoActivo ? 'Reactivar cooldown' : 'Pausar cooldown'}
                </button>
              </div>

              <div style={{
                background: fuerzaMayorActivo ? '#fff3cd' : 'var(--color-chalk)',
                border: fuerzaMayorActivo ? '2px solid #e67e22' : 'none',
                borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap'
              }}>
                <span style={{ fontWeight: 'bold', color: '#333' }}>
                  ⚠️ Reagendamiento por fuerza mayor: {fuerzaMayorActivo ? '🟢 Activo hoy' : '🔴 Inactivo'}
                </span>
                <p style={{ margin: 0, fontSize: '13px', color: '#6b6b6b', flex: '1 1 260px' }}>
                  Al activarlo, los jugadores que tengan un partido programado HOY van a poder cambiarle la fecha/hora sin tocar a los jugadores. Se desactiva solo a medianoche.
                </p>
                <button
                  onClick={toggleFuerzaMayor}
                  disabled={cargandoFuerzaMayor}
                  style={{
                    background: cargandoFuerzaMayor ? '#ccc' : (fuerzaMayorActivo ? '#dc2626' : '#e67e22'),
                    color: 'white', border: 'none', padding: '10px 20px', borderRadius: '8px',
                    cursor: cargandoFuerzaMayor ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 'bold',
                  }}
                >
                  {cargandoFuerzaMayor ? '⏳...' : fuerzaMayorActivo ? 'Desactivar' : 'Activar para hoy'}
                </button>
              </div>

              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', overflow: 'hidden',
              }}>
                <button
                  onClick={() => setReporteRechazosAbierto(a => !a)}
                  style={{
                    width: '100%', background: 'transparent', border: 'none', cursor: 'pointer',
                    padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '10px',
                    fontSize: '15px', fontWeight: 'bold', color: '#333', textAlign: 'left',
                  }}
                >
                  <span style={{ transform: reporteRechazosAbierto ? 'rotate(90deg)' : 'none', transition: 'transform 0.15s' }}>▶</span>
                  📊 Rechazos y cancelaciones — temporada activa
                  {temporadaActivaRechazos && (
                    <span style={{ fontWeight: 'normal', fontSize: '13px', color: '#6b6b6b' }}>({temporadaActivaRechazos.nombre})</span>
                  )}
                </button>
                {reporteRechazosAbierto && (
                  <div style={{ padding: '0 20px 20px 20px' }}>
                    <p style={{ margin: '0 0 14px 0', fontSize: '13px', color: '#6b6b6b' }}>
                      <strong>Rechazos:</strong> retos que el jugador rechazó él mismo esta temporada — el primero es gratis, del segundo en adelante bajó 1 posición cada vez. <strong>Cancelados por admin:</strong> retos donde participó que un administrador canceló — es solo informativo, no cuenta contra él.
                    </p>
                    {loadingReporteRechazos ? (
                      <div style={{ textAlign: 'center', padding: '20px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando reporte...</div>
                    ) : !temporadaActivaRechazos ? (
                      <div style={{ textAlign: 'center', padding: '20px', color: '#6b6b6b' }}>😔 No hay una temporada activa.</div>
                    ) : reporteRechazos.length === 0 ? (
                      <div style={{ textAlign: 'center', padding: '20px', color: '#6b6b6b' }}>✅ Sin rechazos ni cancelaciones registrados esta temporada.</div>
                    ) : (
                      <div className="table-scroll">
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead>
                            <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                              <th style={{ padding: '10px 14px', textAlign: 'left' }}>Jugador</th>
                              <th style={{ padding: '10px 14px', textAlign: 'left' }}>Rechazos</th>
                              <th style={{ padding: '10px 14px', textAlign: 'left' }}>Cancelados por admin</th>
                            </tr>
                          </thead>
                          <tbody>
                            {reporteRechazos.map((f, index) => (
                              <tr key={f.id} style={{ borderBottom: '1px solid #f0f0f0', background: index % 2 === 0 ? 'var(--color-chalk)' : '#fafafa' }}>
                                <td style={{ padding: '10px 14px', fontWeight: '600', color: '#333' }}>{f.nombre}</td>
                                <td style={{ padding: '10px 14px', color: f.rechazos >= 1 ? '#721c24' : '#333' }}>{f.rechazos}</td>
                                <td style={{ padding: '10px 14px', color: '#555' }}>{f.cancelados}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap'
              }}>
                <span style={{ fontWeight: 'bold', color: '#333' }}>🔍 Filtrar por estado:</span>
                <select
                  value={filterEstado}
                  onChange={(e) => setFilterEstado(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                >
                  <option value="">Todos los estados</option>
                  <option value="pendiente">Pendiente</option>
                  <option value="aceptado">Aceptado</option>
                  <option value="jugado">Jugado</option>
                  <option value="rechazado">Rechazado</option>
                  <option value="cancelado">Cancelado</option>
                  <option value="no_presentado">No presentado</option>
                </select>
                <button
                  onClick={fetchRetos}
                  style={{ background: 'var(--color-court)', color: 'var(--color-chalk)', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px' }}
                >
                  🔄 Actualizar
                </button>
                <span style={{ marginLeft: 'auto', color: '#6b6b6b', fontSize: '14px' }}>
                  Total: <strong>{filteredRetos.length}</strong> desafíos
                </span>
              </div>

              {loadingRetos ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando desafíos...</div>
              ) : (
                <div className="table-scroll" style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                    <thead>
                      <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>⚔️ Retador</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>🆚 Retado</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>🏆 Categoría</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>📅 Fecha propuesta</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>🎾 Cancha</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>Estado</th>
                        <th style={{ padding: '14px 16px', textAlign: 'left' }}>Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRetos.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }}>
                            😔 No hay desafíos que coincidan con el filtro
                          </td>
                        </tr>
                      ) : (
                        filteredRetos.map((r, index) => {
                          const ec = estadoColor(r.estado)
                          return (
                            <tr key={r.id} style={{ borderBottom: '1px solid #f0f0f0', background: index % 2 === 0 ? 'var(--color-chalk)' : '#fafafa' }}>
                              <td style={{ padding: '12px 16px', fontWeight: '600', color: '#333' }}>{r.retador?.nombre || '—'}</td>
                              <td style={{ padding: '12px 16px', color: '#333' }}>{r.retado?.nombre || '—'}</td>
                              <td style={{ padding: '12px 16px', fontSize: '13px', color: '#555' }}>
                                {CATEGORIAS.find(c => c.value === r.retador?.categoria)?.label || '—'}
                                {' — '}
                                {GENEROS.find(g => g.value === r.retador?.genero)?.label || '—'}
                              </td>
                              <td style={{ padding: '12px 16px', fontSize: '13px', color: '#555' }}>
                                {r.fecha_propuesta ? new Date(r.fecha_propuesta).toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' }) : '—'}
                              </td>
                              <td style={{ padding: '12px 16px', fontSize: '13px', color: '#555' }}>
                                {r.cancha === 'FORANEA' ? (r.nombre_cancha_foranea || 'Foránea') : r.cancha === 'HGV1' ? 'HGV 1' : r.cancha === 'HGV2' ? 'HGV 2' : '—'}
                              </td>
                              <td style={{ padding: '12px 16px' }}>
                                <span style={{ background: ec.bg, color: ec.color, padding: '4px 10px', borderRadius: '20px', fontSize: '13px', fontWeight: '600' }}>
                                  {r.estado}
                                </span>
                                {r.estado === 'aceptado' && r.fecha_propuesta && new Date(r.fecha_propuesta) < new Date() && !retosConResultado.has(r.id) && (
                                  <div style={{ marginTop: '6px' }}>
                                    <span style={{ background: '#f8d7da', color: '#721c24', padding: '4px 10px', borderRadius: '20px', fontSize: '12px', fontWeight: '600', whiteSpace: 'nowrap' }}>
                                      ⚠️ resultado pendiente hace {diasDesdeEnCaracas(fechaISOEnCaracas(r.fecha_propuesta))}d
                                    </span>
                                  </div>
                                )}
                              </td>
                              <td style={{ padding: '12px 16px' }}>
                                {r.estado === 'aceptado' && r.fecha_propuesta && new Date() < new Date(r.fecha_propuesta) && (
                                  r.resultado_anticipado_autorizado ? (
                                    <span style={{ fontSize: '12px', color: '#28a745', fontWeight: 'bold' }}>✅ Autorizado</span>
                                  ) : (
                                    <button
                                      onClick={() => autorizarAnticipado(r.id)}
                                      style={{ background: '#e67e22', color: 'var(--color-chalk)', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold', marginRight: '6px', marginBottom: '4px' }}
                                    >
                                      Autorizar carga anticipada
                                    </button>
                                  )
                                )}
                                {['pendiente', 'aceptado'].includes(r.estado) && !r.escalera_express && (
                                  <button
                                    onClick={() => abrirReagendarModal(r)}
                                    style={{ background: '#e8f0fe', color: '#1c5fc4', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold', marginRight: '6px', marginBottom: '4px' }}
                                  >
                                    🗓️ Reagendar
                                  </button>
                                )}
                                {['pendiente', 'aceptado'].includes(r.estado) && (
                                  <button
                                    onClick={() => cancelarReto(r.id)}
                                    style={{ background: '#fee2e2', color: '#dc2626', border: 'none', padding: '6px 12px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold', marginRight: '6px', marginBottom: '4px' }}
                                  >
                                    Cancelar reto
                                  </button>
                                )}
                                {['rechazado', 'cancelado'].includes(r.estado) && (
                                  <button
                                    onClick={() => eliminarReto(r.id)}
                                    disabled={eliminandoReto === r.id}
                                    style={{
                                      background: eliminandoReto === r.id ? '#ccc' : '#fee2e2', color: '#dc2626', border: 'none',
                                      padding: '6px 12px', borderRadius: '6px', cursor: eliminandoReto === r.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold', marginRight: '6px', marginBottom: '4px'
                                    }}
                                  >
                                    {eliminandoReto === r.id ? 'Eliminando…' : '🗑️ Eliminar'}
                                  </button>
                                )}
                                {r.retado?.nombre && (
                                  <button
                                    onClick={() => reenviarNotificacionPrueba(r.id)}
                                    disabled={reenviandoNotifId === r.id}
                                    title="Reenvía el correo de 'te han retado' sin tocar el escalafón — útil para probar cambios al correo"
                                    style={{
                                      background: reenviandoNotifId === r.id ? '#ccc' : 'none', color: '#1c7ec4', border: '1px solid #1c7ec4',
                                      padding: '6px 12px', borderRadius: '6px', cursor: reenviandoNotifId === r.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold', marginBottom: '4px'
                                    }}
                                  >
                                    {reenviandoNotifId === r.id ? 'Enviando…' : '📧 Reenviar correo (prueba)'}
                                  </button>
                                )}
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* RESERVAS */}
          {activeSection === 'reservas' && (
            <div>
              {!esAdminLimitado && <BloqueosCancha />}
              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center', flexWrap: 'wrap'
              }}>
                <span style={{ fontWeight: 'bold', color: '#333' }}>📅 Ver reservas del día:</span>
                <input
                  type="date"
                  value={fechaReservas}
                  onChange={(e) => setFechaReservas(e.target.value)}
                  style={{ padding: '8px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                />
                <button
                  onClick={() => setFechaReservas(hoyEnCaracas())}
                  style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
                >
                  Hoy
                </button>
                <span style={{ marginLeft: 'auto', color: '#6b6b6b', fontSize: '14px' }}>
                  Total: <strong>{reservasDelDia.length + reservasCasualesDelDia.length}</strong> reservas
                </span>
              </div>

              {loadingReservas ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando reservas...</div>
              ) : reservasDelDia.length === 0 && reservasCasualesDelDia.length === 0 ? (
                <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '40px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  No hay nada programado para este día.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
                  {['HGV1', 'HGV2', 'FORANEA'].map((canchaId) => {
                    const partidos = reservasDelDia
                      .filter((r) => r.cancha === canchaId)
                      .map((r) => ({ tipo: 'escalera' as const, hora: r.fecha_propuesta, data: r }))
                    const casuales = canchaId === 'FORANEA' ? [] : reservasCasualesDelDia
                      .filter((r) => r.cancha === canchaId)
                      .map((r) => ({ tipo: 'casual' as const, hora: r.fecha_hora, data: r }))
                    const itemsCancha = [...partidos, ...casuales].sort((a, b) => a.hora < b.hora ? -1 : 1)
                    if (itemsCancha.length === 0) return null
                    const nombreCanchaGrupo = canchaId === 'FORANEA' ? 'Canchas foráneas' : canchaId === 'HGV1' ? 'Cancha HGV 1' : 'Cancha HGV 2'
                    return (
                      <div key={canchaId} style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                        <h4 style={{ color: 'var(--color-ink)', marginTop: 0 }}>🎾 {nombreCanchaGrupo}</h4>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                          {itemsCancha.map((item) => {
                            if (item.tipo === 'escalera') {
                              const r = item.data
                              const ec = estadoColor(r.estado)
                              return (
                                <div key={`reto-${r.id}`} style={{ borderTop: '1px solid #eee', paddingTop: '10px' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 'bold', color: 'var(--color-court)' }}>
                                      {new Date(r.fecha_propuesta).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' })}
                                    </span>
                                    <span style={{ display: 'flex', gap: '6px' }}>
                                      <span style={{ background: '#e0f2fe', color: '#075985', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600' }}>
                                        🎾 Escalera
                                      </span>
                                      <span style={{ background: ec.bg, color: ec.color, padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600' }}>
                                        {r.estado}
                                      </span>
                                    </span>
                                  </div>
                                  <p style={{ margin: '4px 0 0 0', fontSize: '14px', color: '#333' }}>
                                    {r.retador?.nombre || '—'} vs {r.retado?.nombre || '—'}
                                  </p>
                                  {canchaId === 'FORANEA' && r.nombre_cancha_foranea && (
                                    <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#6b6b6b' }}>{r.nombre_cancha_foranea}</p>
                                  )}
                                  <p style={{ margin: '2px 0 0 0', fontSize: '12px', color: '#6b6b6b' }}>
                                    {CATEGORIAS.find(c => c.value === r.retador?.categoria)?.label || '—'}
                                    {' — '}
                                    {GENEROS.find(g => g.value === r.retador?.genero)?.label || '—'}
                                  </p>
                                </div>
                              )
                            }
                            const res = item.data
                            const finReserva = new Date(new Date(res.fecha_hora).getTime() + (res.duracion_min || 60) * 60000)
                            return (
                              <div key={`reserva-${res.id}`} style={{ borderTop: '1px solid #eee', paddingTop: '10px' }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                  <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 'bold', color: 'var(--color-court)' }}>
                                    {new Date(res.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' })}
                                    {' – '}
                                    {finReserva.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' })}
                                  </span>
                                  <span style={{ display: 'flex', gap: '4px' }}>
                                    <span style={{
                                      background: res.tipo_juego === 'doble' ? '#fef3c7' : '#e0f2fe',
                                      color: res.tipo_juego === 'doble' ? '#92400e' : '#075985',
                                      padding: '3px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: '700',
                                    }}>
                                      {res.tipo_juego === 'doble' ? 'Dobles' : 'Single'}
                                    </span>
                                    <span style={{ background: '#fef3c7', color: '#92400e', padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '600' }}>
                                      📅 Reserva casual
                                    </span>
                                  </span>
                                </div>
                                <p style={{ margin: '4px 0 0 0', fontSize: '14px', color: '#333' }}>
                                  {res.jugadores?.nombre || 'Socio'}
                                </p>
                                <div style={{ marginTop: '4px' }}>
                                  <ConfirmacionReserva reserva={res} info={confirmacionesReservas[res.id]} onCambio={recargarReservas} />
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Historial de reservas */}
              <div style={{ marginTop: '30px' }}>
                <h3 style={{ color: 'var(--color-ink)' }}>📜 Historial de reservas</h3>
                <div style={{
                  background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                  marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                  display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap'
                }}>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Desde</label>
                    <input
                      type="date"
                      value={historialReservasDesde}
                      onChange={(e) => setHistorialReservasDesde(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Hasta</label>
                    <input
                      type="date"
                      value={historialReservasHasta}
                      onChange={(e) => setHistorialReservasHasta(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                    />
                  </div>
                  <button
                    onClick={() => fetchHistorialReservas()}
                    style={{ background: 'var(--color-court)', color: 'white', border: 'none', padding: '9px 18px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                  >
                    🔍 Buscar
                  </button>
                  <span style={{ marginLeft: 'auto', color: '#6b6b6b', fontSize: '13px' }}>
                    Total: <strong>{historialReservas.length}</strong>
                  </span>
                </div>

                {loadingHistorialReservas ? (
                  <div style={{ textAlign: 'center', padding: '30px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando...</div>
                ) : historialReservas.length === 0 ? (
                  <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '30px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                    No hay reservas en ese rango de fechas.
                  </div>
                ) : (
                  <div className="table-scroll" style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Jugador</th>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Cancha</th>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Modalidad</th>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Fecha</th>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Hora</th>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Estado</th>
                          <th style={{ padding: '10px 14px', textAlign: 'left' }}>Confirmación</th>
                        </tr>
                      </thead>
                      <tbody>
                        {historialReservas.map((r: any, i: number) => {
                          const yaPaso = new Date(r.fecha_hora).getTime() <= Date.now()
                          const noAsistio = r.estado === 'activa' && yaPaso
                          const estadoInfo = r.estado === 'usada'
                            ? { label: 'usada', bg: '#d1ecf1', color: '#0c5460' }
                            : r.estado === 'cancelada'
                            ? { label: 'cancelada', bg: '#f8d7da', color: '#721c24' }
                            : noAsistio
                            ? { label: 'no asistió', bg: '#fee2e2', color: '#c0392b' }
                            : { label: 'activa (pendiente)', bg: '#d4edda', color: '#155724' }
                          return (
                            <tr key={r.id} style={{ borderBottom: '1px solid #f0f0f0', background: i % 2 === 0 ? 'var(--color-chalk)' : '#fafafa' }}>
                              <td style={{ padding: '10px 14px', fontSize: '13px' }}>{r.jugadores?.nombre || '—'}</td>
                              <td style={{ padding: '10px 14px', fontSize: '13px' }}>{r.cancha === 'HGV1' ? 'HGV 1' : 'HGV 2'}</td>
                              <td style={{ padding: '10px 14px', fontSize: '13px' }}>{r.tipo_juego === 'doble' ? 'Dobles' : 'Single'}</td>
                              <td style={{ padding: '10px 14px', fontSize: '13px', color: '#555' }}>
                                {new Date(r.fecha_hora).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Caracas' })}
                              </td>
                              <td style={{ padding: '10px 14px', fontSize: '13px', color: '#555' }}>
                                {new Date(r.fecha_hora).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Caracas' })}
                              </td>
                              <td style={{ padding: '10px 14px' }}>
                                <span style={{
                                  fontSize: '12px', fontWeight: 'bold', padding: '2px 8px', borderRadius: '10px',
                                  background: estadoInfo.bg, color: estadoInfo.color,
                                }}>
                                  {estadoInfo.label}
                                </span>
                              </td>
                              <td style={{ padding: '10px 14px' }}>
                                <ConfirmacionReserva reserva={r} info={confirmacionesReservas[r.id]} onCambio={recargarReservas} />
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* Reporte: Uso de cancha (esporádicos vs. inscritos) */}
              <div style={{ marginTop: '30px' }} className="no-imprimir">
                <h3 style={{ color: 'var(--color-ink)' }}>📊 Uso de cancha — esporádicos vs. inscritos</h3>
                <div style={{
                  background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                  marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                  display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap'
                }}>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Desde</label>
                    <input
                      type="date"
                      value={reporteDesde}
                      onChange={(e) => setReporteDesde(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Hasta</label>
                    <input
                      type="date"
                      value={reporteHasta}
                      onChange={(e) => setReporteHasta(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Tipo de usuario</label>
                    <select
                      value={reporteFiltroTipo}
                      onChange={(e) => setReporteFiltroTipo(e.target.value as 'todos' | 'esporadicos' | 'inscritos')}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                    >
                      <option value="todos">Todos</option>
                      <option value="esporadicos">Solo esporádicos</option>
                      <option value="inscritos">Solo inscritos</option>
                    </select>
                  </div>
                  <button
                    onClick={() => fetchReporteUsoCancha()}
                    style={{ background: 'var(--color-court)', color: 'white', border: 'none', padding: '9px 18px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                  >
                    🔍 Buscar
                  </button>
                  {reportePorJugador.length > 0 && (
                    <button
                      onClick={exportarReporteUsoCancha}
                      style={{ background: '#28a745', color: 'white', border: 'none', padding: '9px 18px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                    >
                      📊 Exportar a Excel
                    </button>
                  )}
                </div>

                {loadingReporteUso ? (
                  <div style={{ textAlign: 'center', padding: '30px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando...</div>
                ) : reportePorJugador.length === 0 ? (
                  <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '30px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                    No hay reservas en ese rango de fechas.
                  </div>
                ) : (
                  <>
                    <div style={{
                      background: 'var(--color-chalk)', borderRadius: '12px', padding: '16px 20px',
                      marginBottom: '14px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                      display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '13px', color: '#333'
                    }}>
                      <span>Total reservas: <strong>{totalReporteUso}</strong></span>
                      <span>Esporádicos: <strong>{pctEsporadicosReporte}%</strong> ({totalEsporadicosReporte} de {totalReporteUso})</span>
                      <span>Cancha con más demanda: <strong>{canchaTopReporteUso}</strong></span>
                    </div>
                    <div className="table-scroll" style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                            <th style={{ padding: '10px 14px', textAlign: 'left' }}>Jugador</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left' }}>Tipo</th>
                            <th style={{ padding: '10px 14px', textAlign: 'center' }}>Reservas</th>
                            <th style={{ padding: '10px 14px', textAlign: 'center' }}>Horas</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left' }}>Cancha(s) top</th>
                            <th style={{ padding: '10px 14px', textAlign: 'left' }}>Franja top</th>
                          </tr>
                        </thead>
                        <tbody>
                          {reportePorJugador.map((j, i) => (
                            <tr key={j.jugadorId} style={{ borderBottom: '1px solid #f0f0f0', background: i % 2 === 0 ? 'var(--color-chalk)' : '#fafafa' }}>
                              <td style={{ padding: '10px 14px', fontSize: '13px' }}>{j.nombre}</td>
                              <td style={{ padding: '10px 14px' }}>
                                <span style={{
                                  fontSize: '11px', fontWeight: 'bold', padding: '2px 8px', borderRadius: '10px',
                                  background: j.inscrito ? '#d1fae5' : '#f3f4f6', color: j.inscrito ? '#065f46' : '#6b7280',
                                }}>
                                  {j.inscrito ? '🎾 Inscrito' : 'Esporádico'}
                                </span>
                              </td>
                              <td style={{ padding: '10px 14px', fontSize: '13px', textAlign: 'center' }}>{j.cantidad}</td>
                              <td style={{ padding: '10px 14px', fontSize: '13px', textAlign: 'center' }}>{j.horas}</td>
                              <td style={{ padding: '10px 14px', fontSize: '13px' }}>{j.canchaTop}</td>
                              <td style={{ padding: '10px 14px', fontSize: '13px' }}>{j.franjaTop}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>

              {/* Reporte: Ocupación de cancha (reservas + retos combinados) */}
              <div style={{ marginTop: '30px' }} className="no-imprimir">
                <h3 style={{ color: 'var(--color-ink)' }}>
                  🏟️ Ocupación de cancha (reservas + escalera)
                </h3>
                <p style={{ fontSize: '12px', color: '#6b6b6b', marginTop: '-8px', marginBottom: '14px' }}>
                  Los partidos de escalera no guardan duración real ni horario "jugado" — se estiman con 90 min fijos
                  (igual que el bloqueo de cancha del sistema) y con la fecha vigente del reto (si se reagendó, no queda
                  historial de la fecha original).
                </p>
                <div style={{
                  background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                  marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                  display: 'flex', gap: '10px', alignItems: 'flex-end', flexWrap: 'wrap'
                }}>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Modo</label>
                    <select
                      value={ocupacionModo}
                      onChange={(e) => setOcupacionModo(e.target.value as 'fechas' | 'temporada')}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                    >
                      <option value="fechas">Rango de fechas</option>
                      <option value="temporada">Por temporada</option>
                    </select>
                  </div>
                  {ocupacionModo === 'temporada' ? (
                    <div>
                      <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Temporada</label>
                      <select
                        value={ocupacionTemporadaId}
                        onChange={(e) => {
                          const id = e.target.value
                          setOcupacionTemporadaId(id)
                          const t = temporadasParaOcupacion.find((tp: any) => tp.id === id)
                          if (t) {
                            setOcupacionDesde(t.fecha_inicio)
                            setOcupacionHasta(t.fecha_fin)
                            fetchOcupacionCancha(t.fecha_inicio, t.fecha_fin)
                          }
                        }}
                        style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', minWidth: '220px' }}
                      >
                        <option value="">Elige una temporada…</option>
                        {temporadasParaOcupacion.map((t: any) => (
                          <option key={t.id} value={t.id}>{t.nombre}</option>
                        ))}
                      </select>
                    </div>
                  ) : (
                    <>
                      <div>
                        <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Desde</label>
                        <input
                          type="date"
                          value={ocupacionDesde}
                          onChange={(e) => setOcupacionDesde(e.target.value)}
                          style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Hasta</label>
                        <input
                          type="date"
                          value={ocupacionHasta}
                          onChange={(e) => setOcupacionHasta(e.target.value)}
                          style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                        />
                      </div>
                    </>
                  )}
                  <button
                    onClick={() => fetchOcupacionCancha()}
                    style={{ background: 'var(--color-court)', color: 'white', border: 'none', padding: '9px 18px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                  >
                    🔍 Buscar
                  </button>
                  {ocupacionResumen.totalCombinado > 0 && (
                    <button
                      onClick={exportarOcupacionCancha}
                      style={{ background: '#28a745', color: 'white', border: 'none', padding: '9px 18px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                    >
                      📊 Exportar a Excel
                    </button>
                  )}
                </div>

                {loadingOcupacion ? (
                  <div style={{ textAlign: 'center', padding: '30px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando...</div>
                ) : ocupacionResumen.totalCombinado === 0 ? (
                  <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '30px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                    No hay reservas ni partidos en ese rango de fechas.
                  </div>
                ) : (
                  <div style={{
                    background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                    boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                    display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px',
                  }}>
                    <div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>Total combinado</p>
                      <p style={{ margin: '2px 0 0 0', fontSize: '22px', fontWeight: 'bold', color: 'var(--color-ink)' }}>{ocupacionResumen.totalCombinado}</p>
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>Reservas casuales</p>
                      <p style={{ margin: '2px 0 0 0', fontSize: '22px', fontWeight: 'bold', color: 'var(--color-ink)' }}>{ocupacionResumen.totalReservas}</p>
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>Partidos de escalera</p>
                      <p style={{ margin: '2px 0 0 0', fontSize: '22px', fontWeight: 'bold', color: 'var(--color-ink)' }}>
                        {ocupacionResumen.totalRetos}
                        {ocupacionResumen.retosForaneos > 0 && (
                          <span style={{ fontSize: '12px', fontWeight: 'normal', color: '#6b6b6b' }}> ({ocupacionResumen.retosForaneos} foráneos)</span>
                        )}
                      </p>
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>Horas ocupadas (cancha propia)</p>
                      <p style={{ margin: '2px 0 0 0', fontSize: '22px', fontWeight: 'bold', color: 'var(--color-ink)' }}>{ocupacionResumen.horasTotales}</p>
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>Franja más usada</p>
                      <p style={{ margin: '2px 0 0 0', fontSize: '22px', fontWeight: 'bold', color: 'var(--color-ink)' }}>{ocupacionResumen.franjaTop}</p>
                    </div>
                    <div>
                      <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>Cancha más usada</p>
                      <p style={{ margin: '2px 0 0 0', fontSize: '22px', fontWeight: 'bold', color: 'var(--color-ink)' }}>{ocupacionResumen.canchaTop}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PERMISOS MÉDICOS */}
          {activeSection === 'permisos' && (
            <div>
              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
              }}>
                <h3 style={{ marginTop: 0, color: 'var(--color-ink)' }}>🩹 Activar permiso médico directo</h3>
                <p style={{ fontSize: '13px', color: '#6b6b6b', margin: '0 0 14px 0' }}>
                  Para cuando te enteras de una lesión de palabra, sin que el jugador tenga que solicitarlo desde la app.
                </p>
                <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'flex-end' }}>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Jugador</label>
                    <select
                      value={jugadorDirectoId}
                      onChange={(e) => setJugadorDirectoId(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', minWidth: '220px' }}
                    >
                      <option value="">Selecciona un jugador…</option>
                      {jugadoresParaPermiso.map((j) => (
                        <option key={j.id} value={j.id}>{j.nombre}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Días de reposo</label>
                    <input
                      type="number"
                      min="1"
                      value={diasDirecto}
                      onChange={(e) => setDiasDirecto(e.target.value)}
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', width: '90px' }}
                    />
                  </div>
                  <div style={{ flex: '1 1 200px' }}>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Motivo (opcional)</label>
                    <input
                      type="text"
                      value={motivoDirecto}
                      onChange={(e) => setMotivoDirecto(e.target.value)}
                      placeholder="Ej: se lesionó el hombro, reposo indicado de palabra"
                      style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', width: '100%', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div>
                    <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Informe médico (opcional)</label>
                    <input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setInformeDirectoArchivo(e.target.files?.[0] || null)}
                      style={{ fontSize: '12px' }}
                    />
                  </div>
                  <button
                    onClick={activarPermisoMedicoDirecto}
                    disabled={activandoDirecto}
                    style={{
                      background: activandoDirecto ? '#ccc' : '#e67e22', color: 'white', border: 'none',
                      padding: '9px 20px', borderRadius: '6px', cursor: activandoDirecto ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold',
                    }}
                  >
                    {activandoDirecto ? 'Activando…' : 'Activar'}
                  </button>
                </div>
                {permisoMedicoMsgAdmin && (
                  <p style={{ fontSize: '13px', marginTop: '10px', color: permisoMedicoMsgAdmin.includes('✅') ? '#155724' : '#a83226' }}>
                    {permisoMedicoMsgAdmin}
                  </p>
                )}
              </div>

              {permisosMedicosActivos.length > 0 && (
                <>
                  <h3 style={{ color: 'var(--color-ink)' }}>🩹 Permisos médicos activos</h3>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '20px' }}>
                    {permisosMedicosActivos.map((p: any) => (
                      <div key={p.id} style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '18px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', borderLeft: '4px solid #1c7ec4', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
                        <div>
                          <p style={{ margin: '0 0 4px 0', fontWeight: 'bold', color: 'var(--color-ink)' }}>{p.jugadores?.nombre || '—'}</p>
                          <p style={{ margin: '0 0 4px 0', fontSize: '13px', color: '#555' }}>
                            {p.dias} días — hasta el {formatearFechaCorta(instanteEnCaracas(p.fecha_fin))}
                          </p>
                          {p.motivo && <p style={{ margin: '0 0 4px 0', fontSize: '12px', color: '#777' }}>💬 {p.motivo}</p>}
                          {p.informe_url && (
                            <a href={p.informe_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-court)', fontSize: '12px', fontWeight: 'bold' }}>
                              📄 Ver informe médico
                            </a>
                          )}
                        </div>
                        <button
                          onClick={() => desactivarPermisoMedico(p.id)}
                          disabled={procesandoPermisoId === p.id}
                          style={{
                            background: procesandoPermisoId === p.id ? '#ccc' : '#28a745', color: 'white', border: 'none',
                            padding: '9px 16px', borderRadius: '6px', cursor: procesandoPermisoId === p.id ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold', whiteSpace: 'nowrap',
                          }}
                        >
                          {procesandoPermisoId === p.id ? 'Procesando…' : '✅ Se recuperó — desactivar'}
                        </button>
                      </div>
                    ))}
                  </div>
                </>
              )}

              <h3 style={{ color: 'var(--color-ink)' }}>⏳ Solicitudes pendientes</h3>
              {loadingPermisosMedicos ? (
                <div style={{ textAlign: 'center', padding: '30px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando...</div>
              ) : permisosMedicosPendientes.length === 0 ? (
                <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '30px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  No hay solicitudes de permiso médico pendientes.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                  {permisosMedicosPendientes.map((p: any) => (
                    <div key={p.id} style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '18px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', borderLeft: '4px solid #e67e22' }}>
                      <p style={{ margin: '0 0 6px 0', fontWeight: 'bold', color: 'var(--color-ink)' }}>{p.jugadores?.nombre || '—'}</p>
                      {p.motivo && <p style={{ margin: '0 0 6px 0', fontSize: '13px', color: '#555' }}>💬 {p.motivo}</p>}
                      {p.informe_url && (
                        <p style={{ margin: '0 0 10px 0' }}>
                          <a href={p.informe_url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--color-court)', fontSize: '13px', fontWeight: 'bold' }}>
                            📄 Ver informe médico
                          </a>
                        </p>
                      )}
                      <p style={{ margin: '0 0 12px 0', fontSize: '11px', color: '#999' }}>
                        Solicitado el {new Date(p.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Caracas' })}
                      </p>
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                        <input
                          type="number"
                          min="1"
                          placeholder="Días"
                          value={diasAprobarPermiso[p.id] || ''}
                          onChange={(e) => setDiasAprobarPermiso({ ...diasAprobarPermiso, [p.id]: e.target.value })}
                          style={{ padding: '7px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', width: '80px' }}
                        />
                        <button
                          onClick={() => aprobarPermisoMedico(p.id)}
                          disabled={procesandoPermisoId === p.id}
                          style={{
                            background: procesandoPermisoId === p.id ? '#ccc' : '#28a745', color: 'white', border: 'none',
                            padding: '8px 16px', borderRadius: '6px', cursor: procesandoPermisoId === p.id ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold',
                          }}
                        >
                          ✅ Aprobar
                        </button>
                        <button
                          onClick={() => rechazarPermisoMedico(p.id)}
                          disabled={procesandoPermisoId === p.id}
                          style={{
                            background: '#fee2e2', color: '#dc2626', border: 'none',
                            padding: '8px 16px', borderRadius: '6px', cursor: procesandoPermisoId === p.id ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold',
                          }}
                        >
                          ❌ Rechazar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* RESULTADOS */}
          {activeSection === 'results' && (
            <div>
              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center'
              }}>
                <button
                  onClick={fetchResultados}
                  style={{ background: 'var(--color-court)', color: 'var(--color-chalk)', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px' }}
                >
                  🔄 Actualizar
                </button>
                <span style={{ marginLeft: 'auto', color: '#6b6b6b', fontSize: '14px' }}>
                  Total: <strong>{resultados.length}</strong> resultados
                </span>
              </div>

              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
              }}>
                <h3 style={{ marginTop: 0, color: 'var(--color-ink)' }}>➕ Cargar resultado directo</h3>
                <p style={{ fontSize: '13px', color: '#6b6b6b', margin: '0 0 14px 0' }}>
                  Para cuando el partido sí se jugó pero el reto no está aceptado en el sistema (ej: fue rechazado por error), o cuando prefieres cargarlo tú mismo en vez de que lo haga un jugador.
                </p>

                <div style={{ marginBottom: '12px' }}>
                  <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Partido</label>
                  <select
                    value={retoDirectoId}
                    onChange={(e) => { setRetoDirectoId(e.target.value); setNoPresentadoDirectoId('') }}
                    style={{ padding: '8px 10px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', width: '100%', maxWidth: '420px' }}
                  >
                    <option value="">Selecciona un partido…</option>
                    {retosSinResultado.map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.retador?.nombre} vs {r.retado?.nombre} — {r.fecha_propuesta ? new Date(r.fecha_propuesta).toLocaleDateString('es-ES', { timeZone: 'America/Caracas' }) : 'sin fecha'} ({r.estado})
                      </option>
                    ))}
                  </select>
                </div>

                {retoDirectoId && (() => {
                  const reto = retosSinResultado.find((r: any) => r.id === retoDirectoId)
                  if (!reto) return null
                  return (
                    <>
                      <p style={{ margin: '0 0 10px 0' }}>
                        <button
                          type="button"
                          onClick={() => { setNoPresentadoDirectoId(noPresentadoDirectoId ? '' : reto.retador_id); setRetiroDirecto(false); setJugadorRetiradoDirectoId(''); setNotaRetiroDirecto('') }}
                          style={{ background: 'none', border: 'none', color: '#c0392b', textDecoration: 'underline', cursor: 'pointer', fontSize: '12px', padding: 0 }}
                        >
                          {noPresentadoDirectoId ? '← Volver a cargar marcador' : '❌ Uno de los dos no se presentó'}
                        </button>
                      </p>

                      {noPresentadoDirectoId ? (
                        <div style={{ marginBottom: '14px' }}>
                          <p style={{ fontSize: '13px', color: '#c0392b', fontWeight: 'bold', margin: '0 0 8px 0' }}>¿Quién no se presentó?</p>
                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button
                              type="button"
                              onClick={() => setNoPresentadoDirectoId(reto.retador_id)}
                              style={{
                                background: noPresentadoDirectoId === reto.retador_id ? '#c0392b' : '#fee2e2',
                                color: noPresentadoDirectoId === reto.retador_id ? 'white' : '#c0392b',
                                border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
                              }}
                            >
                              {reto.retador?.nombre}
                            </button>
                            <button
                              type="button"
                              onClick={() => setNoPresentadoDirectoId(reto.retado_id)}
                              style={{
                                background: noPresentadoDirectoId === reto.retado_id ? '#c0392b' : '#fee2e2',
                                color: noPresentadoDirectoId === reto.retado_id ? 'white' : '#c0392b',
                                border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
                              }}
                            >
                              {reto.retado?.nombre}
                            </button>
                          </div>
                        </div>
      ) : (
                        <>
                          <div style={{ marginBottom: '10px' }}>
                            <label style={{ fontSize: '12px', color: '#8e44ad', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={setUnicoDirecto}
                                onChange={(e) => {
                                  setSetUnicoDirecto(e.target.checked)
                                  setRetiroDirecto(false); setJugadorRetiradoDirectoId(''); setNotaRetiroDirecto('')
                                }}
                              />
                              Partido a un solo set (formato Escalera Express)
                            </label>
                          </div>

                          {setUnicoDirecto ? (
                            <>
                              <p style={{ fontSize: '12px', color: '#6b6b6b', margin: '0 0 8px 0' }}>
                                Games ganados en el único set (ej. 8-6). Si quedan empatados, se pide un desempate.
                              </p>

                              <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '6px', maxWidth: '420px' }}>
                                <span style={{ fontSize: '12px', color: '#555' }}>Set único</span>
                                <input type="number" min="0" placeholder={reto.retador?.nombre} value={set1RetadorD} onChange={(e) => setSet1RetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                                <input type="number" min="0" placeholder={reto.retado?.nombre} value={set1RetadoD} onChange={(e) => setSet1RetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                              </div>

                              {set1RetadorD !== '' && set1RetadoD !== '' && parseInt(set1RetadorD, 10) === parseInt(set1RetadoD, 10) && (
                                <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '6px', maxWidth: '420px' }}>
                                  <span style={{ fontSize: '12px', color: '#e67e22', fontWeight: 'bold' }}>Desempate</span>
                                  <input type="number" min="0" placeholder={reto.retador?.nombre} value={set1TbRetadorD} onChange={(e) => setSet1TbRetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                                  <input type="number" min="0" placeholder={reto.retado?.nombre} value={set1TbRetadoD} onChange={(e) => setSet1TbRetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                                </div>
                              )}
                            </>
                          ) : (
                          <>
                          <p style={{ fontSize: '12px', color: '#6b6b6b', margin: '0 0 8px 0' }}>
                            Juegos ganados por set. Si un set termina 7-6 (o queda 6-6), se pide su tie-break. Si el partido queda 1-1 en sets, se pide el Super Tiebreak.
                          </p>

                          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '6px', maxWidth: '420px' }}>
                            <span style={{ fontSize: '12px', color: '#555' }}>Set 1</span>
                            <input type="number" min="0" placeholder={reto.retador?.nombre} value={set1RetadorD} onChange={(e) => setSet1RetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                            <input type="number" min="0" placeholder={reto.retado?.nombre} value={set1RetadoD} onChange={(e) => setSet1RetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                          </div>

                          {pideTiebreak(set1RetadorD, set1RetadoD) && (
                            <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '6px', maxWidth: '420px' }}>
                              <span style={{ fontSize: '12px', color: '#e67e22', fontWeight: 'bold' }}>TB Set 1</span>
                              <input type="number" min="0" placeholder={reto.retador?.nombre} value={set1TbRetadorD} onChange={(e) => setSet1TbRetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                              <input type="number" min="0" placeholder={reto.retado?.nombre} value={set1TbRetadoD} onChange={(e) => setSet1TbRetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                            </div>
                          )}

                          <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '6px', maxWidth: '420px' }}>
                            <span style={{ fontSize: '12px', color: '#555' }}>Set 2</span>
                            <input type="number" min="0" placeholder={reto.retador?.nombre} value={set2RetadorD} onChange={(e) => setSet2RetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                            <input type="number" min="0" placeholder={reto.retado?.nombre} value={set2RetadoD} onChange={(e) => setSet2RetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                          </div>

                          {pideTiebreak(set2RetadorD, set2RetadoD) && (
                            <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '6px', maxWidth: '420px' }}>
                              <span style={{ fontSize: '12px', color: '#e67e22', fontWeight: 'bold' }}>TB Set 2</span>
                              <input type="number" min="0" placeholder={reto.retador?.nombre} value={set2TbRetadorD} onChange={(e) => setSet2TbRetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                              <input type="number" min="0" placeholder={reto.retado?.nombre} value={set2TbRetadoD} onChange={(e) => setSet2TbRetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                            </div>
                          )}

                          {(() => {
                            const set1 = evaluarSet({ golesRetador: set1RetadorD, golesRetado: set1RetadoD, tbRetador: set1TbRetadorD, tbRetado: set1TbRetadoD })
                            const set2 = evaluarSet({ golesRetador: set2RetadorD, golesRetado: set2RetadoD, tbRetador: set2TbRetadorD, tbRetado: set2TbRetadoD })
                            const setsRetador = (set1.completo && set1.ganadorEsRetador ? 1 : 0) + (set2.completo && set2.ganadorEsRetador ? 1 : 0)
                            if (!(set1.completo && set2.completo && setsRetador === 1)) return null
                            return (
                              <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 1fr', gap: '6px', alignItems: 'center', marginBottom: '10px', maxWidth: '420px' }}>
                                <span style={{ fontSize: '12px', color: '#c0392b', fontWeight: 'bold' }}>Super TB</span>
                                <input type="number" min="0" placeholder={reto.retador?.nombre} value={tbRetadorD} onChange={(e) => setTbRetadorD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                                <input type="number" min="0" placeholder={reto.retado?.nombre} value={tbRetadoD} onChange={(e) => setTbRetadoD(e.target.value)} style={{ padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }} />
                              </div>
                            )
                          })()}
                          </>
                          )}

                          {!setUnicoDirecto && (
                          <div style={{ marginBottom: '10px' }}>
                            <label style={{ fontSize: '12px', color: '#c0392b', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}>
                              <input type="checkbox" checked={retiroDirecto} onChange={(e) => setRetiroDirecto(e.target.checked)} />
                              ¿Hubo retiro por lesión u otro motivo?
                            </label>
                          </div>
                          )}

                          {!setUnicoDirecto && retiroDirecto && (
                            <div style={{ marginBottom: '10px', padding: '10px', background: '#fdecea', borderRadius: '6px', maxWidth: '420px' }}>
                              <label style={{ fontSize: '12px', color: '#555', display: 'block', marginBottom: '4px' }}>¿Quién se retiró?</label>
                              <div style={{ display: 'flex', gap: '8px', marginBottom: '10px' }}>
                                <button
                                  type="button"
                                  onClick={() => setJugadorRetiradoDirectoId(reto.retador_id)}
                                  style={{
                                    background: jugadorRetiradoDirectoId === reto.retador_id ? '#c0392b' : '#f5c6cb',
                                    color: jugadorRetiradoDirectoId === reto.retador_id ? 'white' : '#c0392b',
                                    border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
                                  }}
                                >
                                  {reto.retador?.nombre}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setJugadorRetiradoDirectoId(reto.retado_id)}
                                  style={{
                                    background: jugadorRetiradoDirectoId === reto.retado_id ? '#c0392b' : '#f5c6cb',
                                    color: jugadorRetiradoDirectoId === reto.retado_id ? 'white' : '#c0392b',
                                    border: 'none', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
                                  }}
                                >
                                  {reto.retado?.nombre}
                                </button>
                              </div>
                              <label style={{ fontSize: '12px', color: '#555', display: 'block', marginBottom: '4px' }}>Nota (opcional)</label>
                              <textarea
                                value={notaRetiroDirecto}
                                onChange={(e) => setNotaRetiroDirecto(e.target.value)}
                                placeholder="Ej. Lesión en el tobillo"
                                rows={2}
                                style={{ width: '100%', boxSizing: 'border-box', padding: '7px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px', resize: 'vertical' }}
                              />
                            </div>
                          )}

                          {(() => {
                            const resultado = construirSets({
                              set1: { golesRetador: set1RetadorD, golesRetado: set1RetadoD, tbRetador: set1TbRetadorD, tbRetado: set1TbRetadoD },
                              set2: { golesRetador: set2RetadorD, golesRetado: set2RetadoD, tbRetador: set2TbRetadorD, tbRetado: set2TbRetadoD },
                              st: { golesRetador: tbRetadorD, golesRetado: tbRetadoD },
                              retiro: !setUnicoDirecto && retiroDirecto,
                              setUnico: setUnicoDirecto,
                            })
                            if ('error' in resultado) return null
                            const retiroActivo = !setUnicoDirecto && retiroDirecto
                            const { marcadorRetador } = generarMarcadores(resultado.sets, retiroActivo ? 'retiro' : 'normal')
                            const ganador = retiroActivo
                              ? (jugadorRetiradoDirectoId ? (jugadorRetiradoDirectoId === reto.retador_id ? reto.retado?.nombre : reto.retador?.nombre) : null)
                              : (() => {
                                  const id = calcularGanador(resultado.sets, reto.retador_id, reto.retado_id)
                                  return id === reto.retador_id ? reto.retador?.nombre : id === reto.retado_id ? reto.retado?.nombre : null
                                })()
                            return (
                              <p style={{ fontSize: '12px', color: '#6b6b6b', margin: '0 0 10px 0' }}>
                                Marcador: <strong>{marcadorRetador}</strong>
                                {ganador && <> — Gana: <strong>{ganador}</strong></>}
                              </p>
                            )
                          })()}

                          <div style={{ marginBottom: '12px' }}>
                            <label style={{ fontSize: '12px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>📸 Foto del partido (opcional)</label>
                            <input type="file" accept="image/*" onChange={(e) => setFotoDirectoFile(e.target.files?.[0] || null)} style={{ fontSize: '13px' }} />
                          </div>
                        </>
                      )}

                      <button
                        onClick={cargarResultadoDirecto}
                        disabled={guardandoDirecto}
                        style={{
                          background: guardandoDirecto ? '#ccc' : '#28a745', color: 'white', border: 'none',
                          padding: '10px 20px', borderRadius: '8px', cursor: guardandoDirecto ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 'bold',
                        }}
                      >
                        {guardandoDirecto ? 'Guardando…' : '✅ Cargar resultado'}
                      </button>
                    </>
                  )
                })()}
              </div>

              {resultadosMsg && (
                <div style={{
                  marginBottom: '20px', padding: '12px', borderRadius: '8px',
                  background: resultadosMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                  color: resultadosMsg.includes('✅') ? '#155724' : '#721c24',
                }}>
                  {resultadosMsg}
                </div>
              )}

              {loadingResultados ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando resultados...</div>
              ) : (
                <>
                  {/* PENDIENTES DE VALIDAR */}
                  <h3 style={{ color: 'var(--color-ink)' }}>⏳ Pendientes de validar</h3>
                  {resultados.filter(r => !r.validado).length === 0 ? (
                    <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', marginBottom: '30px' }}>
                      No hay resultados esperando validación.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '30px' }}>
                      {resultados.filter(r => !r.validado).map((r) => (
                        <div key={r.id} style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '18px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                          <div>
                            <p style={{ margin: '0 0 4px 0', fontWeight: '600', color: '#333' }}>
                              {r.retos?.retador?.nombre} vs {r.retos?.retado?.nombre}
                              {r.retos?.escalera_express && (
                                <span style={{ marginLeft: '8px', fontSize: '11px', background: '#e67e22', color: '#fff', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                                  🚀 EXPRESS
                                </span>
                              )}
                              {r.no_presentado && (
                                <span style={{ marginLeft: '8px', fontSize: '11px', background: '#f8d7da', color: '#721c24', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                                  NO PRESENTADO
                                </span>
                              )}
                              {r.tipo_resultado === 'retiro' && (
                                <span style={{ marginLeft: '8px', fontSize: '11px', background: '#fdecea', color: '#c0392b', padding: '2px 8px', borderRadius: '10px', fontWeight: 'bold' }}>
                                  RETIRO
                                </span>
                              )}
                            </p>
                            <p style={{ margin: '0 0 4px 0', fontSize: '13px', color: '#555' }}>
                              Marcador: {r.marcador_retador} — {r.marcador_retado} · Ganador: <strong>{r.ganador?.nombre}</strong>
                            </p>
                            {r.tipo_resultado === 'retiro' && (
                              <p style={{ margin: '0 0 4px 0', fontSize: '13px', color: '#c0392b' }}>
                                Se retiró: <strong>{r.jugador_retirado?.nombre}</strong>
                                {r.nota && <> · Nota: {r.nota}</>}
                              </p>
                            )}
                            <p style={{ margin: 0, fontSize: '12px', color: '#6b6b6b' }}>
                              {CATEGORIAS.find(c => c.value === r.retos?.retador?.categoria)?.label} — {GENEROS.find(g => g.value === r.retos?.retador?.genero)?.label}
                              {' · '}Enviado {new Date(r.created_at).toLocaleDateString('es-ES', { timeZone: 'America/Caracas' })}
                            </p>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                            <FotoResultadoControl r={r} />
                            {!r.no_presentado && (
                              <button
                                onClick={() => abrirEdicionResultado(r)}
                                style={{
                                  background: 'none', color: '#1c7ec4', border: '1px solid #1c7ec4',
                                  padding: '9px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold',
                                }}
                              >
                                ✏️ Editar marcador
                              </button>
                            )}
                            <button
                              onClick={() => aprobarResultado(r)}
                              disabled={aprobando === r.id}
                              style={{
                                background: aprobando === r.id ? '#ccc' : '#28a745', color: 'var(--color-chalk)', border: 'none',
                                padding: '10px 18px', borderRadius: '8px', cursor: aprobando === r.id ? 'not-allowed' : 'pointer',
                                fontSize: '14px', fontWeight: 'bold'
                              }}
                            >
                              {aprobando === r.id ? '⏳ Aprobando...' : '✅ Aprobar'}
                            </button>
                          </div>
                          </div>
                          {editandoResultadoId === r.id && (
                            <div style={{ marginTop: '14px', paddingTop: '14px', borderTop: '1px solid #eee' }}>
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px', marginBottom: '10px' }}>
                                <div>
                                  <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>
                                    Marcador de {r.retos?.retador?.nombre}
                                  </label>
                                  <input
                                    type="text"
                                    value={editMarcadorRetador}
                                    onChange={(e) => setEditMarcadorRetador(e.target.value)}
                                    placeholder="Ej: 7-6(7-4), 6-3"
                                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box', fontSize: '13px' }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>
                                    Marcador de {r.retos?.retado?.nombre}
                                  </label>
                                  <input
                                    type="text"
                                    value={editMarcadorRetado}
                                    onChange={(e) => setEditMarcadorRetado(e.target.value)}
                                    placeholder="Ej: 6-7(4-7), 3-6"
                                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box', fontSize: '13px' }}
                                  />
                                </div>
                                <div>
                                  <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block', marginBottom: '4px' }}>Ganador</label>
                                  <select
                                    value={editGanadorId}
                                    onChange={(e) => setEditGanadorId(e.target.value)}
                                    style={{ width: '100%', padding: '8px', borderRadius: '6px', border: '1px solid #ddd', boxSizing: 'border-box', fontSize: '13px' }}
                                  >
                                    <option value="">-- Selecciona --</option>
                                    <option value={r.retos?.retador_id}>{r.retos?.retador?.nombre}</option>
                                    <option value={r.retos?.retado_id}>{r.retos?.retado?.nombre}</option>
                                  </select>
                                </div>
                              </div>
                              <div style={{ display: 'flex', gap: '8px' }}>
                                <button
                                  onClick={() => guardarEdicionResultado(r)}
                                  disabled={guardandoEditResultado}
                                  style={{
                                    background: guardandoEditResultado ? '#ccc' : '#1c7ec4', color: 'white', border: 'none',
                                    padding: '8px 16px', borderRadius: '6px', cursor: guardandoEditResultado ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold',
                                  }}
                                >
                                  {guardandoEditResultado ? 'Guardando…' : '✅ Guardar cambios'}
                                </button>
                                <button
                                  onClick={() => setEditandoResultadoId(null)}
                                  style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '8px 16px', borderRadius: '6px', cursor: 'pointer', fontSize: '13px' }}
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* HISTORIAL VALIDADO */}
                  <h3 style={{ color: 'var(--color-ink)' }}>✅ Historial validado</h3>
                  {resultados.filter(r => r.validado).length === 0 ? (
                    <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '40px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                      Todavía no hay resultados validados.
                    </div>
                  ) : (
                    <div className="table-scroll" style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                        <thead>
                          <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>Partido</th>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>Marcador</th>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>🏆 Ganador</th>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>🔀 Intercambio</th>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>🏆 Categoría</th>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>📅 Validado</th>
                            <th style={{ padding: '14px 16px', textAlign: 'left' }}>📷 Foto</th>
                          </tr>
                        </thead>
                        <tbody>
                          {resultados.filter(r => r.validado).map((r, index) => (
                            <tr key={r.id} style={{ borderBottom: '1px solid #f0f0f0', background: index % 2 === 0 ? 'var(--color-chalk)' : '#fafafa' }}>
                              <td style={{ padding: '12px 16px', color: '#333' }}>
                                {r.retos?.retador?.nombre} vs {r.retos?.retado?.nombre}
                              </td>
                              <td style={{ padding: '12px 16px', fontSize: '13px', color: '#555' }}>
                                {r.no_presentado ? (
                                  <span style={{ color: '#c0392b', fontWeight: 600 }}>
                                    ⚠️ No se presentó: {r.ganador_id === r.retos?.retador_id ? r.retos?.retado?.nombre : r.retos?.retador?.nombre}
                                  </span>
                                ) : (
                                  <>{r.marcador_retador} — {r.marcador_retado}</>
                                )}
                              </td>
                              <td style={{ padding: '12px 16px', fontWeight: '600', color: 'var(--color-ink)' }}>
                                {r.ganador?.nombre || '—'}
                              </td>
                              <td style={{ padding: '12px 16px', fontSize: '13px' }}>
                                {r.posiciones_intercambiadas ? '✅ Sí' : '— No'}
                              </td>
                              <td style={{ padding: '12px 16px', fontSize: '13px', color: '#555' }}>
                                {CATEGORIAS.find(c => c.value === r.retos?.retador?.categoria)?.label || '—'}
                                {' — '}
                                {GENEROS.find(g => g.value === r.retos?.retador?.genero)?.label || '—'}
                              </td>
                              <td style={{ padding: '12px 16px', fontSize: '13px', color: '#6b6b6b' }}>
                                {new Date(r.created_at).toLocaleDateString('es-ES', { timeZone: 'America/Caracas' })}
                              </td>
                              <td style={{ padding: '12px 16px' }}>
                                <FotoResultadoControl r={r} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* GALERÍA */}
          {activeSection === 'galeria' && (
            <div>
              <div style={{
                background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px',
                marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)',
                display: 'flex', gap: '16px', alignItems: 'center'
              }}>
                <button
                  onClick={fetchFotosGaleria}
                  style={{ background: 'var(--color-court)', color: 'var(--color-chalk)', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '14px' }}
                >
                  🔄 Actualizar
                </button>
                <span style={{ marginLeft: 'auto', color: '#6b6b6b', fontSize: '14px' }}>
                  Total: <strong>{fotosGaleria.length}</strong> fotos
                </span>
              </div>

              {fotosMsg && (
                <div style={{
                  marginBottom: '20px', padding: '12px', borderRadius: '8px',
                  background: fotosMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                  color: fotosMsg.includes('✅') ? '#155724' : '#721c24',
                }}>
                  {fotosMsg}
                </div>
              )}

              {loadingFotos ? (
                <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando fotos...</div>
              ) : fotosGaleria.length === 0 ? (
                <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '40px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  Todavía no hay fotos cargadas en la galería.
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '16px' }}>
                  {fotosGaleria.map((f) => (
                    <div key={f.id} style={{ background: 'var(--color-chalk)', borderRadius: '12px', overflow: 'hidden', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                      <img
                        src={f.foto_url}
                        alt="Foto del partido"
                        style={{ width: '100%', height: '180px', objectFit: 'cover', display: 'block' }}
                      />
                      <div style={{ padding: '12px 14px' }}>
                        <p style={{ margin: 0, fontSize: '13px', fontWeight: 600, color: '#333' }}>
                          {f.retos?.retador?.nombre || '—'} vs {f.retos?.retado?.nombre || '—'}
                        </p>
                        <p style={{ margin: '4px 0 10px 0', fontSize: '12px', color: '#6b6b6b' }}>
                          {new Date(f.created_at).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Caracas' })}
                        </p>
                        <button
                          onClick={() => eliminarFoto(f.id)}
                          disabled={eliminandoFoto === f.id}
                          style={{
                            width: '100%', background: eliminandoFoto === f.id ? '#ccc' : '#fee2e2', color: '#dc2626', border: 'none',
                            padding: '8px 10px', borderRadius: '6px', cursor: eliminandoFoto === f.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold'
                          }}
                        >
                          {eliminandoFoto === f.id ? '⏳ Eliminando...' : '🗑️ Eliminar foto'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ESCALAFÓN */}
          {activeSection === 'ladder' && (
            <div>
              {/* CREAR / ACTIVAR TEMPORADA */}
              <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px', marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>🆕 Crear y activar nueva temporada</h3>
                {temporadaActiva && (
                  <p style={{ fontSize: '13px', color: '#e67e22', margin: '0 0 10px 0' }}>
                    ⚠️ Ya hay una temporada activa ("{temporadaActiva.nombre}"). Debes cerrarla (o editar sus fechas abajo) antes de poder crear una nueva.
                  </p>
                )}
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                  <input
                    type="text"
                    placeholder="Nombre (ej: Temporada 2027)"
                    value={nuevaTempNombre}
                    onChange={(e) => setNuevaTempNombre(e.target.value)}
                    style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', flex: '1 1 200px' }}
                  />
                  <input
                    type="date"
                    value={nuevaTempInicio}
                    onChange={(e) => setNuevaTempInicio(e.target.value)}
                    style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                  />
                  <input
                    type="date"
                    value={nuevaTempFin}
                    onChange={(e) => setNuevaTempFin(e.target.value)}
                    style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                  />
                  <select
                    value={nuevaTempPlazoDias}
                    onChange={(e) => setNuevaTempPlazoDias(e.target.value)}
                    style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                  >
                    <option value="5">Plazo: 5 días</option>
                    <option value="7">Plazo: 7 días</option>
                    <option value="10">Plazo: 10 días</option>
                  </select>
                </div>
                <p style={{ fontSize: '12px', color: '#6b6b6b', margin: '-4px 0 10px 0' }}>
                  Plazo de inscripción: los jugadores tendrán ese número de días para anotarse antes del sorteo.
                </p>
                <button
                  onClick={crearTemporada}
                  disabled={creandoTemp}
                  style={{
                    background: creandoTemp ? '#ccc' : 'var(--color-court)', color: 'var(--color-chalk)', border: 'none',
                    padding: '10px 20px', borderRadius: '8px', cursor: creandoTemp ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 'bold'
                  }}
                >
                  {creandoTemp ? '⏳ Creando...' : '✅ Crear y activar'}
                </button>
                {nuevaTempMsg && (
                  <div style={{
                    marginTop: '10px', padding: '10px', borderRadius: '8px',
                    background: nuevaTempMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                    color: nuevaTempMsg.includes('✅') ? '#155724' : '#721c24',
                  }}>
                    {nuevaTempMsg}
                  </div>
                )}
              </div>

              {!temporadaActiva ? (
                <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '40px', textAlign: 'center', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  <div style={{ fontSize: '60px' }}>🎾</div>
                  <h2 style={{ color: 'var(--color-ink)' }}>No hay temporada activa</h2>
                  <p style={{ color: '#6b6b6b' }}>Crea una temporada con estado 'activa' antes de sortear el escalafón.</p>
                </div>
              ) : (
                <>
                  <div style={{
                    background: 'linear-gradient(165deg, #0f1b26 0%, #123a5c 55%, #1c7ec4 100%)',
                    borderRadius: '12px', padding: '28px 24px', marginBottom: '20px',
                    textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                  }}>
                    <p style={{
                      fontFamily: 'var(--font-mono)', color: 'var(--color-ball)', fontSize: '12px',
                      letterSpacing: '0.14em', textTransform: 'uppercase', margin: 0,
                    }}>
                      Temporada activa
                    </p>
                    <h2 style={{
                      fontFamily: 'var(--font-display)', fontWeight: 900, color: 'var(--color-chalk)',
                      fontSize: 'clamp(24px, 4vw, 34px)', margin: '6px 0 0 0',
                    }}>
                      {temporadaActiva.nombre}
                    </h2>
                    {temporadaActiva.fecha_inicio && temporadaActiva.fecha_fin && (
                      <p style={{
                        fontFamily: 'var(--font-mono)', color: 'rgba(247,243,234,0.8)', fontSize: '13px', marginTop: '10px',
                      }}>
                        {temporadaActiva.fecha_inicio} → {temporadaActiva.fecha_fin}
                      </p>
                    )}
                  </div>

                  <div style={{
                    background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px',
                    marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px' }}>
                      <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>
                        🎲 Sorteo de posiciones — {temporadaActiva.nombre}
                      </h3>
                      {!editandoTemp && (
                        <button
                          onClick={abrirEdicionTemporada}
                          style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '6px 12px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
                        >
                          ✏️ Editar nombre/fechas
                        </button>
                      )}
                    </div>

                    {temporadaActiva.fecha_limite_inscripcion && !editandoTemp && (() => {
                      const hoy = hoyEnCaracas()
                      const cerrado = hoy > temporadaActiva.fecha_limite_inscripcion
                      return (
                        <p style={{
                          fontSize: '13px', margin: '0 0 12px 0', fontWeight: 'bold',
                          color: cerrado ? '#c0392b' : '#28a745'
                        }}>
                          {cerrado
                            ? `🔒 Inscripción cerrada desde ${temporadaActiva.fecha_limite_inscripcion} — quien se anote ahora entra al final de la fila.`
                            : `🟢 Inscripción abierta hasta ${temporadaActiva.fecha_limite_inscripcion}`}
                        </p>
                      )
                    })()}

                    {editandoTemp && (
                      <div style={{ background: '#f8f9fa', borderRadius: '8px', padding: '16px', marginBottom: '16px' }}>
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '10px' }}>
                          <input
                            type="text"
                            value={editTempNombre}
                            onChange={(e) => setEditTempNombre(e.target.value)}
                            style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', flex: '1 1 200px' }}
                          />
                          <input
                            type="date"
                            value={editTempInicio}
                            onChange={(e) => setEditTempInicio(e.target.value)}
                            style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                          />
                          <input
                            type="date"
                            value={editTempFin}
                            onChange={(e) => setEditTempFin(e.target.value)}
                            style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                          />
                          <div>
                            <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block' }}>Límite de inscripción</label>
                            <input
                              type="date"
                              value={editTempLimite}
                              onChange={(e) => setEditTempLimite(e.target.value)}
                              style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px' }}
                            />
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            onClick={guardarEdicionTemporada}
                            disabled={guardandoEdicion}
                            style={{ background: guardandoEdicion ? '#ccc' : 'var(--color-court)', color: 'var(--color-chalk)', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: guardandoEdicion ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                          >
                            {guardandoEdicion ? '⏳ Guardando...' : '✅ Guardar cambios'}
                          </button>
                          <button
                            onClick={() => setEditandoTemp(false)}
                            style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
                          >
                            Cancelar
                          </button>
                        </div>
                        {editTempMsg && (
                          <div style={{ marginTop: '10px', padding: '8px 12px', borderRadius: '6px', background: '#f8d7da', color: '#721c24', fontSize: '13px' }}>
                            {editTempMsg}
                          </div>
                        )}
                      </div>
                    )}

                    <p style={{ color: '#666' }}>
                      {temporadaActiva.sorteo_realizado
                        ? 'El sorteo de esta temporada ya se realizó y quedó fijo — no puede repetirse. Para agregar jugadores tarde, usa "Agregar manualmente" abajo.'
                        : modoSorteoManual
                        ? 'Modo sorteo manual activado — a medida que saquen las pelotas en vivo, escríbele a cada jugador la posición que le tocó en la tabla de abajo. Cuando todos tengan su número, confirma con el botón al final de la tabla.'
                        : 'Todavía no se ha hecho el sorteo. Puedes sortear automáticamente (aleatorio) o en modo manual, escribiendo tú mismo la posición de cada jugador a medida que la sacan en vivo con las pelotas.'}
                    </p>
                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                      {!temporadaActiva.sorteo_realizado && !modoSorteoManual && (
                        <button
                          onClick={realizarSorteo}
                          disabled={sorteando || cerrando}
                          style={{
                            background: sorteando ? '#ccc' : '#e67e22', color: 'var(--color-chalk)', border: 'none',
                            padding: '12px 24px', borderRadius: '8px', cursor: sorteando ? 'not-allowed' : 'pointer',
                            fontSize: '15px', fontWeight: 'bold'
                          }}
                        >
                          {sorteando ? '⏳ Sorteando...' : '🎲 Sorteo automático (aleatorio)'}
                        </button>
                      )}
                      {!temporadaActiva.sorteo_realizado && (
                        <button
                          onClick={() => { setModoSorteoManual(!modoSorteoManual); setSorteoMsg('') }}
                          disabled={sorteando || cerrando}
                          style={{
                            background: modoSorteoManual ? '#6b6b6b' : 'none', color: modoSorteoManual ? 'white' : '#e67e22',
                            border: '2px solid #e67e22',
                            padding: '10px 22px', borderRadius: '8px', cursor: 'pointer',
                            fontSize: '15px', fontWeight: 'bold'
                          }}
                        >
                          {modoSorteoManual ? '✕ Cancelar sorteo manual' : '🎾 Sorteo manual (pelotas físicas)'}
                        </button>
                      )}
                      {!temporadaActiva.sorteo_realizado && (
                        <a
                          href="/admin/sorteo-show"
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            background: 'none', color: '#1c7ec4', border: '2px solid #1c7ec4', textDecoration: 'none',
                            padding: '10px 22px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center',
                            fontSize: '15px', fontWeight: 'bold'
                          }}
                        >
                          🎰 Sorteo con bombo (pantalla completa)
                        </a>
                      )}
                      <button
                        onClick={cerrarTemporada}
                        disabled={sorteando || cerrando}
                        style={{
                          background: cerrando ? '#ccc' : '#c0392b', color: 'var(--color-chalk)', border: 'none',
                          padding: '12px 24px', borderRadius: '8px', cursor: cerrando ? 'not-allowed' : 'pointer',
                          fontSize: '15px', fontWeight: 'bold'
                        }}
                      >
                        {cerrando ? '⏳ Cerrando...' : '🔒 Cerrar temporada'}
                      </button>
                      <button
                        onClick={() => eliminarTemporada(temporadaActiva.id, temporadaActiva.nombre)}
                        disabled={eliminandoTemp === temporadaActiva.id}
                        style={{
                          background: 'none', color: '#c0392b', border: '1px solid #c0392b',
                          padding: '12px 24px', borderRadius: '8px', cursor: eliminandoTemp === temporadaActiva.id ? 'not-allowed' : 'pointer',
                          fontSize: '15px', fontWeight: 'bold'
                        }}
                      >
                        {eliminandoTemp === temporadaActiva.id ? '⏳ Eliminando...' : '🗑️ Eliminar temporada'}
                      </button>
                    </div>
                    {sorteoMsg && (
                      <div style={{
                        marginTop: '14px', padding: '10px', borderRadius: '8px',
                        background: sorteoMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                        color: sorteoMsg.includes('✅') ? '#155724' : '#721c24',
                      }}>
                        {sorteoMsg}
                      </div>
                    )}

                    <div style={{ marginTop: '18px', paddingTop: '18px', borderTop: '1px solid #eee' }}>
                      <h4 style={{ color: 'var(--color-ink)', margin: '0 0 8px 0' }}>➕ Agregar jugador manualmente</h4>
                      <p style={{ fontSize: '13px', color: '#6b6b6b', margin: '0 0 10px 0' }}>
                        {temporadaActiva.sorteo_realizado
                          ? 'Para socios que se anotan tarde (después del plazo). Entran al final de su categoría/género, sin pasar por el sorteo.'
                          : 'Requiere que el jugador ya esté verificado y con el pago validado en esta temporada. Entra en el orden de inscripción — su posición real la definirá el sorteo cuando lo hagas.'}
                      </p>
                      {jugadoresDisponibles.length === 0 ? (
                        <p style={{ fontSize: '13px', color: '#6b6b6b' }}>Todos los socios activos ya están en el escalafón.</p>
                      ) : (
                        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                          <select
                              value={jugadorManualId}
                              onChange={(e) => setJugadorManualId(e.target.value)}
                              style={{ padding: '10px 12px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', flex: '1 1 240px' }}
                            >
                              <option value="">-- Selecciona un jugador --</option>
                              {jugadoresDisponibles.map((j) => (
                                <option key={j.id} value={j.id}>
                                  {j.nombre} ({CATEGORIAS.find(c => c.value === j.categoria)?.label} — {GENEROS.find(g => g.value === j.genero)?.label})
                                </option>
                              ))}
                            </select>
                            <button
                              onClick={agregarJugadorManual}
                              disabled={!jugadorManualId || agregandoManual}
                              style={{
                                background: !jugadorManualId || agregandoManual ? '#ccc' : 'var(--color-court)', color: 'var(--color-chalk)', border: 'none',
                                padding: '10px 18px', borderRadius: '8px', cursor: !jugadorManualId || agregandoManual ? 'not-allowed' : 'pointer',
                                fontSize: '14px', fontWeight: 'bold'
                              }}
                            >
                              {agregandoManual ? '⏳ Agregando...' : '✅ Agregar al escalafón'}
                            </button>
                          </div>
                        )}
                        {agregarManualMsg && (
                          <div style={{
                            marginTop: '10px', padding: '8px 12px', borderRadius: '6px', fontSize: '13px',
                            background: agregarManualMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                            color: agregarManualMsg.includes('✅') ? '#155724' : '#721c24',
                          }}>
                            {agregarManualMsg}
                          </div>
                        )}
                      </div>
                  </div>

                  {loading ? (
                    <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando escalafón...</div>
                  ) : Object.keys(ladderPreview).length === 0 ? (
                    <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '40px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                      {temporadaActiva.sorteo_realizado ? 'Todavía no hay posiciones asignadas.' : 'Todavía no hay jugadores anotados a esta temporada.'}
                    </div>
                  ) : (
                    <>
                      {!temporadaActiva.sorteo_realizado && (
                        <p style={{ fontSize: '13px', color: '#e67e22', fontWeight: 'bold', margin: '0 0 14px 0' }}>
                          🎲 El sorteo todavía no se ha hecho — el orden de abajo es solo el de inscripción, no es el ranking final.
                        </p>
                      )}
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px' }}>
                      {Object.entries(ladderPreview).map(([key, lista]) => {
                        const [catVal, genVal] = key.split('__')
                        const catLabel = CATEGORIAS.find(c => c.value === catVal)?.label || catVal
                        const genLabel = GENEROS.find(g => g.value === genVal)?.label || genVal
                        return (
                          <div key={key} style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                            <h4 style={{ color: 'var(--color-ink)', marginTop: 0 }}>{catLabel} — {genLabel}</h4>
                            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                              <thead>
                                <tr style={{ color: '#6b6b6b', textAlign: 'left' }}>
                                  <th style={{ padding: '2px 4px' }}>{temporadaActiva.sorteo_realizado ? '#' : 'Orden'}</th>
                                  <th style={{ padding: '2px 4px' }}>Jugador</th>
                                  <th style={{ padding: '2px 4px' }}>Inicial</th>
                                  <th style={{ padding: '2px 4px', textAlign: 'center' }}>PJ</th>
                                  <th style={{ padding: '2px 4px', textAlign: 'center' }}>G</th>
                                  <th style={{ padding: '2px 4px', textAlign: 'center' }}>P</th>
                                  <th style={{ padding: '2px 4px', textAlign: 'center' }}>NP</th>
                                  <th style={{ padding: '2px 4px' }}></th>
                                </tr>
                              </thead>
                              <tbody>
                                {lista.map((p: any) => {
                                  const inicial = p.posicion_inicial ?? p.posicion
                                  const diferencia = inicial - p.posicion
                                  const s = ladderStats[p.jugador_id] || { jugados: 0, ganados: 0, perdidos: 0, noPresentado: 0 }
                                  return (
                                    <tr key={p.id} style={{ borderTop: '1px solid #eee' }}>
                                      <td style={{ padding: '4px', fontWeight: 'bold', color: 'var(--color-ink)' }}>
                                        {modoSorteoManual ? (
                                          <input
                                            type="number"
                                            min="1"
                                            value={posicionesManualInput[p.jugador_id] || ''}
                                            onChange={(e) => setPosicionesManualInput({ ...posicionesManualInput, [p.jugador_id]: e.target.value })}
                                            placeholder="—"
                                            style={{ width: '48px', padding: '3px 4px', borderRadius: '4px', border: '1px solid #e67e22', fontSize: '13px', textAlign: 'center' }}
                                          />
                                        ) : (
                                          <span onClick={() => abrirTrayectoria(p.jugador_id)} style={{ cursor: 'pointer' }}>{p.posicion}</span>
                                        )}
                                      </td>
                                      <td
                                        onClick={() => abrirTrayectoria(p.jugador_id)}
                                        style={{ padding: '4px', color: '#333', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: '2px' }}
                                      >
                                        {p.jugadores?.nombre || 'Jugador'}
                                        {enStandby(p.jugador_id) && (
                                          <span style={{ marginLeft: '6px', fontSize: '10px', fontWeight: 'bold', color: '#e67e22', background: '#fff3cd', padding: '2px 5px', borderRadius: '8px' }}>
                                            🧳 hasta {formatearFechaCorta(instanteEnCaracas(standbyMap[p.jugador_id].fecha_fin), { mes: 'corto' })}
                                          </span>
                                        )}
                                      </td>
                                      <td style={{ padding: '4px', color: '#6b6b6b', fontSize: '12px' }}>
                                        #{inicial}
                                        {diferencia > 0 && <span style={{ color: '#28a745' }}> ▲{diferencia}</span>}
                                        {diferencia < 0 && <span style={{ color: '#c0392b' }}> ▼{Math.abs(diferencia)}</span>}
                                      </td>
                                      <td style={{ padding: '4px', textAlign: 'center' }}>{s.jugados}</td>
                                      <td style={{ padding: '4px', textAlign: 'center', color: '#28a745', fontWeight: 'bold' }}>{s.ganados}</td>
                                      <td style={{ padding: '4px', textAlign: 'center', color: '#c0392b' }}>{s.perdidos}</td>
                                      <td style={{ padding: '4px', textAlign: 'center', color: '#6b6b6b' }}>{s.noPresentado}</td>
                                      <td style={{ padding: '4px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                        {!standbyMap[p.jugador_id] && (
                                          <button
                                            onClick={() => activarStandbyAdmin(p.jugador_id, p.jugadores?.nombre || 'este jugador')}
                                            disabled={activandoStandbyId === p.jugador_id}
                                            title="Activar standby (viaje) — única vez por temporada"
                                            style={{
                                              background: 'none', border: 'none', color: activandoStandbyId === p.jugador_id ? '#ccc' : '#e67e22',
                                              cursor: activandoStandbyId === p.jugador_id ? 'not-allowed' : 'pointer', fontSize: '13px', padding: '2px 4px'
                                            }}
                                          >
                                            {activandoStandbyId === p.jugador_id ? '⏳' : '🧳'}
                                          </button>
                                        )}
                                        <button
                                          onClick={() => retirarDeEscalafon(p.id, p.jugadores?.nombre || 'este jugador')}
                                          disabled={retirandoPosicionId === p.id}
                                          title="Retirar del escalafón — usar si quedó en la categoría o género equivocado"
                                          style={{
                                            background: 'none', border: 'none', color: retirandoPosicionId === p.id ? '#ccc' : '#c0392b',
                                            cursor: retirandoPosicionId === p.id ? 'not-allowed' : 'pointer', fontSize: '13px', padding: '2px 4px'
                                          }}
                                        >
                                          {retirandoPosicionId === p.id ? '⏳' : '🗑️'}
                                        </button>
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )
                      })}
                    </div>
                    {modoSorteoManual && (
                      <div style={{ marginTop: '20px', textAlign: 'center' }}>
                        <button
                          onClick={confirmarSorteoManual}
                          disabled={guardandoSorteoManual}
                          style={{
                            background: guardandoSorteoManual ? '#ccc' : '#28a745', color: 'white', border: 'none',
                            padding: '14px 32px', borderRadius: '8px', cursor: guardandoSorteoManual ? 'not-allowed' : 'pointer',
                            fontSize: '16px', fontWeight: 'bold'
                          }}
                        >
                          {guardandoSorteoManual ? '⏳ Guardando...' : '✅ Confirmar sorteo manual completo'}
                        </button>
                        <p style={{ fontSize: '12px', color: '#6b6b6b', marginTop: '8px' }}>
                          Verifica que cada categoría/género tenga las posiciones 1 a N completas antes de confirmar — no se puede deshacer.
                        </p>
                      </div>
                    )}
                    </>
                  )}
                </>
              )}

              {/* HISTORIAL DE TEMPORADAS CERRADAS */}
              <div style={{ marginTop: '30px' }}>
                <h3 style={{ color: 'var(--color-ink)' }}>📜 Historial de escalafones cerrados</h3>
                {historial.length === 0 ? (
                  <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', textAlign: 'center', color: '#6b6b6b', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                    Todavía no hay temporadas cerradas.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {historial.map((t) => (
                      <div key={t.id} style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <button
                            onClick={() => verHistorialTemporada(t.id)}
                            style={{
                              flex: 1, textAlign: 'left', padding: '16px 20px', background: 'none', border: 'none',
                              cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center'
                            }}
                          >
                            <span style={{ fontWeight: '600', color: 'var(--color-ink)' }}>{t.nombre}</span>
                            <span style={{ fontSize: '13px', color: '#6b6b6b' }}>
                              {t.fecha_inicio} → {t.fecha_fin} {historialAbierto === t.id ? '▲' : '▼'}
                            </span>
                          </button>
                          <button
                            onClick={() => eliminarTemporada(t.id, t.nombre)}
                            disabled={eliminandoTemp === t.id}
                            style={{
                              background: 'none', border: 'none', color: '#c0392b', cursor: eliminandoTemp === t.id ? 'not-allowed' : 'pointer',
                              fontSize: '18px', padding: '16px 20px',
                            }}
                            title="Eliminar esta temporada por completo"
                          >
                            {eliminandoTemp === t.id ? '⏳' : '🗑️'}
                          </button>
                        </div>

                        {historialAbierto === t.id && (
                          <div style={{ padding: '0 20px 20px 20px' }}>
                            {!historialPosiciones[t.id] ? (
                              <p style={{ color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando...</p>
                            ) : Object.keys(historialPosiciones[t.id]).length === 0 ? (
                              <p style={{ color: '#6b6b6b' }}>No hubo posiciones registradas en esta temporada.</p>
                            ) : (
                              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '16px' }}>
                                {Object.entries(historialPosiciones[t.id]).map(([key, lista]) => {
                                  const [catVal, genVal] = key.split('__')
                                  const catLabel = CATEGORIAS.find(c => c.value === catVal)?.label || catVal
                                  const genLabel = GENEROS.find(g => g.value === genVal)?.label || genVal
                                  const stats = historialStats[t.id] || {}
                                  return (
                                    <div key={key} style={{ background: '#f8f9fa', borderRadius: '8px', padding: '14px' }}>
                                      <h5 style={{ margin: '0 0 8px 0', color: 'var(--color-ink)' }}>{catLabel} — {genLabel}</h5>
                                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                                        <thead>
                                          <tr style={{ color: '#6b6b6b', textAlign: 'left' }}>
                                            <th style={{ padding: '2px 4px' }}>#</th>
                                            <th style={{ padding: '2px 4px' }}>Jugador</th>
                                            <th style={{ padding: '2px 4px', textAlign: 'center' }}>PJ</th>
                                            <th style={{ padding: '2px 4px', textAlign: 'center' }}>G</th>
                                            <th style={{ padding: '2px 4px', textAlign: 'center' }}>P</th>
                                            <th style={{ padding: '2px 4px', textAlign: 'center' }}>NP</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {lista.map((p: any) => {
                                            const s = stats[p.jugador_id] || { jugados: 0, ganados: 0, perdidos: 0, noPresentado: 0 }
                                            return (
                                              <tr key={p.id} style={{ borderTop: '1px solid #e5e5e5' }}>
                                                <td style={{ padding: '4px', fontWeight: 'bold', color: 'var(--color-ink)' }}>{p.posicion}</td>
                                                <td
                                                  onClick={() => abrirTrayectoria(p.jugador_id)}
                                                  style={{ padding: '4px', color: '#333', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: '2px' }}
                                                >
                                                  {p.jugadores?.nombre || 'Jugador'}
                                                </td>
                                                <td style={{ padding: '4px', textAlign: 'center' }}>{s.jugados}</td>
                                                <td style={{ padding: '4px', textAlign: 'center', color: '#28a745', fontWeight: 'bold' }}>{s.ganados}</td>
                                                <td style={{ padding: '4px', textAlign: 'center', color: '#c0392b' }}>{s.perdidos}</td>
                                                <td style={{ padding: '4px', textAlign: 'center', color: '#6b6b6b' }}>{s.noPresentado}</td>
                                              </tr>
                                            )
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )
                                })}
                              </div>
                            )}

                            {historialPosiciones[t.id] && Object.keys(historialPosiciones[t.id]).length > 0 && (
                              <div style={{ marginTop: '20px' }}>
                                <h5 style={{ margin: '0 0 10px 0', color: 'var(--color-ink)' }}>🏆 Premios sugeridos (resultado final)</h5>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px' }}>
                                  {Object.entries(historialPosiciones[t.id]).map(([key, lista]) => {
                                    const [catVal, genVal] = key.split('__')
                                    const catLabel = CATEGORIAS.find(c => c.value === catVal)?.label || catVal
                                    const genLabel = GENEROS.find(g => g.value === genVal)?.label || genVal

                                    const campeon = (lista as any[]).find((p: any) => p.posicion === 1)

                                    const conProgreso = (lista as any[]).map((p: any) => ({
                                      ...p,
                                      progreso: (p.posicion_inicial ?? p.posicion) - p.posicion,
                                    }))
                                    const mayorProgreso = conProgreso.reduce(
                                      (max: any, p: any) => (!max || p.progreso > max.progreso ? p : max),
                                      null
                                    )

                                    return (
                                      <div key={key} style={{ background: '#fff', border: '1px solid #eee', borderRadius: '8px', padding: '12px 14px', borderTop: '3px solid var(--color-ball)' }}>
                                        <p style={{ margin: '0 0 8px 0', fontWeight: 'bold', color: 'var(--color-ink)', fontSize: '13px' }}>{catLabel} — {genLabel}</p>
                                        <p style={{ margin: '0 0 6px 0', fontSize: '13px' }}>
                                          🏆 <strong>Campeón:</strong> {campeon?.jugadores?.nombre || '—'}
                                        </p>
                                        <p style={{ margin: 0, fontSize: '13px' }}>
                                          📈 <strong>Mayor progreso:</strong> {mayorProgreso?.jugadores?.nombre || '—'}
                                          {mayorProgreso && mayorProgreso.progreso > 0 && (
                                            <span style={{ color: '#28a745', fontWeight: 'bold' }}> (+{mayorProgreso.progreso} posiciones)</span>
                                          )}
                                        </p>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TORNEO NAVIDAD */}
          {activeSection === 'torneo' && (
            <TorneoAdmin esAdminCompleto={!esAdminLimitado} />
          )}

          {/* PAGOS */}
          {activeSection === 'payments' && (
            <div>
              <div style={{ marginBottom: '16px' }}>
                <TasaBcv controlesAdmin={!esAdminLimitado} />
              </div>
              <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
                {([['escalera', '🎾 Escalera'], ['torneo', `🎄 Torneo${pagosTorneoPorValidar ? ` (${pagosTorneoPorValidar})` : ''}`], ['delegacion', '🏟️ Delegación'], ['recibos', '🧾 Todos los recibos']] as const).map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => setSubPagos(id)}
                    style={{
                      padding: '10px 18px', borderRadius: '8px', cursor: 'pointer', fontWeight: 'bold',
                      border: subPagos === id ? '2px solid var(--color-ink)' : '1px solid #ddd',
                      background: subPagos === id ? 'var(--color-ink)' : 'white',
                      color: subPagos === id ? 'white' : 'var(--color-ink)',
                    }}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {subPagos === 'torneo' ? (
                <PagosTorneo onCambio={setPagosTorneoPorValidar} />
              ) : subPagos === 'recibos' ? (
                <TodosLosRecibos />
              ) : subPagos === 'delegacion' ? (
                <Delegacion esAdminCompleto={!esAdminLimitado} adminNombre={session?.nombre || 'Administrador'} />
              ) : (
              <>
              <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>💳 Registrar pago</h3>
                <div style={{ display: 'flex', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' }}>
                  <div style={{ flex: '1 1 260px', background: '#f0f7fc', border: '1px solid rgba(28,126,196,0.2)', borderRadius: '8px', padding: '12px 16px', fontSize: '13px' }}>
                    <strong style={{ color: 'var(--color-ink)' }}>📱 Datos para Pago Móvil:</strong>{' '}
                    <span style={{ color: '#333' }}>YELITZA CONTRERAS · V-19.523.642 · 0412-7628281 · Banco BNC</span>
                  </div>
                </div>
                {!temporadaActivaPagos ? (
                  <p style={{ color: '#6b6b6b' }}>No hay una temporada activa en este momento.</p>
                ) : (
                  <>
                    <p style={{ color: '#6b6b6b', fontSize: '13px', margin: '0 0 16px 0' }}>
                      Temporada: <strong>{temporadaActivaPagos.nombre}</strong> — solo los jugadores con pago registrado aquí entran al sorteo.
                    </p>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '10px', marginBottom: '14px' }}>
                      <div>
                        <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>Jugador</label>
                        <select
                          value={pagoJugadorId}
                          onChange={(e) => setPagoJugadorId(e.target.value)}
                          style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                        >
                          <option value="">-- Selecciona --</option>
                          {jugadoresParaPago.filter((j) => !pagaronSet.has(j.id)).map((j) => (
                            <option key={j.id} value={j.id}>{j.nombre}</option>
                          ))}
                        </select>
                        <p style={{ fontSize: '11px', color: '#999', margin: '4px 0 0 0' }}>
                          Solo se muestran los que aún no tienen pago validado en esta temporada.
                        </p>
                      </div>
                      <div>
                        <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>Tipo de pago</label>
                        <select
                          value={pagoTipo}
                          onChange={(e) => setPagoTipo(e.target.value)}
                          style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                        >
                          <option value="pago_movil">Pago móvil</option>
                          <option value="transferencia">Transferencia</option>
                          <option value="efectivo">Efectivo</option>
                        </select>
                      </div>
                      <div>
                        <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>Monto ({monedaDe(pagoTipo)})</label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={pagoMontoCentavos ? formatearMontoDesdeCentavos(pagoMontoCentavos) : ''}
                          onChange={(e) => setPagoMontoCentavos(e.target.value.replace(/\D/g, '').slice(0, 12))}
                          placeholder="0,00"
                          style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>Fecha</label>
                        <input
                          type="date"
                          value={pagoFecha}
                          onChange={(e) => setPagoFecha(e.target.value)}
                          style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '13px', fontWeight: 600, color: '#555', display: 'block', marginBottom: '4px' }}>
                          {pagoTipo === 'efectivo' ? 'Seriales del billete' : 'Número de referencia'}
                        </label>
                        <input
                          type="text"
                          value={pagoReferencia}
                          onChange={(e) => setPagoReferencia(e.target.value)}
                          placeholder={pagoTipo === 'efectivo' ? 'Ej: AB1234567' : 'Ej: 000123456789'}
                          style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #ddd', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>
                    <button
                      onClick={registrarPago}
                      disabled={registrandoPago}
                      style={{
                        background: registrandoPago ? '#ccc' : 'var(--color-court)', color: 'white', border: 'none',
                        padding: '10px 20px', borderRadius: '8px', cursor: registrandoPago ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 'bold'
                      }}
                    >
                      {registrandoPago ? 'Registrando...' : '✅ Registrar pago'}
                    </button>
                    {pagoMsg && (
                      <div style={{
                        marginTop: '12px', padding: '10px', borderRadius: '8px', fontSize: '13px',
                        background: pagoMsg.includes('✅') ? '#d4edda' : '#f8d7da',
                        color: pagoMsg.includes('✅') ? '#155724' : '#721c24',
                      }}>
                        {pagoMsg}
                      </div>
                    )}
                  </>
                )}
              </div>

              {pagosPendientes.length > 0 && (
                <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', borderLeft: '4px solid #e67e22' }}>
                  <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>⏳ Pagos pendientes de validar</h3>
                  <p style={{ fontSize: '13px', color: '#6b6b6b', margin: '0 0 14px 0' }}>
                    Pagos reportados directamente por jugadores — revisa el comprobante con ellos y valida cuando confirmes que el pago sí se recibió.
                  </p>
                  <div className="table-scroll">
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                      <thead>
                        <tr style={{ color: '#6b6b6b', textAlign: 'left', borderBottom: '1px solid #eee' }}>
                          <th style={{ padding: '6px 10px' }}>Jugador</th>
                          <th style={{ padding: '6px 10px' }}>Tipo</th>
                          <th style={{ padding: '6px 10px' }}>Monto</th>
                          <th style={{ padding: '6px 10px' }}>Referencia</th>
                          <th style={{ padding: '6px 10px' }}>Fecha</th>
                          <th style={{ padding: '6px 10px', textAlign: 'center' }}>Acción</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagosPendientes.map((p) => (
                          <tr key={p.id} style={{ borderBottom: '1px solid #f5f5f5' }}>
                            <td style={{ padding: '8px 10px' }}>{p.jugadores?.nombre || 'Jugador'}</td>
                            <td style={{ padding: '8px 10px', textTransform: 'capitalize' }}>{p.tipo_pago.replace('_', ' ')}</td>
                            <td style={{ padding: '8px 10px', fontFamily: 'var(--font-mono)' }}>
                              {monedaDe(p.tipo_pago)} {Number(p.monto).toLocaleString(p.tipo_pago === 'efectivo' ? 'en-US' : 'es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td style={{ padding: '8px 10px', color: '#555' }}>{p.referencia || '—'}</td>
                            <td style={{ padding: '8px 10px', color: '#6b6b6b' }}>{p.fecha}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                              <button
                                onClick={() => validarPago(p.id)}
                                disabled={validandoPago === p.id || rechazandoPago === p.id}
                                style={{
                                  background: validandoPago === p.id ? '#ccc' : '#28a745', color: 'white', border: 'none',
                                  padding: '5px 12px', borderRadius: '6px', cursor: validandoPago === p.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold', marginRight: '6px'
                                }}
                              >
                                {validandoPago === p.id ? 'Validando...' : '✅ Validar'}
                              </button>
                              <button
                                onClick={() => rechazarPago(p.id)}
                                disabled={validandoPago === p.id || rechazandoPago === p.id}
                                style={{
                                  background: rechazandoPago === p.id ? '#ccc' : '#fee2e2', color: '#dc2626', border: 'none',
                                  padding: '5px 12px', borderRadius: '6px', cursor: rechazandoPago === p.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold'
                                }}
                              >
                                {rechazandoPago === p.id ? 'Rechazando...' : '❌ Rechazar'}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {temporadaActivaPagos && (
                <div style={{ background: 'var(--color-chalk)', borderRadius: '12px', padding: '24px', marginBottom: '20px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)' }}>
                  <h3 style={{ color: 'var(--color-ink)', marginTop: 0 }}>✅ Estado de pago de inscritos</h3>
                  {inscritos.length === 0 ? (
                    <p style={{ color: '#6b6b6b', fontSize: '13px' }}>Todavía no hay jugadores anotados en esta temporada.</p>
                  ) : (
                    <>
                      <p style={{ fontSize: '13px', color: '#555', margin: '0 0 14px 0' }}>
                        {inscritos.filter((j) => pagaronSet.has(j.jugador_id)).length} de {inscritos.length} inscritos tienen pago registrado.
                      </p>
                      <div className="table-scroll">
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                          <thead>
                            <tr style={{ color: '#6b6b6b', textAlign: 'left', borderBottom: '1px solid #eee' }}>
                              <th style={{ padding: '6px 10px' }}>Jugador</th>
                              <th style={{ padding: '6px 10px' }}>Categoría</th>
                              <th style={{ padding: '6px 10px' }}>Estado</th>
                            </tr>
                          </thead>
                          <tbody>
                            {inscritos.map((j: any) => {
                              const pagoValidado = pagosValidados.find((p) => p.jugador_id === j.jugador_id)
                              const pagoPendiente = pagosPendientes.find((p) => p.jugador_id === j.jugador_id)
                              return (
                                <tr key={j.jugador_id} style={{ borderBottom: '1px solid #f5f5f5' }}>
                                  <td
                                    onClick={() => abrirTrayectoria(j.jugador_id)}
                                    style={{ padding: '8px 10px', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: '2px' }}
                                  >
                                    {j.jugadores?.nombre || 'Jugador'}
                                  </td>
                                  <td style={{ padding: '8px 10px', color: '#5c5c5c' }}>
                                    {categoriaLabel(j.categoria)} — {GENEROS.find(g => g.value === j.genero)?.label}
                                  </td>
                                  <td style={{ padding: '8px 10px' }}>
                                    {pagoValidado ? (
                                      <span style={{ color: '#28a745', fontWeight: 'bold' }}>✅ Pagado (recibo #{pagoValidado.numero_recibo})</span>
                                    ) : pagoPendiente ? (
                                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <span style={{ color: '#e67e22', fontWeight: 'bold' }}>⏳ Pago reportado, pendiente de validar</span>
                                        <button
                                          onClick={() => validarPago(pagoPendiente.id)}
                                          disabled={validandoPago === pagoPendiente.id || rechazandoPago === pagoPendiente.id}
                                          style={{
                                            background: validandoPago === pagoPendiente.id ? '#ccc' : '#28a745', color: 'white', border: 'none',
                                            padding: '4px 10px', borderRadius: '6px', cursor: validandoPago === pagoPendiente.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold'
                                          }}
                                        >
                                          {validandoPago === pagoPendiente.id ? 'Validando...' : '✅ Validar'}
                                        </button>
                                        <button
                                          onClick={() => rechazarPago(pagoPendiente.id)}
                                          disabled={validandoPago === pagoPendiente.id || rechazandoPago === pagoPendiente.id}
                                          style={{
                                            background: rechazandoPago === pagoPendiente.id ? '#ccc' : '#fee2e2', color: '#dc2626', border: 'none',
                                            padding: '4px 10px', borderRadius: '6px', cursor: rechazandoPago === pagoPendiente.id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold'
                                          }}
                                        >
                                          {rechazandoPago === pagoPendiente.id ? 'Rechazando...' : '❌ Rechazar'}
                                        </button>
                                      </span>
                                    ) : (
                                      <span style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                        <span style={{ color: '#c0392b', fontWeight: 'bold' }}>❌ Sin pago</span>
                                        {recordatoriosDe(j.jugador_id).length > 0 && (
                                          <span style={{ color: '#e67e22', fontSize: '12px' }}>
                                            📧 {recordatoriosDe(j.jugador_id).length} recordatorio{recordatoriosDe(j.jugador_id).length > 1 ? 's' : ''}
                                            {' · último '}
                                            {new Date(recordatoriosDe(j.jugador_id)[0].enviado_at).toLocaleDateString('es-ES', { timeZone: 'America/Caracas' })}
                                          </span>
                                        )}
                                        <button
                                          onClick={() => notificarPagoPendiente(j.jugador_id)}
                                          disabled={notificando === j.jugador_id}
                                          style={{
                                            background: notificando === j.jugador_id ? '#ccc' : '#e67e22', color: 'white', border: 'none',
                                            padding: '4px 10px', borderRadius: '6px', cursor: notificando === j.jugador_id ? 'not-allowed' : 'pointer', fontSize: '12px', fontWeight: 'bold'
                                          }}
                                        >
                                          {notificando === j.jugador_id ? 'Enviando...' : '📧 Notificar'}
                                        </button>
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              <div className="pagos-imprimible" style={{ background: 'var(--color-chalk)', borderRadius: '12px', boxShadow: '0 2px 10px rgba(0,0,0,0.08)', overflow: 'hidden' }}>
                <div style={{ padding: '20px 20px 0 20px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px' }}>
                  <div>
                    <h3 style={{ color: 'var(--color-ink)', margin: 0 }}>📋 Pagos validados</h3>
                    <p style={{ fontSize: '12px', color: '#6b6b6b', marginTop: '4px' }}>{rangoTexto}</p>
                    {pagosFiltrados.length > 0 && (
                      <p style={{ fontSize: '13px', color: '#555', marginTop: '6px' }}>
                        Total Bs. (pago móvil + transferencia): <strong>Bs. {totalesPorMoneda.bolivares.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                        {' · '}
                        Total $ (efectivo): <strong>$ {totalesPorMoneda.dolares.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</strong>
                      </p>
                    )}
                  </div>
                  {pagosValidados.length > 0 && (
                    <div className="no-imprimir" style={{ display: 'flex', gap: '8px', alignItems: 'flex-end', flexWrap: 'wrap' }}>
                      <div>
                        <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block', marginBottom: '2px' }}>Desde</label>
                        <input
                          type="date"
                          value={filtroFechaDesde}
                          onChange={(e) => setFiltroFechaDesde(e.target.value)}
                          style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                        />
                      </div>
                      <div>
                        <label style={{ fontSize: '11px', color: '#6b6b6b', display: 'block', marginBottom: '2px' }}>Hasta</label>
                        <input
                          type="date"
                          value={filtroFechaHasta}
                          onChange={(e) => setFiltroFechaHasta(e.target.value)}
                          style={{ padding: '6px 8px', borderRadius: '6px', border: '1px solid #ddd', fontSize: '13px' }}
                        />
                      </div>
                      {(filtroFechaDesde || filtroFechaHasta) && (
                        <button
                          onClick={() => { setFiltroFechaDesde(''); setFiltroFechaHasta('') }}
                          style={{ background: 'none', border: '1px solid #ccc', color: '#555', padding: '6px 10px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Limpiar
                        </button>
                      )}
                      <button
                        onClick={exportarExcel}
                        style={{ background: '#28a745', color: 'white', border: 'none', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                      >
                        📊 Exportar a Excel
                      </button>
                      <button
                        onClick={imprimirPagos}
                        style={{ background: 'var(--color-court)', color: 'white', border: 'none', padding: '8px 14px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 'bold' }}
                      >
                        🖨️ Imprimir / PDF
                      </button>
                    </div>
                  )}
                </div>
                {loadingPagos ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }} className="loading-row"><span className="spinner" /> Cargando pagos...</div>
                ) : pagosFiltrados.length === 0 ? (
                  <div style={{ textAlign: 'center', padding: '40px', color: '#6b6b6b' }}>
                    {pagosValidados.length === 0 ? 'Todavía no hay pagos validados.' : 'No hay pagos en el rango de fechas seleccionado.'}
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'var(--color-court)', color: 'var(--color-chalk)' }}>
                          <th style={{ padding: '10px 16px', textAlign: 'left' }}>Recibo</th>
                          <th style={{ padding: '10px 16px', textAlign: 'left' }}>Jugador</th>
                          <th style={{ padding: '10px 16px', textAlign: 'left' }}>Tipo</th>
                          <th style={{ padding: '10px 16px', textAlign: 'left' }}>Monto</th>
                          <th style={{ padding: '10px 16px', textAlign: 'left' }}>Referencia</th>
                          <th style={{ padding: '10px 16px', textAlign: 'left' }}>Fecha</th>
                          <th className="no-imprimir" style={{ padding: '10px 16px', textAlign: 'center' }}>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagosFiltrados.map((p, i) => (
                          <tr key={p.id} style={{ borderBottom: '1px solid #f0f0f0', background: i % 2 === 0 ? 'var(--color-chalk)' : '#fafafa' }}>
                            <td style={{ padding: '10px 16px', fontFamily: 'var(--font-mono)', fontWeight: 'bold' }}>#{p.numero_recibo}</td>
                            <td style={{ padding: '10px 16px' }}>{p.jugadores?.nombre || 'Jugador'}</td>
                            <td style={{ padding: '10px 16px', fontSize: '13px', textTransform: 'capitalize' }}>{p.tipo_pago.replace('_', ' ')}</td>
                            <td style={{ padding: '10px 16px', fontFamily: 'var(--font-mono)' }}>
                              {editandoMontoPagoId === p.id ? (
                                <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                  <input
                                    type="number"
                                    step="0.01"
                                    min="0"
                                    value={nuevoMontoInput}
                                    onChange={(e) => setNuevoMontoInput(e.target.value)}
                                    style={{ width: '90px', padding: '4px 6px', borderRadius: '4px', border: '1px solid #ddd', fontSize: '13px' }}
                                    autoFocus
                                  />
                                  <button
                                    onClick={() => guardarNuevoMonto(p.id)}
                                    disabled={guardandoMonto}
                                    style={{ background: '#28a745', color: 'white', border: 'none', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}
                                  >
                                    {guardandoMonto ? '...' : '✅'}
                                  </button>
                                  <button
                                    onClick={() => setEditandoMontoPagoId(null)}
                                    style={{ background: 'none', border: '1px solid #ccc', padding: '4px 8px', borderRadius: '4px', cursor: 'pointer', fontSize: '11px' }}
                                  >
                                    ✕
                                  </button>
                                </div>
                              ) : (
                                <>
                                  {monedaDe(p.tipo_pago)} {Number(p.monto).toLocaleString(p.tipo_pago === 'efectivo' ? 'en-US' : 'es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                  <button
                                    onClick={() => abrirEdicionMonto(p)}
                                    className="no-imprimir"
                                    title="Editar monto"
                                    style={{ background: 'none', border: 'none', color: '#999', cursor: 'pointer', fontSize: '11px', marginLeft: '6px' }}
                                  >
                                    ✏️
                                  </button>
                                </>
                              )}
                            </td>
                            <td style={{ padding: '10px 16px', fontSize: '13px', color: '#555' }}>{p.referencia || '—'}</td>
                            <td style={{ padding: '10px 16px', fontSize: '13px', color: '#6b6b6b' }}>{p.fecha}</td>
                            <td className="no-imprimir" style={{ padding: '10px 16px', textAlign: 'center' }}>
                              <button
                                onClick={() => eliminarPago(p.id)}
                                style={{ background: '#fee2e2', color: '#dc2626', border: 'none', padding: '5px 10px', borderRadius: '6px', cursor: 'pointer', fontSize: '12px' }}
                              >
                                🗑️
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr style={{ borderTop: '2px solid var(--color-ink)', fontWeight: 'bold' }}>
                          <td colSpan={3} style={{ padding: '12px 16px', textAlign: 'right' }}>TOTALES</td>
                          <td colSpan={4} style={{ padding: '12px 16px', fontFamily: 'var(--font-mono)' }}>
                            Bs. {totalesPorMoneda.bolivares.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            {'   ·   '}
                            $ {totalesPorMoneda.dolares.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>
              </>
              )}
            </div>
          )}

        </div>
      </div>

      {reagendarModal && (
        <div
          onClick={() => !reagendando && setReagendarModal(null)}
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15,27,38,0.85)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px', zIndex: 1000, cursor: 'zoom-out',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--color-chalk)', borderRadius: '12px', borderTop: '3px solid var(--color-ball)',
              padding: '28px', maxWidth: '420px', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.4)', cursor: 'default',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 900, color: 'var(--color-ink)', fontSize: '20px', margin: 0 }}>
                🗓️ Reagendar reto
              </h3>
              <button
                onClick={() => setReagendarModal(null)}
                disabled={reagendando}
                style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#999', lineHeight: 1 }}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>
            <p style={{ fontSize: '13px', color: '#6b6b6b', margin: '6px 0 18px 0' }}>
              {reagendarModal.retador?.nombre || '—'} vs {reagendarModal.retado?.nombre || '—'}
            </p>

            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#333', marginBottom: '6px' }}>
              Nueva fecha y hora (hora de Venezuela)
            </label>
            <input
              type="datetime-local"
              value={reagendarFecha}
              onChange={(e) => setReagendarFecha(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', marginBottom: '16px' }}
            />

            <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#333', marginBottom: '6px' }}>
              Cancha
            </label>
            <select
              value={reagendarCancha}
              onChange={(e) => setReagendarCancha(e.target.value)}
              style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', marginBottom: '16px' }}
            >
              <option value="HGV1">HGV 1</option>
              <option value="HGV2">HGV 2</option>
              <option value="FORANEA">Foránea</option>
            </select>

            {reagendarCancha === 'FORANEA' && (
              <>
                <label style={{ display: 'block', fontSize: '12px', fontWeight: 'bold', color: '#333', marginBottom: '6px' }}>
                  Nombre de la cancha foránea
                </label>
                <input
                  type="text"
                  value={reagendarNombreForanea}
                  onChange={(e) => setReagendarNombreForanea(e.target.value)}
                  style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '2px solid #ddd', fontSize: '14px', marginBottom: '16px' }}
                />
              </>
            )}

            {reagendarError && (
              <p style={{ background: '#f8d7da', color: '#721c24', padding: '10px 12px', borderRadius: '8px', fontSize: '13px', marginBottom: '16px' }}>
                ❌ {reagendarError}
              </p>
            )}

            <div style={{ display: 'flex', gap: '10px', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setReagendarModal(null)}
                disabled={reagendando}
                style={{ background: 'none', border: '1px solid #ddd', color: '#555', padding: '8px 16px', borderRadius: '8px', cursor: 'pointer', fontSize: '13px' }}
              >
                Cancelar
              </button>
              <button
                onClick={confirmarReagendar}
                disabled={reagendando || !reagendarFecha}
                style={{ background: reagendando ? '#ccc' : 'var(--color-court)', color: 'var(--color-chalk)', border: 'none', padding: '8px 16px', borderRadius: '8px', cursor: reagendando ? 'not-allowed' : 'pointer', fontSize: '13px', fontWeight: 'bold' }}
              >
                {reagendando ? 'Guardando…' : 'Confirmar reagendo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {jugadorModal && (
        <div
          onClick={() => setJugadorModal(null)}
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15,27,38,0.85)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px', zIndex: 1000, cursor: 'zoom-out',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: 'var(--color-chalk)', borderRadius: '12px', borderTop: '3px solid var(--color-ball)',
              padding: '28px', maxWidth: '380px', width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.4)', cursor: 'default',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <div>
                <h3 style={{ fontFamily: 'var(--font-display)', fontWeight: 900, color: 'var(--color-ink)', fontSize: '22px', margin: 0 }}>
                  {jugadorModal.nombre || 'Cargando…'}
                </h3>
                {jugadorModal.categoria && (
                  <p style={{ fontFamily: 'var(--font-mono)', color: 'var(--color-court)', fontSize: '11px', letterSpacing: '0.08em', textTransform: 'uppercase', margin: '4px 0 0 0' }}>
                    {CATEGORIAS.find(c => c.value === jugadorModal.categoria)?.label} — {GENEROS.find(g => g.value === jugadorModal.genero)?.label}
                  </p>
                )}
              </div>
              <button
                onClick={() => setJugadorModal(null)}
                style={{ background: 'none', border: 'none', fontSize: '22px', cursor: 'pointer', color: '#999', lineHeight: 1 }}
                aria-label="Cerrar"
              >
                ×
              </button>
            </div>

            <div style={{ marginTop: '18px' }}>
              {cargandoTrayectoriaModal ? (
                <p className="loading-row" style={{ fontSize: '13px', color: '#6b6b6b' }}><span className="spinner" /> Cargando trayectoria…</p>
              ) : !trayectoriaModal || trayectoriaModal.jugados === 0 ? (
                <p style={{ fontSize: '13px', color: '#6b6b6b' }}>Todavía no tiene partidos registrados.</p>
              ) : (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px' }}>
                    {[
                      { key: 'temporadas', label: 'Temporadas', valor: trayectoriaModal.temporadas },
                      { key: 'jugados', label: 'Jugados', valor: trayectoriaModal.jugados },
                      { key: 'ganados', label: 'Ganados', valor: trayectoriaModal.ganados, color: '#28a745' },
                      { key: 'perdidos', label: 'Perdidos', valor: trayectoriaModal.perdidos, color: '#c0392b' },
                      { key: 'pct', label: '% Victorias', valor: `${trayectoriaModal.porcentajeVictorias}%` },
                      { key: 'mejor', label: 'Mejor pos.', valor: trayectoriaModal.mejorPosicion ? `#${trayectoriaModal.mejorPosicion}` : '—' },
                    ].map((item) => {
                      const esClicable = item.key === 'temporadas' || item.key === 'ganados'
                      return (
                        <div
                          key={item.label}
                          onClick={() => esClicable && setPanelModalAbierto(panelModalAbierto === item.key ? null : item.key)}
                          style={{
                            background: panelModalAbierto === item.key ? 'rgba(28,126,196,0.14)' : 'rgba(28,126,196,0.06)',
                            border: '1px solid rgba(28,126,196,0.15)',
                            borderRadius: '8px', padding: '10px', textAlign: 'center',
                            cursor: esClicable ? 'pointer' : 'default',
                          }}
                        >
                          <div style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '18px', color: item.color || 'var(--color-ink)' }}>
                            {item.valor}
                          </div>
                          <div style={{ fontSize: '10px', color: '#6b6b6b', marginTop: '2px' }}>
                            {item.label}{esClicable && ' 🔍'}
                          </div>
                        </div>
                      )
                    })}
                  </div>

                  {panelModalAbierto === 'temporadas' && (
                    <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                      {trayectoriaModal.temporadasDetalle.map((t: any, i: number) => (
                        <div key={i} style={{ background: '#fafafa', border: '1px solid #eee', borderRadius: '6px', padding: '8px 12px', fontSize: '11px' }}>
                          <strong>{t.nombre}</strong> — {CATEGORIAS.find(c => c.value === t.categoria)?.label} / {GENEROS.find(g => g.value === t.genero)?.label}
                          <br />
                          <span style={{ color: '#6b6b6b' }}>
                            Posición final #{t.posicion} (inicial #{t.posicionInicial}) · {t.fechaInicio} al {t.fechaFin}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {panelModalAbierto === 'ganados' && (
                    <div style={{ marginTop: '12px', display: 'flex', flexDirection: 'column', gap: '6px', maxHeight: '220px', overflowY: 'auto' }}>
                      {trayectoriaModal.partidosGanadosDetalle.map((p: any, i: number) => (
                        <div key={i} style={{ background: '#fafafa', border: '1px solid #eee', borderRadius: '6px', padding: '8px 12px', fontSize: '11px' }}>
                          vs <strong>{p.oponente}</strong> — <span style={{ fontFamily: 'var(--font-mono)' }}>{p.marcador}</span>
                          <br />
                          <span style={{ color: '#6b6b6b' }}>{p.temporada} · {p.fecha ? new Date(p.fecha).toLocaleDateString('es-ES', { timeZone: 'America/Caracas' }) : ''}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {carnetAmpliado && (
        <div
          onClick={() => setCarnetAmpliado(null)}
          style={{
            position: 'fixed', inset: 0, backgroundColor: 'rgba(15,27,38,0.9)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: '20px', zIndex: 1100, cursor: 'zoom-out',
          }}
        >
          <img
            src={carnetAmpliado}
            alt="Carné de socio ampliado"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '90vw', maxHeight: '85vh', objectFit: 'contain', borderRadius: '6px', cursor: 'default' }}
          />
        </div>
      )}
    </div>
  )
}
