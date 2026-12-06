import { supabaseServer } from './supabaseServer'

export async function leerMantenimiento(db = supabaseServer()) {
  const { data, error } = await db.from('portal_mantenimiento')
    .select('activo').eq('id', true).abortSignal(AbortSignal.timeout(2500)).single()
  if (error) throw error
  return data.activo as boolean
}
