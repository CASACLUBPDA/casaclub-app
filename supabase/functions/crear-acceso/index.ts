import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })

function genPass() {
  const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'
  const r = crypto.getRandomValues(new Uint32Array(10))
  return 'Casa-' + Array.from(r, (x) => a[x % a.length]).join('')
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const { data: u } = await admin.auth.getUser(token)
    if (!u?.user) return json({ error: 'No autenticado' }, 401)
    const { data: yo } = await admin.from('trabajadores').select('rol').eq('user_id', u.user.id).eq('activo', true).maybeSingle()
    if (yo?.rol !== 'directora') return json({ error: 'Solo la directora puede crear accesos' }, 403)
    const { trabajador_id } = await req.json()
    const { data: t } = await admin.from('trabajadores').select('*').eq('id', trabajador_id).maybeSingle()
    if (!t) return json({ error: 'Trabajador no encontrado' })
    if (!t.email) return json({ error: 'Añade primero un email a la ficha' })
    if (t.user_id) return json({ mensaje: 'Ya tiene cuenta' })
    const email = String(t.email).trim().toLowerCase()
    const password = genPass()
    const { data: c, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (error) {
      if (/already|registered|exists/i.test(error.message)) return json({ error: 'Ese email ya tiene una cuenta. Pídele que entre con su contraseña (o que use "He olvidado mi contraseña").' })
      return json({ error: error.message })
    }
    await admin.from('trabajadores').update({ user_id: c.user.id }).eq('id', t.id)
    return json({ email, password })
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500)
  }
})
