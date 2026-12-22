import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error } from '../ui'
import { q } from '../lib'

async function llamar(body) {
  const { data, error } = await supabase.functions.invoke('avisos', { body })
  if (error) throw new Error(error.message)
  if (data?.error) throw new Error(data.error)
  return data
}

// Margen para avisar de una salida sin fichar
function MargenSalida() {
  const { data, recargar } = useCarga(() => q(supabase.rpc('margen_salida')), [])
  const [v, setV] = useState(null); const [ok, setOk] = useState(false)
  async function guardar() { await q(supabase.rpc('margen_salida_guardar', { p_min: Number(v ?? data) || 60 })); setOk(true); recargar() }
  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>🚪 Salida sin fichar</h2>
      <p className="mut">Si alguien sigue "dentro" pasado este tiempo desde el final de su turno (o, si su turno es hasta fin de sesión, desde el cierre de la fiesta; si no hay, desde las 07:00), os avisa y le recuerda a la persona que fiche la salida. En la app sale marcado en rojo en Fichaje.</p>
      <div className="fila" style={{ alignItems: 'end' }}>
        <div><label>Avisar a los (minutos)</label><input type="number" min="0" step="15" value={v ?? data ?? 60} onChange={(e) => { setV(e.target.value); setOk(false) }} style={{ width: 120 }} /></div>
        <button className="btn sec peq" onClick={guardar}>Guardar</button>{ok && <span className="chip entregado">Guardado</span>}
      </div>
    </div>
  )
}

// Botón para avisar por email a todo el equipo (en Horarios y Programación)
export function AvisarEquipo({ tipo }) {
  const { es } = useApp()
  const [abierto, setAbierto] = useState(false)
  const [v, setV] = useState({ asunto: tipo === 'horarios' ? 'Ya están los nuevos horarios' : 'Nueva programación de fiestas', mensaje: '' })
  const [estado, setEstado] = useState(null)
  const [err, setErr] = useState(null)
  if (!es.gestor) return null
  async function enviar() {
    setErr(null); setEstado('enviando')
    try { const r = await llamar({ accion: 'equipo', tipo, ...v }); setEstado(`Enviado a ${r.enviados} personas ✓`) } catch (e) { setErr(e.message); setEstado(null) }
  }
  return (
    <>
      <button className="btn sec peq" onClick={() => { setAbierto(true); setEstado(null) }}>📣 Avisar al equipo</button>
      {abierto && (
        <Modal titulo="Avisar a todo el equipo por email" onClose={() => setAbierto(false)}>
          <p className="mut">Se envía un email a todas las personas activas que tienen email en su ficha, con un botón para abrir la app.</p>
          <label>Asunto</label><input value={v.asunto} onChange={(e) => setV({ ...v, asunto: e.target.value })} />
          <label>Mensaje (opcional)</label>
          <textarea rows={4} value={v.mensaje} onChange={(e) => setV({ ...v, mensaje: e.target.value })} placeholder={tipo === 'horarios' ? 'Hemos publicado los horarios. Entra en la app para ver tus turnos.' : 'Hemos publicado la programación. Entra en la app para verla.'} />
          <Error msg={err} />
          {estado && estado !== 'enviando' && <div className="okmsg">{estado}</div>}
          <div style={{ marginTop: '1rem' }}><button className="btn" onClick={enviar} disabled={estado === 'enviando'}>{estado === 'enviando' ? 'Enviando…' : 'Enviar a todo el equipo'}</button></div>
        </Modal>)}
    </>
  )
}

