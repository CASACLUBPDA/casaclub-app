import { createClient } from 'npm:@supabase/supabase-js@2'

// Avisos de Casa Club (todo gratis):
//  - revisar: lo llama pg_cron cada 5 min; avisa a dirección por Telegram y email si alguien no ha fichado a su hora
//    o si se ha dejado la salida sin fichar (y le recuerda al trabajador por email)
//  - equipo: dirección/encargados avisan por email a todo el personal (horarios o programación publicados)
//  - telegram-buscar: busca los chats que han escrito al bot para darlos de alta
//  - probar: envía un mensaje de prueba
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-token' }
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!))
const APP = 'https://casaclubpda.github.io/casaclub-app/'

async function telegram(token: string | null, chats: { id: number }[], texto: string) {
  if (!token || !chats?.length) return 0
  let n = 0
  for (const c of chats) {
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chat_id: c.id, text: texto, parse_mode: 'HTML' }) })
    if (r.ok) n++
  }
  return n
}

// Brevo (300 emails/día gratis). Se envía en copia oculta, en grupos de 50.
async function email(key: string | null, from: string | null, para: string[], asunto: string, html: string) {
  if (!key || !from || !para.length) return 0
  const m = from.match(/^(.*)<(.+)>$/)
  const sender = m ? { name: m[1].trim() || 'Casa Club', email: m[2].trim() } : { name: 'Casa Club', email: from.trim() }
  let n = 0
  for (let i = 0; i < para.length; i += 50) {
    const grupo = para.slice(i, i + 50)
    const r = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ sender, to: [sender], bcc: grupo.map((e) => ({ email: e })), subject: asunto, htmlContent: html }),
    })
    if (!r.ok) throw new Error('Email: ' + (await r.text()))
    n += grupo.length
  }
  return n
}

