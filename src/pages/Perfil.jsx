import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga } from '../ui'
import { ROLES, TIPO_PAGO, fmtEur, q, traducirError } from '../lib'

export default function Perfil() {
  const { me } = useApp()
  const { data: priv } = useCarga(() => q(supabase.from('trabajadores_privado').select('*').eq('trabajador_id', me.id).maybeSingle()), [me.id])
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('')
  const [msg, setMsg] = useState(null); const [err, setErr] = useState(null)
  async function cambiar(e) {
    e.preventDefault(); setMsg(null); setErr(null)
    if (p1.length < 8) return setErr('Mínimo 8 caracteres')
    if (p1 !== p2) return setErr('Las contraseñas no coinciden')
    const { error } = await supabase.auth.updateUser({ password: p1 })
    if (error) setErr(traducirError(error.message)); else { setMsg('Contraseña cambiada'); setP1(''); setP2('') }
  }
  return (
    <>
      <h1>Mi perfil</h1>
      <div className="grid g2">
        <div className="card">
          <h3>{me.nombre} {me.apellidos}</h3>
          <p className="mut">{me.puesto || '—'} · {me.zona || '—'} · {ROLES[me.rol]?.split(':')[0]}</p>
          <p>Email: <strong>{me.email || '—'}</strong></p>
          {!['externo', 'gestoria'].includes(me.rol) && <p>Tarifa: <strong>{fmtEur(me.precio)}</strong> ({TIPO_PAGO[me.tipo_pago]})</p>}
          {priv && <p className="mut">DNI: {priv.dni || '—'} · Nº SS: {priv.num_ss || '—'}<br />Cuenta: {priv.iban || '—'}</p>}
          <p className="mut">Si algún dato no es correcto, avisa a dirección.</p>
        </div>
        <form className="card" onSubmit={cambiar}>
          <h3>Cambiar contraseña</h3>
          <label>Nueva contraseña</label><input type="password" value={p1} onChange={(e) => setP1(e.target.value)} autoComplete="new-password" />
          <label>Repítela</label><input type="password" value={p2} onChange={(e) => setP2(e.target.value)} autoComplete="new-password" />
          {err && <div className="error">{err}</div>}{msg && <div className="okmsg">{msg}</div>}
          <div style={{ marginTop: '.8rem' }}><button className="btn">Guardar</button></div>
        </form>
      </div>
    </>
  )
}
