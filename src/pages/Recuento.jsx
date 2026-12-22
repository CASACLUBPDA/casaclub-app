import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Error, Vacio } from '../ui'
import { q, fmtFecha, fmtHora } from '../lib'
import { unidadesDe, unidadInicial } from './Pedidos'

const ESTADO = { borrador: ['A medias', 'pendiente'], enviado: ['Enviado a Marina', 'preparando'], recibido: ['Recibido', 'entregado'] }
const cuando = (t) => `${fmtFecha(t)} ${fmtHora(t)}`

// Recuento de stock para preparar pedidos: lo hace quien tenga permiso (Ebert) y lo envía a Marina. Sin precios.
function Contar({ recuento, onClose }) {
  const { data: productos } = useCarga(() => q(supabase.from('productos').select('id, nombre, categoria').order('categoria').order('nombre')), [])
  const { data: previos } = useCarga(() => recuento?.id ? q(supabase.from('recuento_items').select('*').eq('recuento_id', recuento.id)) : Promise.resolve([]), [recuento?.id])
  const [marcas, setMarcas] = useState(null)
  const [nota, setNota] = useState(recuento?.nota || '')
  const [buscar, setBuscar] = useState('')
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false); const [ok, setOk] = useState(null)
  const m0 = marcas ?? Object.fromEntries((previos || []).map((i) => [i.producto_id, { cantidad: String(Number(i.cantidad)), unidad: i.unidad }]))
  const marca = (p, k, v) => setMarcas({ ...m0, [p.id]: { cantidad: '', unidad: unidadInicial(p.categoria), ...m0[p.id], [k]: v } })
  const filtrados = (productos || []).filter((p) => !buscar || p.nombre.toLowerCase().includes(buscar.toLowerCase()))
  const cats = [...new Set(filtrados.map((p) => p.categoria || 'Otros'))]
  const contados = Object.values(m0).filter((x) => Number(x.cantidad) > 0).length
  async function guardar(enviar) {
    setErr(null); setBusy(true)
    try {
      const items = Object.entries(m0).filter(([, x]) => x.cantidad !== '' && Number(x.cantidad) >= 0).map(([id, x]) => ({ producto_id: Number(id), cantidad: Number(x.cantidad), unidad: x.unidad }))
      if (enviar && !confirm(`¿Enviar el recuento a Marina? (${contados} productos contados)`)) { setBusy(false); return }
      const id = await q(supabase.rpc('recuento_guardar', { p_id: recuento?.id || null, p_items: items, p_nota: nota, p_enviar: enviar }))
      if (enviar) { supabase.functions.invoke('avisos', { body: { accion: 'recuento', id } }).catch(() => {}); onClose(true, 'Recuento enviado a Marina ✓') }
      else { setOk('Guardado. Puedes seguir más tarde.'); onClose(false, null, id) }
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const Unidades = ({ opciones, valor, onChange }) => opciones.length > 1
    ? <div className="tabs" style={{ margin: 0, flexWrap: 'nowrap' }}>{opciones.map((u) => <button key={u} className={valor === u ? 'on' : ''} onClick={() => onChange(u)} style={{ padding: '.25rem .6rem', fontSize: '.8rem' }}>{u}</button>)}</div>
    : <span className="mut" style={{ fontSize: '.85rem' }}>{opciones[0]}</span>
  return (
    <div className="card">
      <div className="fila entre"><h3 style={{ margin: 0 }}>{recuento?.id ? `Recuento empezado el ${cuando(recuento.creado_en)}` : 'Nuevo recuento'}</h3><span className="chip">{contados} contados</span></div>
      <p className="mut">Apunta lo que queda de cada producto. Puedes guardarlo a medias y seguir luego. Cuando acabes, pulsa «Enviar a Marina».</p>
      <input placeholder="Buscar producto…" value={buscar} onChange={(e) => setBuscar(e.target.value)} style={{ marginBottom: '.5rem' }} />
      <div style={{ border: '1px solid #e6dfcf', borderRadius: 10, padding: '.2rem .6rem' }}>
        {cats.map((c) => (
          <div key={c}>
            <h3 style={{ margin: '.7rem 0 .3rem', fontSize: '.95rem' }}>{c}</h3>
            {filtrados.filter((p) => (p.categoria || 'Otros') === c).map((p) => {
              const x = m0[p.id] || {}
              return (
                <div key={p.id} className="fila entre" style={{ flexWrap: 'nowrap', padding: '.3rem 0', borderBottom: '1px solid #f0ead9', fontWeight: x.cantidad !== undefined && x.cantidad !== '' ? 700 : 400 }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{p.nombre}</span>
                  <input type="number" min="0" step="0.5" inputMode="decimal" placeholder="—" value={x.cantidad ?? ''} onChange={(e) => marca(p, 'cantidad', e.target.value)} style={{ width: 60, flexShrink: 0 }} />
                  <Unidades opciones={unidadesDe(p.categoria)} valor={x.unidad || unidadInicial(p.categoria)} onChange={(u) => marca(p, 'unidad', u)} />
                </div>)
            })}
          </div>))}
      </div>
      <label>Nota para Marina (opcional)</label><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: falta hielo para el sábado" />
      <Error msg={err} />{ok && <div className="okmsg">{ok}</div>}
      <div className="fila" style={{ marginTop: '1rem', position: 'sticky', bottom: 0, background: 'var(--fondo, #FFFDF2)', padding: '.6rem 0' }}>
        <button className="btn sec" onClick={() => guardar(false)} disabled={busy}>Guardar a medias</button>
        <button className="btn" onClick={() => guardar(true)} disabled={busy}>📤 Enviar a Marina</button>
        <button className="btn sec" onClick={() => onClose(false)}>Cerrar</button>
      </div>
    </div>
  )
}

function Detalle({ r, onCambio }) {
  const { es } = useApp()
  const { data } = useCarga(() => q(supabase.from('recuento_items').select('*, p:producto_id(nombre, categoria)').eq('recuento_id', r.id)), [r.id])
  const cats = [...new Set((data || []).map((i) => i.p?.categoria || 'Otros'))].sort()
  async function recibido() { await q(supabase.rpc('recuento_recibido', { p_id: r.id })); onCambio() }
  return (
    <div style={{ padding: '.5rem 0 1rem' }}>
      {r.nota && <p>📝 {r.nota}</p>}
      {data?.length === 0 && <Vacio>Sin productos contados.</Vacio>}
      <div className="grid g2">{cats.map((c) => <div key={c}><h3 style={{ fontSize: '.95rem', margin: '.4rem 0' }}>{c}</h3>
        <table className="tabla"><tbody>{data.filter((i) => (i.p?.categoria || 'Otros') === c).map((i) => <tr key={i.producto_id + i.unidad}><td>{i.p?.nombre}</td><td className="n"><strong>{Number(i.cantidad)}</strong> {i.unidad}</td></tr>)}</tbody></table></div>)}</div>
      <div className="fila" style={{ marginTop: '.6rem' }}>
        {es.admin && r.estado === 'enviado' && <button className="btn peq verde" onClick={recibido}>✓ Marcar como recibido</button>}
        {es.admin && <a className="btn sec peq" href="#/proveedores">Preparar pedido a proveedores →</a>}
      </div>
    </div>
  )
}

export default function Recuento() {
  const { me, es } = useApp()
  const cuenta = !!me.hace_recuento
  const [abierto, setAbierto] = useState(null); const [contando, setContando] = useState(null); const [msg, setMsg] = useState(null)
  const { data, recargar } = useCarga(() => q(supabase.from('recuentos').select('*').order('creado_en', { ascending: false }).limit(50)), [])
  const borrador = (data || []).find((r) => r.estado === 'borrador')
  const nuevos = (data || []).filter((r) => r.estado === 'enviado').length
  if (contando) return <><h1>Recuento de stock</h1><Contar recuento={contando === 'nuevo' ? null : contando} onClose={(ok, m, id) => { if (id) { setContando((c) => ({ ...(c === 'nuevo' ? { creado_en: new Date().toISOString() } : c), id, estado: 'borrador' })); recargar(); return } setContando(null); setMsg(m); recargar() }} /></>
  return (
    <>
      <div className="fila entre"><h1>Recuento de stock</h1>
        {cuenta && <button className="btn" onClick={() => setContando(borrador || 'nuevo')}>{borrador ? 'Seguir recuento a medias' : '+ Nuevo recuento'}</button>}</div>
      <p className="mut">{cuenta ? 'Cuando haga falta preparar pedidos, cuenta lo que queda y envíalo a Marina.' : 'Recuentos que envía el office para preparar los pedidos a proveedores.'}</p>
      {es.admin && nuevos > 0 && <div className="aviso-borrador">📦 Tienes <strong>{nuevos}</strong> {nuevos === 1 ? 'recuento nuevo' : 'recuentos nuevos'} por revisar.</div>}
      {msg && <div className="okmsg">{msg}</div>}
      <div className="card">
        {data?.length === 0 && <Vacio>Aún no hay ningún recuento.</Vacio>}
        {(data || []).map((r) => <div key={r.id} style={{ borderBottom: '1px solid var(--linea)' }}>
          <div className="fila entre" style={{ padding: '.6rem 0', cursor: 'pointer' }} onClick={() => setAbierto(abierto === r.id ? null : r.id)}>
            <div><strong>{r.enviado_en ? 'Enviado el ' + cuando(r.enviado_en) : 'Empezado el ' + cuando(r.creado_en)}</strong><div className="mut">{r.nombre}</div></div>
            <div className="fila"><span className={'chip ' + ESTADO[r.estado][1]}>{ESTADO[r.estado][0]}</span><span>{abierto === r.id ? '▲' : '▼'}</span></div>
          </div>
          {abierto === r.id && <Detalle r={r} onCambio={recargar} />}
        </div>)}
      </div>
    </>
  )
}