const plantilla = (titulo: string, cuerpo: string) => `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;background:#FFFDF2;border-radius:14px;overflow:hidden;border:1px solid #e7e2cf">
<div style="background:#141110;color:#fff;padding:18px 22px;font-size:20px;font-weight:bold">Casa Club</div>
<div style="padding:20px 22px;color:#1a1a1a"><h2 style="margin:0 0 10px">${esc(titulo)}</h2>${cuerpo}
<p style="margin-top:22px"><a href="${APP}" style="background:#EC6B24;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Abrir la app</a></p></div></div>`

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
    const { data: aj } = await admin.from('avisos_ajustes').select('*').eq('id', 1).single()
    const body = await req.json().catch(() => ({}))
    const accion = body.accion || 'revisar'

    // ---- Llamada del cron (token propio, sin usuario) ----
    if (accion === 'revisar') {
      if (req.headers.get('x-cron-token') !== aj.cron_token) return json({ error: 'No autorizado' }, 401)
      if (!aj.alertas_activas) return json({ ok: true, desactivado: true })
      // Salidas sin fichar: avisa a dirección y recuerda al trabajador (una sola vez por fichaje)
      let salidas = 0
      const { data: sal } = await admin.rpc('salidas_pendientes')
      const nuevas = (sal || []).filter((x: any) => !x.avisado)
      if (nuevas.length) {
        const h = (t: string) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
        const ls = nuevas.map((x: any) => `• <b>${esc(x.trabajador)}</b>, entró a las ${h(x.entrada)} y sigue sin fichar la salida`)
        await telegram(aj.telegram_token, aj.telegram_chats, `🚪 <b>Salida sin fichar</b>:\n${ls.join('\n')}`)
        try { await email(aj.brevo_key, aj.email_from, aj.emails_alerta || [], `🚪 ${nuevas.length === 1 ? nuevas[0].trabajador + ' no ha fichado la salida' : nuevas.length + ' salidas sin fichar'}`, plantilla('Salidas sin fichar', `<p>${ls.join('<br>')}</p>`)) } catch (_) { /* sigue */ }
        const { data: mails } = await admin.from('trabajadores').select('id, email').in('id', nuevas.map((x: any) => x.trabajador_id))
        for (const m of mails || []) {
          if (!m.email) continue
          try { await email(aj.brevo_key, aj.email_from, [m.email], 'Te has olvidado de fichar la salida', plantilla('¿Has fichado la salida?', '<p>Tu fichaje de esta noche sigue abierto. Entra en la app y ficha la salida, o avisa a dirección de la hora a la que saliste.</p>')) } catch (_) { /* sigue */ }
        }
        await admin.from('avisos_salida').insert(nuevas.map((x: any) => ({ fichaje_id: x.fichaje_id })))
        salidas = nuevas.length
      }
      const { data: tarde, error } = await admin.rpc('retrasos_pendientes', { p_margen: aj.minutos_margen })
      if (error) throw error
      if (!tarde?.length) return json({ ok: true, avisos: 0, salidas })
      const hora = (t: string) => new Date(t).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Madrid' })
      const lineas = tarde.map((t: any) => `• <b>${esc(t.trabajador)}</b> (${esc(t.zona || 'sin zona')}), entraba a las ${hora(t.inicio)}`)
      const texto = `⏰ <b>Sin fichar</b> (más de ${aj.minutos_margen} min tarde):\n${lineas.join('\n')}`
      await telegram(aj.telegram_token, aj.telegram_chats, texto)
      try { await email(aj.brevo_key, aj.email_from, aj.emails_alerta || [], `⏰ ${tarde.length === 1 ? tarde[0].trabajador + ' no ha fichado' : tarde.length + ' personas sin fichar'}`, plantilla('Personal sin fichar', `<p>${lineas.join('<br>')}</p>`)) } catch (_) { /* Telegram ya ha avisado */ }
      await admin.from('avisos_retraso').insert(tarde.map((t: any) => ({ horario_id: t.horario_id })))
      return json({ ok: true, avisos: tarde.length })
    }

    // ---- Resto: usuario de la app ----
    const token = (req.headers.get('Authorization') || '').replace('Bearer ', '')
    const { data: u } = await admin.auth.getUser(token)
    if (!u?.user) return json({ error: 'No autenticado' }, 401)
    const { data: yo } = await admin.from('trabajadores').select('id, rol, nombre, hace_recuento').eq('user_id', u.user.id).eq('activo', true).maybeSingle()

    // El office avisa a Marina (encargada de pedidos) de que tiene un recuento nuevo
    if (accion === 'recuento') {
      if (!yo || !(yo.hace_recuento || yo.rol === 'directora')) return json({ error: 'No tienes permiso' }, 403)
      const { data: r } = await admin.from('recuentos').select('id, nombre, estado, nota').eq('id', body.id).maybeSingle()
      if (!r || r.estado !== 'enviado') return json({ ok: true, enviados: 0 })
      const txt = `📦 <b>Recuento de stock</b> de ${esc(r.nombre || 'office')} listo para preparar pedidos.${r.nota ? '\n📝 ' + esc(r.nota) : ''}`
      await telegram(aj.telegram_token, aj.telegram_chats, txt)
      const { data: marina } = await admin.from('trabajadores').select('email').eq('id', 1).maybeSingle()
      try { if (marina?.email) await email(aj.brevo_key, aj.email_from, [marina.email], 'Nuevo recuento de stock', plantilla('Nuevo recuento de stock', `<p>${esc(r.nombre || 'El office')} ha enviado un recuento para preparar los pedidos.</p>${r.nota ? '<p>📝 ' + esc(r.nota) + '</p>' : ''}`)) } catch (_) { /* Telegram ya ha avisado */ }
      return json({ ok: true })
    }

    if (!yo || !['directora', 'encargado'].includes(yo.rol)) return json({ error: 'No tienes permiso' }, 403)

    if (accion === 'equipo') {
      if (!aj.brevo_key || !aj.email_from) return json({ error: 'El email aún no está configurado. Dirección lo activa en Ajustes → Avisos.' })
      const tipo = body.tipo === 'programacion' ? 'programacion' : 'horarios'
      const asunto = String(body.asunto || (tipo === 'horarios' ? 'Ya están los nuevos horarios' : 'Nueva programación de fiestas')).slice(0, 150)
      const mensaje = String(body.mensaje || '').slice(0, 2000)
      const { data: gente } = await admin.from('trabajadores').select('email').eq('activo', true).not('email', 'is', null)
      const para = [...new Set((gente || []).map((g: any) => g.email.trim().toLowerCase()).filter((e: string) => e.includes('@')))]
      const cuerpo = `<p>${esc(mensaje || (tipo === 'horarios' ? 'Hemos publicado los horarios. Entra en la app para ver tus turnos.' : 'Hemos publicado la programación. Entra en la app para verla.')).replace(/\n/g, '<br>')}</p>`
      const n = await email(aj.brevo_key, aj.email_from, para, `Casa Club · ${asunto}`, plantilla(asunto, cuerpo))
      await admin.from('avisos_equipo').insert({ tipo, asunto, enviados: n, created_by: yo.id })
      return json({ ok: true, enviados: n })
    }

    if (yo.rol !== 'directora') return json({ error: 'Solo dirección' }, 403)

    if (accion === 'telegram-buscar') {
      if (!aj.telegram_token) return json({ error: 'Primero guarda el token del bot' })
      const r = await fetch(`https://api.telegram.org/bot${aj.telegram_token}/getUpdates`)
      const d = await r.json()
      if (!d.ok) return json({ error: 'Telegram: ' + (d.description || 'token no válido') })
      const chats: Record<string, { id: number; nombre: string }> = {}
      for (const x of d.result || []) { const c = x.message?.chat; if (c) chats[c.id] = { id: c.id, nombre: [c.first_name, c.last_name].filter(Boolean).join(' ') || c.title || String(c.id) } }
      return json({ ok: true, chats: Object.values(chats) })
    }

    if (accion === 'probar') {
      const t = await telegram(aj.telegram_token, aj.telegram_chats, '✅ Prueba de avisos de Casa Club. Si lees esto, las alertas de fichaje llegarán aquí.')
      let e = 0, errEmail = null
      try { e = await email(aj.brevo_key, aj.email_from, aj.emails_alerta || [], 'Prueba de avisos · Casa Club', plantilla('Prueba de avisos', '<p>Si lees esto, las alertas de fichaje llegarán a este email.</p>')) } catch (x) { errEmail = String(x) }
      return json({ ok: true, telegram: t, email: e, errEmail })
    }
    return json({ error: 'Acción desconocida' }, 400)
  } catch (e) {
    return json({ error: String((e as Error)?.message || e) }, 500)
  }
})