export default function Avisos() {
  const { data: est, recargar } = useCarga(() => q(supabase.rpc('avisos_estado')), [])
  const [tg, setTg] = useState('')
  const [brevo, setBrevo] = useState('')
  const [from, setFrom] = useState(null)
  const [emails, setEmails] = useState(null)
  const [margen, setMargen] = useState(null)
  const [chats, setChats] = useState(null)
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)
  if (!est) return null
  const guardar = async (p, texto = 'Guardado ✓') => { setErr(null); setMsg(null); try { await q(supabase.rpc('avisos_guardar', { p })); setMsg(texto); recargar() } catch (e) { setErr(e.message) } }
  const buscar = async () => { setErr(null); try { const r = await llamar({ accion: 'telegram-buscar' }); setChats(r.chats.map((c) => ({ ...c, sel: true }))) } catch (e) { setErr(e.message) } }
  const probar = async () => {
    setErr(null); setMsg('Enviando prueba…')
    try { const r = await llamar({ accion: 'probar' }); setMsg(`Prueba enviada: ${r.telegram} chat(s) de Telegram, ${r.email} email(s).${r.errEmail ? ' Error de email: ' + r.errEmail : ''}`) } catch (e) { setErr(e.message); setMsg(null) }
  }
  return (
    <>
      <h1>Avisos</h1>
      <p className="mut">Cada 5 minutos la app revisa los turnos. Si alguien no ha fichado {est.minutos_margen} minutos después de su hora de entrada, os llega una alerta (una sola vez por turno).</p>
      {msg && <div className="okmsg">{msg}</div>}
      <Error msg={err} />

      <div className="card">
        <div className="fila entre"><h2 style={{ margin: 0 }}>Alertas de fichaje</h2>
          <label className="fila" style={{ margin: 0, color: 'var(--tinta)' }}><input type="checkbox" style={{ width: 'auto' }} checked={est.alertas_activas} onChange={(e) => guardar({ alertas_activas: e.target.checked })} /> Activadas</label></div>
        <div className="fila" style={{ alignItems: 'end' }}>
          <div><label>Avisar si no ha fichado a los (minutos)</label><input type="number" min="5" step="5" value={margen ?? est.minutos_margen} onChange={(e) => setMargen(e.target.value)} style={{ width: 120 }} /></div>
          <button className="btn sec peq" onClick={() => guardar({ minutos_margen: Number(margen) || 15 })}>Guardar</button>
          <button className="btn peq" onClick={probar}>Enviar prueba</button>
        </div>
      </div>
      <MargenSalida />

      <div className="card">
        <h2>📱 Telegram {est.telegram ? <span className="chip entregado">conectado</span> : <span className="chip pendiente">sin conectar</span>}</h2>
        <ol style={{ paddingLeft: '1.2rem', lineHeight: 1.6 }}>
          <li>En Telegram, abre <a href="https://t.me/BotFather" target="_blank" rel="noreferrer"><strong>@BotFather</strong></a>, escribe <code>/newbot</code> y ponle un nombre (por ejemplo "Casa Club Avisos").</li>
          <li>Te dará un <strong>token</strong> (algo como <code>123456:ABC-…</code>). Pégalo aquí y guarda.</li>
          <li>Tú, Marta y Oscar abrid el bot nuevo y escribidle "hola".</li>
          <li>Pulsa <strong>Buscar chats</strong>, marca quién recibe las alertas y guarda.</li>
        </ol>
        <div className="fila"><input type="password" placeholder={est.telegram ? 'Token guardado (pega uno nuevo para cambiarlo)' : 'Token del bot'} value={tg} onChange={(e) => setTg(e.target.value)} style={{ flex: 1, minWidth: 220 }} />
          <button className="btn sec peq" onClick={() => { guardar({ telegram_token: tg }, 'Token guardado ✓'); setTg('') }} disabled={!tg}>Guardar token</button>
          <button className="btn peq" onClick={buscar} disabled={!est.telegram}>Buscar chats</button></div>
        {chats && <div style={{ marginTop: '.6rem' }}>
          {chats.length === 0 && <p className="mut">Nadie ha escrito todavía al bot. Escribidle "hola" y vuelve a buscar.</p>}
          {chats.map((c, i) => <label key={c.id} className="fila" style={{ margin: 0, color: 'var(--tinta)' }}><input type="checkbox" style={{ width: 'auto' }} checked={c.sel} onChange={(e) => setChats(chats.map((x, j) => (j === i ? { ...x, sel: e.target.checked } : x)))} /> {c.nombre}</label>)}
          {chats.length > 0 && <button className="btn peq" style={{ marginTop: '.5rem' }} onClick={() => { guardar({ telegram_chats: chats.filter((c) => c.sel).map(({ id, nombre }) => ({ id, nombre })) }); setChats(null) }}>Guardar quién recibe alertas</button>}
        </div>}
        {est.telegram_chats?.length > 0 && <p className="mut">Reciben alertas: {est.telegram_chats.map((c) => c.nombre).join(', ')}</p>}
      </div>

      <div className="card">
        <h2>✉️ Email {est.email ? <span className="chip entregado">conectado</span> : <span className="chip pendiente">sin conectar</span>}</h2>
        <p className="mut">Sirve para las alertas de fichaje y para avisar a todo el equipo cuando publicáis horarios o programación. Se usa Brevo, gratis hasta 300 emails al día.</p>
        <ol style={{ paddingLeft: '1.2rem', lineHeight: 1.6 }}>
          <li>Crea una cuenta gratis en <a href="https://www.brevo.com" target="_blank" rel="noreferrer">brevo.com</a>.</li>
          <li>En <em>Senders</em>, añade y verifica el email desde el que saldrán los avisos.</li>
          <li>En <em>SMTP & API → API Keys</em>, crea una clave y pégala aquí.</li>
        </ol>
        <div className="grid g2">
          <div><label>Clave API de Brevo</label><input type="password" placeholder={est.email ? 'Clave guardada (pega una nueva para cambiarla)' : 'xkeysib-…'} value={brevo} onChange={(e) => setBrevo(e.target.value)} /></div>
          <div><label>Email remitente (verificado en Brevo)</label><input value={from ?? est.email_from ?? ''} onChange={(e) => setFrom(e.target.value)} placeholder="Casa Club <avisos@…>" /></div>
        </div>
        <label>Emails que reciben las alertas de fichaje (separados por comas)</label>
        <input value={emails ?? (est.emails_alerta || []).join(', ')} onChange={(e) => setEmails(e.target.value)} />
        <div style={{ marginTop: '.7rem' }}><button className="btn peq" onClick={() => {
          const p = { email_from: from ?? est.email_from ?? '', emails_alerta: (emails ?? (est.emails_alerta || []).join(',')).split(/[,;\s]+/).filter((x) => x.includes('@')) }
          if (brevo) p.brevo_key = brevo
          guardar(p); setBrevo('')
        }}>Guardar email</button></div>
      </div>
    </>
  )
}
