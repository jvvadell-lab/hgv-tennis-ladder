import { NextResponse } from 'next/server'
import { leerMantenimiento } from '@/lib/mantenimientoServidor'
import { esAdminCompleto, getSession } from '@/lib/session'
import { supabaseServer } from '@/lib/supabaseServer'

async function gestionar(req?: Request) {
  const responder = (body: object, status = 200) =>
    NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } })

  try {
    const session = await getSession()
    if (!session || !esAdminCompleto(session)) return responder({ error: 'Acceso reservado a administradores autorizados' }, 403)
    const db = supabaseServer()
    const { data: admin, error: errorAdmin } = await db.from('administradores')
      .select('nivel').eq('id', session.id).maybeSingle()
    if (errorAdmin) throw errorAdmin
    if (!admin || (admin.nivel && admin.nivel !== 'completo')) return responder({ error: 'Acceso reservado a administradores autorizados' }, 403)
    if (!req) return responder({ activo: await leerMantenimiento(db) })

    const body = await req.json().catch(() => null)
    if (typeof body?.activo !== 'boolean') return responder({ error: 'Estado inválido' }, 400)
    const { data, error } = await db.from('portal_mantenimiento').update({ activo: body.activo })
      .eq('id', true).eq('activo', !body.activo).select('activo').maybeSingle()
    if (error) throw error
    if (data) return responder({ activo: data.activo })
    return responder({ activo: await leerMantenimiento(db) })
  } catch (error) {
    console.error('Error al gestionar el mantenimiento del portal', error)
    return responder({ error: 'No se pudo consultar o guardar el estado de mantenimiento' }, 503)
  }
}

export async function GET() {
  return gestionar()
}

export async function PATCH(req: Request) {
  return gestionar(req)
}
