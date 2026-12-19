import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../ui'
import { fmtHora, horasEntre, traducirError } from '../lib'

export default function FicharBoton({ onCambio }) {
  const { me } = useApp()
  const [abierto, setAbierto] = useState(undefined)
  const [ahora, setAhora] = useState(new Date())
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  async function cargar() {
    const { data } = await supabase.from('fichajes').select('*').eq('trabajador_id', me.id).is('salida', null).order('entrada', { ascending: false }).limit(1)
    setAbierto(data?.[0] || null)
  }
  useEffect(() => { cargar(); const t = setInterval(() => setAhora(new Date()), 1000); return () => clearInterval(t) // eslint-disable-next-line
  }, [])
  async function fichar() {
    setErr(null); setBusy(true)
    const { error } = abierto ? await supabase.rpc('fichar_salida') : await supabase.rpc('fichar_entrada', { p_nota: null })
    if (error) setErr(traducirError(error.message))
    await cargar(); setBusy(false); onCambio && onCambio()
  }
  if (abierto === undefined) return <div className="card">…</div>
  const h = abierto ? horasEntre(abierto.entrada, ahora) : 0
  return (
    <div className="card" style={{ textAlign: 'center' }}>
      <div className="reloj">{ahora.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
      <p className="mut">{abierto ? `Dentro desde las ${fmtHora(abierto.entrada)} · ${Math.floor(h)} h ${Math.round((h % 1) * 60)} min` : 'Ahora mismo estás fuera'}</p>
      <button className={'btn grande ' + (abierto ? 'rojo' : 'verde')} onClick={fichar} disabled={busy}>
        {abierto ? 'Fichar SALIDA' : 'Fichar ENTRADA'}
      </button>
      {err && <div className="error">{err}</div>}
    </div>
  )
}
