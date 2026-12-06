'use client'

import { useEffect, useState } from 'react'

export default function MantenimientoAdmin() {
  const [activo, setActivo] = useState<boolean | null>(null)
  const [ocupado, setOcupado] = useState(true)
  const [error, setError] = useState('')

  async function cargar(nuevoEstado?: boolean) {
    setOcupado(true)
    setError('')
    try {
      const respuesta = await fetch('/api/admin/mantenimiento', {
        cache: 'no-store',
        ...(nuevoEstado === undefined ? {} : {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ activo: nuevoEstado }),
        }),
      })
      const estado = await respuesta.json()
      if (!respuesta.ok) throw new Error(estado.error)
      setActivo(estado.activo)
    } catch (causa) {
      setActivo(null)
      setError(causa instanceof Error ? causa.message : 'No se pudo consultar el estado.')
    } finally {
      setOcupado(false)
    }
  }

  useEffect(() => { void cargar() }, [])

  function cambiar() {
    if (activo === null) return
    const mensaje = activo
      ? '¿Desactivar el mantenimiento y reabrir el portal público?'
      : '¿Activar el mantenimiento y suspender el acceso al portal público?'
    if (window.confirm(mensaje)) void cargar(!activo)
  }

  return (
    <section style={{ padding: 24, background: 'var(--color-chalk)', borderRadius: 12 }}>
      <h3 style={{ marginTop: 0 }}>Mantenimiento del portal público</h3>
      <p role="status">{activo === null ? (ocupado ? 'Consultando estado…' : 'Estado no disponible') : activo ? 'Mantenimiento activo' : 'Portal público abierto'}</p>
      {error && <p role="alert">{error}</p>}
      <button type="button" disabled={ocupado}
        onClick={activo === null ? () => void cargar() : cambiar}
        style={{ background: 'var(--color-court)', color: 'white', padding: '8px 14px', borderRadius: 6 }}>
        {activo === null ? 'Consultar estado' : activo ? 'Desactivar mantenimiento' : 'Activar mantenimiento'}
      </button>
    </section>
  )
}
