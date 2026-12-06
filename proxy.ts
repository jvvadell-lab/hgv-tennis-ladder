import { NextRequest, NextResponse } from 'next/server'
import { unsealData } from 'iron-session'
import { leerMantenimiento } from './lib/mantenimientoServidor'

export async function proxy(req: NextRequest) {
  const p = req.nextUrl.pathname
  if (p === '/login' || p === '/api/login' || p === '/api/logout' || p === '/api/admin/mantenimiento' || p.startsWith('/api/cron/')) return NextResponse.next()
  const secret = process.env.SESSION_SECRET
  const cookie = req.cookies.get('hgv_session')?.value
  if (secret && cookie) {
    try {
      const session = await unsealData<{role?: string; id?: string; nombre?: string}>(cookie, {password: secret, ttl: 60*60*24*30})
      if (session.role === 'admin' && session.id && session.nombre) return NextResponse.next()
    } catch { /* invalid session */ }
  }
  const activo = await leerMantenimiento().catch(() => process.env.HGV_MAINTENANCE === '1')
  if (!activo) return NextResponse.next()
  if (p === '/admin' || p.startsWith('/admin/')) return NextResponse.redirect(new URL('/login?next=/admin', req.url))
  const headers = {'Cache-Control': 'no-store', 'Retry-After': '3600'}
  if (p.startsWith('/api/')) return NextResponse.json({error:'Portal temporalmente en mantenimiento'}, {status:503, headers})
  return new NextResponse('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Copa Navidad HGV 2026</title><body style="margin:0;background:#102b57;color:white;font-family:system-ui;display:grid;place-items:center;min-height:100vh;text-align:center"><main style="padding:32px;max-width:580px"><img src="/logo-hgv.png" alt="HGV" width="100"><h2 style="color:#ffd43b">COPA NAVIDAD HGV 2026</h2><h1>Estamos preparando la fase final</h1><p>La Comisión de Tenis está organizando la programación de las semifinales y finales.</p><p>Próximamente estará disponible el calendario actualizado.</p><p>Gracias por su comprensión.</p><a style="color:#ffd43b" href="/login?next=/admin">Acceso administrativo</a></main></body></html>', {status:503,headers:{...headers,'Content-Type':'text/html; charset=utf-8'}})
}

export const config = {matcher:['/((?!_next/static|_next/image|favicon.ico|icons/|logo-hgv.png|manifest.json|sw.js).*)']}
