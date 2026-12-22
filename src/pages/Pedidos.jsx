import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { fmtFecha, fmtHora, q, ZONAS_PEDIDO, nombreCompleto } from '../lib'

const ESTADOS = ['pendiente', 'preparando', 'entregado', 'cancelado']

const BEBIDAS = ['Licores', 'Cerveza', 'Refrescos y agua']
export const unidadesDe = (cat) => (BEBIDAS.includes(cat) ? ['cajas', 'botellas'] : ['uds'])
export const unidadInicial = (cat) => (cat === 'Licores' ? 'botellas' : unidadesDe(cat)[0])
export const fmtCant = (i) => `${Number(i.cantidad)} ${i.unidad || '×'}`

function NuevoPedido({ onClose }) {
  const { me } = useApp()
  // Solo nombre y categoría: las barras no ven precios
  const { data: productos } = useCarga(() => q(supabase.from('productos').select('id, nombre, categoria').eq('pedible_barras', true).order('categoria').order('nombre')), [])
  const [zona, setZona] = useState(ZONAS_PEDIDO.includes(me.zona) ? me.zona : ZONAS_PEDIDO[0])
  const [marcas, setMarcas] = useState({}) // id -> { cantidad, unidad }
  const [extra, setExtra] = useState([])
  const [buscar, setBuscar] = useState('')
  const [nota, setNota] = useState('')
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const marca = (p, k, v) => setMarcas((m) => ({ ...m, [p.id]: { cantidad: '', unidad: unidadInicial(p.categoria), ...m[p.id], [k]: v } }))
  const setEx = (i, k, v) => setExtra(extra.map((it, j) => (j === i ? { ...it, [k]: v } : it)))
  const filtrados = (productos || []).filter((p) => !buscar || p.nombre.toLowerCase().includes(buscar.toLowerCase()))
  const cats = [...new Set(filtrados.map((p) => p.categoria || 'Otros'))]
  const elegidos = (productos || []).filter((p) => Number(marcas[p.id]?.cantidad) > 0)
  async function enviar() {
    setErr(null); setBusy(true)
    try {
      const its = [
        ...elegidos.map((p) => ({ producto: p.nombre, cantidad: Number(marcas[p.id].cantidad), unidad: marcas[p.id].unidad })),
        ...extra.filter((i) => i.producto.trim() && Number(i.cantidad) > 0).map((i) => ({ producto: i.producto.trim(), cantidad: Number(i.cantidad), unidad: i.unidad })),
      ]
      if (!its.length) throw new Error('Marca al menos un producto con su cantidad')
      const [p] = await q(supabase.from('pedidos').insert({ zona, nota: nota || null, solicitante_id: me.id, solicitante_nombre: nombreCompleto(me) }).select())
      await q(supabase.from('pedido_items').insert(its.map((i) => ({ ...i, pedido_id: p.id }))))
      onClose(true)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  const Unidades = ({ opciones, valor, onChange }) => opciones.length > 1
    ? <div className="tabs" style={{ margin: 0, flexWrap: 'nowrap' }}>{opciones.map((u) => <button key={u} className={valor === u ? 'on' : ''} onClick={() => onChange(u)} style={{ padding: '.25rem .6rem', fontSize: '.8rem' }}>{u}</button>)}</div>
    : <span className="mut" style={{ fontSize: '.85rem' }}>{opciones[0]}</span>
  return (
    <Modal titulo="Nuevo pedido al office" onClose={() => onClose(false)}>
      <label>¿Para qué barra o zona?</label>
      <div className="tabs">{ZONAS_PEDIDO.map((z) => <button key={z} className={zona === z ? 'on' : ''} onClick={() => setZona(z)}>{z}</button>)}</div>
      <label>Marca lo que necesitas</label>
      <input placeholder="Buscar producto…" value={buscar} onChange={(e) => setBuscar(e.target.value)} style={{ marginBottom: '.5rem' }} />
      <div style={{ maxHeight: '45vh', overflowY: 'auto', border: '1px solid #e6dfcf', borderRadius: 10, padding: '.2rem .6rem' }}>
        {cats.map((c) => (
          <div key={c}>
            <h3 style={{ margin: '.7rem 0 .3rem', fontSize: '.95rem' }}>{c}</h3>
            {filtrados.filter((p) => (p.categoria || 'Otros') === c).map((p) => {
              const m = marcas[p.id] || {}
              const on = Number(m.cantidad) > 0
              return (
                <div key={p.id} className="fila entre" style={{ flexWrap: 'nowrap', padding: '.3rem 0', borderBottom: '1px solid #f0ead9', fontWeight: on ? 700 : 400 }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere' }}>{p.nombre}</span>
                  <input type="number" min="0" step="1" inputMode="numeric" placeholder="0" value={m.cantidad ?? ''} onChange={(e) => marca(p, 'cantidad', e.target.value)} style={{ width: 56, flexShrink: 0 }} />
                  <Unidades opciones={unidadesDe(p.categoria)} valor={m.unidad || unidadInicial(p.categoria)} onChange={(u) => marca(p, 'unidad', u)} />
                </div>)
            })}
          </div>))}
        {productos && filtrados.length === 0 && <p className="mut">No hay productos con ese nombre. Añádelo abajo como “otro producto”.</p>}
      </div>
      {extra.map((it, i) => (
        <div key={i} className="fila" style={{ marginTop: '.4rem', flexWrap: 'nowrap' }}>
          <input placeholder="Otro producto" value={it.producto} onChange={(e) => setEx(i, 'producto', e.target.value)} />
          <input type="number" min="0" step="1" value={it.cantidad} onChange={(e) => setEx(i, 'cantidad', e.target.value)} style={{ width: 64 }} />
          <select value={it.unidad} onChange={(e) => setEx(i, 'unidad', e.target.value)} style={{ width: 'auto' }}><option>cajas</option><option>botellas</option><option>uds</option></select>
          <button className="btn sec peq" onClick={() => setExtra(extra.filter((_, j) => j !== i))}>✕</button>
        </div>))}
      <button className="btn sec peq" style={{ marginTop: '.5rem' }} onClick={() => setExtra([...extra, { producto: '', cantidad: 1, unidad: 'uds' }])}>+ Otro producto que no está en la lista</button>
      {elegidos.length > 0 && <p className="mut" style={{ marginTop: '.6rem' }}>Vas a pedir: {elegidos.map((p) => `${marcas[p.id].cantidad} ${marcas[p.id].unidad} ${p.nombre}`).join(', ')}</p>}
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
            <ul style={{ paddingLeft: '1.1rem' }}>{p.pedido_items.map((i) => <li key={i.id}><strong>{fmtCant(i)}</strong> {i.producto}</li>)}</ul>
            {p.nota && <p className="mut">📝 {p.nota}</p>}
            {es.gestor && <div className="fila">{ESTADOS.filter((e) => e !== p.estado).map((e) => <button key={e} className="btn sec peq" onClick={() => estado(p, e)}>{e}</button>)}</div>}
          </div>))}
      </div>
      {nuevo && <NuevoPedido onClose={(ok) => { setNuevo(false); ok && recargar() }} />}
    </>
  )
}
