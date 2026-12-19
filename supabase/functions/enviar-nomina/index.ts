import { createClient } from 'npm:@supabase/supabase-js@2'
import { encodeBase64 } from 'jsr:@std/encoding@1/base64'

// Envía por email con Brevo (claves en Avisos → Email) o, si no, con Resend (secretos RESEND_API_KEY y EMAIL_FROM)
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const MESES = ['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre']

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const { data: u } = await admin.auth.getUser(token)
    if (!u?.user) return json({ error: 'No autenticado' }, 401)
    const { data: yo } = await admin.from('trabajadores').select('rol').eq('user_id', u.user.id).eq('activo', true).maybeSingle()
    if (yo?.rol !== 'directora') return json({ error: 'Solo dirección puede enviar nóminas' }, 403)
    const { data: aj } = await admin.from('avisos_ajustes').select('brevo_key, email_from').eq('id', 1).maybeSingle()
    const key = Deno.env.get('RESEND_API_KEY')
    const brevo = aj?.brevo_key && aj?.email_from
    const from = Deno.env.get('EMAIL_FROM') || 'Casa Club <onboarding@resend.dev>'
    if (!brevo && !key) return json({ error: 'El email aún no está configurado (Avisos → Email). La nómina ya está en la app y la persona la ve en Mis nóminas.' })
    const { doc_id } = await req.json()
    const { data: d } = await admin.from('nominas_docs').select('*, trabajadores(nombre, email)').eq('id', doc_id).maybeSingle()
    if (!d) return json({ error: 'Nómina no encontrada' })
    const email = d.trabajadores?.email
    if (!email) return json({ error: 'Esta persona no tiene email en su ficha' })
    const { data: file, error: e1 } = await admin.storage.from('nominas').download(d.archivo)
    if (e1) return json({ error: e1.message })
    const mes = new Date(d.mes + 'T12:00:00')
    const nombreMes = `${MESES[mes.getMonth()]} ${mes.getFullYear()}`
    const asunto = `Tu nómina de ${nombreMes} · Casa Club`
    const html = `<p>Hola ${d.trabajadores.nombre},</p><p>Te adjuntamos tu nómina de <strong>${nombreMes}</strong>. También la tienes en la app de Casa Club, en Nóminas → Mis nóminas.</p><p>Un saludo,<br>Dirección Casa Club</p>`
    const adjunto = encodeBase64(new Uint8Array(await file.arrayBuffer()))
    const nombreFichero = `Nomina-${nombreMes.replace(' ', '-')}.pdf`
    let r: Response
    if (brevo) {
      const m = String(aj.email_from).match(/^(.*)<(.+)>$/)
      const sender = m ? { name: m[1].trim() || 'Casa Club', email: m[2].trim() } : { name: 'Casa Club', email: String(aj.email_from).trim() }
      r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': aj.brevo_key, 'Content-Type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ sender, to: [{ email }], subject: asunto, htmlContent: html, attachment: [{ name: nombreFichero, content: adjunto }] }) })
    } else {
      r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [email], subject: asunto, html, attachments: [{ filename: nombreFichero, content: adjunto }] }) })
    }
    if (!r.ok) return json({ error: 'Error al enviar: ' + (await r.text()) })
    await admin.from('nominas_docs').update({ enviado_en: new Date().toISOString() }).eq('id', d.id)
    return json({ ok: true })
  } catch (e) {
    return json({ error: String(e?.message || e) }, 500)
  }
})
