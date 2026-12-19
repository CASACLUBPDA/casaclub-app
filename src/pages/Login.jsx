import { useState } from 'react'
import { supabase } from '../supabase'
import { traducirError } from '../lib'

export default function Login() {
  const [modo, setModo] = useState('entrar')
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const url = window.location.origin + window.location.pathname

  async function enviar(e) {
    e.preventDefault(); setErr(null); setMsg(null); setBusy(true)
    try {
      if (modo === 'entrar') {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim().toLowerCase(), password: pass })
        if (error) throw error
      } else if (modo === 'activar') {
        if (pass.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres')
        const { data, error } = await supabase.auth.signUp({ email: email.trim().toLowerCase(), password: pass, options: { emailRedirectTo: url } })
        if (error) throw error
        if (!data.session) setMsg('Te hemos enviado un email para confirmar la cuenta. Ábrelo y después entra con tu contraseña.')
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: url + '#/perfil' })
        if (error) throw error
        setMsg('Si el email existe, te llegará un enlace para cambiar la contraseña.')
      }
    } catch (e) { setErr(traducirError(e.message)) }
    setBusy(false)
  }
  return (
    <div className="login-fondo"><div className="login">
      <div className="sello"><img src="./logo.svg" alt="Casa Club" /></div>
      <p className="lema">Platja d'Aro · Costa Brava · App del equipo</p>
      <div className="card">
        <div className="tabs">
          <button className={modo === 'entrar' ? 'on' : ''} onClick={() => setModo('entrar')}>Entrar</button>
          <button className={modo === 'activar' ? 'on' : ''} onClick={() => setModo('activar')}>Activar mi cuenta</button>
        </div>
        <form onSubmit={enviar}>
          {modo === 'activar' && <p className="mut">Usa el mismo email que diste a dirección. Si no está en la lista, pídeles que lo añadan.</p>}
          {modo === 'recuperar' && <p className="mut">Escribe tu email y te mandamos un enlace para poner una contraseña nueva.</p>}
          <label>Email</label>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          {modo !== 'recuperar' && <><label>Contraseña</label>
            <input type="password" required value={pass} onChange={(e) => setPass(e.target.value)} autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} /></>}
          {err && <div className="error">{err}</div>}
          {msg && <div className="okmsg">{msg}</div>}
          <div style={{ marginTop: '1rem' }}><button className="btn" style={{ width: '100%' }} disabled={busy}>{modo === 'entrar' ? 'Entrar' : modo === 'activar' ? 'Crear mi cuenta' : 'Enviar enlace'}</button></div>
        </form>
        {modo === 'entrar' && <p style={{ textAlign: 'center' }}><a href="#" onClick={(e) => { e.preventDefault(); setModo('recuperar') }} className="mut">He olvidado mi contraseña</a></p>}
      </div>
    </div></div>
  )
}
