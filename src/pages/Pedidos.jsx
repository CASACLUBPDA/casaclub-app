import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { fmtFecha, fmtHora, q, ZONAS_PEDIDO, nombreCompleto } from '../lib'

const ESTADOS = ['pendiente', 'preparando', 'entregado', 'cancelado']

function NuevoPedido({ onClose }) {
  const { me } = useApp()
  const { data: productos } = useCarga(() => q(supabase.from('productos').select('*').eq('pedible_barras', true).order('categoria').order('nombre')), [])
  const [zona, setZona] = useState(ZONAS_PEDIDO.includes(me.zona) ? me.zona : ZONAS_PEDIDO[0])
  const [items, setItems] = useState([{ producto: '', cantidad: 1 }])
  const [nota, setNota] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const setItem = (i, k, v) => setItems(items.map((it, j) => (j === i ? { ...it, [k]: v } : it)))
  async function enviar() {
    setErr(null); setBusy(true)
    try {
      const its = items.filter((i) => i.producto.trim())
      if (!its.length) throw new Error('Añade al menos un producto')
      const [p] = await q(supabase.from('pedidos').insert({ zona, nota: nota || null, solicitante_id: me.id, solicitante_nombre: nombreCompleto(me) }).select())
      await q(supabase.from('pedido_items').insert(its.map((i) => ({ pedido_id: p.id, producto: i.producto.trim(), cantidad: Number(i.cantidad) || 1 }))))
      onClose(true)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  return (
    <Modal titulo="Nuevo pedido al office" onClose={() => onClose(false)}>
      <label>¿Para qué barra o zona?</label>
      <div className="tabs">{ZONAS_PEDIDO.map((z) => <button key={z} className={zona === z ? 'on' : ''} onClick={() => setZona(z)}>{z}</button>)}</div>
      <datalist id="prods">{productos?.map((p) => <option key={p.id} value={p.nombre}>{p.categoria}</option>)}</datalist>
      <label>Qué falta</label>
      {items.map((it, i) => (
        <div key={i} className="fila" style={{ marginBottom: '.4rem', flexWrap: 'nowrap' }}>
          <input list="prods" placeholder="Producto (escribe o elige)" value={it.producto} onChange={(e) => setItem(i, 'producto', e.target.value)} />
          <input type="number" min="0" step="1" value={it.cantidad} onChange={(e) => setItem(i, 'cantidad', e.target.value)} style={{ width: 80 }} />
          <button className="btn sec peq" onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button className="btn sec peq" onClick={() => setItems([...items, { producto: '', cantidad: 1 }])}>+ Otro producto</button>
      <label>Nota</label><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Urgente, para antes de abrir…" />
      <Error msg={err} />
      <div style={{ marginTop: '1rem' }}><button className="btn" onClick={enviar} disabled={busy}>Enviar pedido</button></div>
    </Modal>
  )
}

export default function Pedidos() {
  const { es } = useApp()
  const [nuevo, setNuevo] = useState(false)
  const [ver, setVer] = useState('abiertos')
  const [zona, setZona] = useState('')
  const { data, recargar } = useCarga(() => {
    let x = supabase.from('pedidos').select('*, pedido_items(*)').order('created_at', { ascending: false }).limit(100)
    if (ver === 'abiertos') x = x.in('estado', ['pendiente', 'preparando'])
    if (zona) x = x.eq('zona', zona)
    return q(x)
  }, [ver, zona])
  async function estado(p, e) { await q(supabase.from('pedidos').update({ estado: e, actualizado_en: new Date().toISOString() }).eq('id', p.id)); recargar() }
  return (
    <>
      <div className="fila entre"><h1>Pedidos al office</h1><button className="btn" onClick={() => setNuevo(true)}>+ Nuevo pedido</button></div>
      <div className="fila" style={{ marginBottom: '1rem' }}>
        <div className="tabs" style={{ margin: 0 }}><button className={ver === 'abiertos' ? 'on' : ''} onClick={() => setVer('abiertos')}>Abiertos</button><button className={ver === 'todos' ? 'on' : ''} onClick={() => setVer('todos')}>Todos</button></div>
        <select value={zona} onChange={(e) => setZona(e.target.value)} style={{ width: 'auto' }}><option value="">Todas las zonas</option>{ZONAS_PEDIDO.map((z) => <option key={z}>{z}</option>)}</select>
      </div>
      {data?.length === 0 && <Vacio>No hay pedidos {ver === 'abiertos' ? 'abiertos' : ''}.</Vacio>}
      <div className="grid g3">
        {data?.map((p) => (
          <div key={p.id} className="card">
            <div className="fila entre"><h3>{p.zona}</h3><span className={'chip ' + p.estado}>{p.estado}</span></div>
            <div className="mut">{p.solicitante_nombre} · {fmtFecha(p.created_at)} {fmtHora(p.created_at)}</div>
            <ul style={{ paddingLeft: '1.1rem' }}>{p.pedido_items.map((i) => <li key={i.id}><strong>{Number(i.cantidad)}×</strong> {i.producto}</li>)}</ul>
            {p.nota && <p className="mut">📝 {p.nota}</p>}
            {es.gestor && <div className="fila">{ESTADOS.filter((e) => e !== p.estado).map((e) => <button key={e} className="btn sec peq" onClick={() => estado(p, e)}>{e}</button>)}</div>}
          </div>))}
      </div>
      {nuevo && <NuevoPedido onClose={(ok) => { setNuevo(false); ok && recargar() }} />}
    </>
  )
}
