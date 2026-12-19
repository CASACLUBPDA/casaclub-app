import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { fmtEur, fmtFecha, q, hoyISO, nombreCompleto } from '../lib'

const n = (v) => Number(v) || 0
const ESTADOS = ['borrador', 'enviado', 'recibido', 'cancelado']
const estadoChip = { borrador: 'pendiente', enviado: 'preparando', recibido: 'entregado', cancelado: 'cancelado' }

function textoPedido(p, prov) {
  const lin = p.items.filter((i) => i.producto).map((i) => `- ${n(i.cantidad)} ${i.unidad || ''} ${i.producto}`.replace(/\s+/g, ' ')).join('\n')
  return `Hola${prov.contacto ? ' ' + prov.contacto : ''}, os pasamos pedido de Casa Club${p.fecha_entrega ? ' para el ' + fmtFecha(p.fecha_entrega, { weekday: 'long', day: 'numeric', month: 'long' }) : ''}:\n\n${lin}${p.nota ? '\n\n' + p.nota : ''}\n\nGracias!`
}

function PedidoForm({ pedido, proveedores, productos, onClose }) {
  const { me } = useApp()
  const [v, setV] = useState({ proveedor_id: pedido.proveedor_id || '', fecha_entrega: pedido.fecha_entrega || '', nota: pedido.nota || '', estado: pedido.estado || 'borrador' })
  const [items, setItems] = useState(pedido.pedido_proveedor_items?.length ? pedido.pedido_proveedor_items : [{ producto: '', cantidad: 1, unidad: '', precio: '' }])
  const [barras, setBarras] = useState(null)
  const [err, setErr] = useState(null)
  const prov = proveedores.find((p) => String(p.id) === String(v.proveedor_id))
  const prods = productos.filter((p) => !v.proveedor_id || String(p.proveedor_id) === String(v.proveedor_id) || !p.proveedor_id)
  const setI = (i, k, val) => setItems(items.map((it, j) => {
    if (j !== i) return it
    const o = { ...it, [k]: val }
    if (k === 'producto') { const pr = productos.find((p) => p.nombre === val); if (pr) { o.unidad = o.unidad || pr.unidad || ''; o.precio = o.precio || pr.precio_coste || '' } }
    return o
  }))
  const total = items.reduce((s, i) => s + n(i.cantidad) * n(i.precio), 0)
  async function cargarBarras() {
    const ps = await q(supabase.from('pedidos').select('*, pedido_items(*)').eq('estado', 'pendiente'))
    const agg = {}
    ps.forEach((p) => p.pedido_items.forEach((i) => { const k = i.producto.trim() + '|' + (i.unidad || ''); (agg[k] ||= { producto: i.producto.trim(), unidad_barra: i.unidad || '', cantidad: 0, zonas: new Set() }); agg[k].cantidad += n(i.cantidad); agg[k].zonas.add(p.zona) }))
    setBarras(Object.values(agg).map((a) => ({ ...a, zonas: [...a.zonas].join(', '), sel: !v.proveedor_id || prods.some((p) => p.nombre === a.producto) })))
  }
  function anadirBarras() {
    const nuevos = barras.filter((b) => b.sel).map((b) => { const pr = productos.find((p) => p.nombre === b.producto); const mismaUnidad = !b.unidad_barra || (pr?.unidad || '').startsWith(b.unidad_barra.slice(0, 4)); return { producto: b.producto, cantidad: b.cantidad, unidad: b.unidad_barra || pr?.unidad || '', precio: mismaUnidad ? pr?.precio_coste || '' : '' } })
    setItems([...items.filter((i) => i.producto), ...nuevos]); setBarras(null)
  }
  async function guardar(estado) {
    try {
      if (!v.proveedor_id) throw new Error('Elige el proveedor')
      const row = { proveedor_id: Number(v.proveedor_id), fecha_entrega: v.fecha_entrega || null, nota: v.nota || null, estado: estado || v.estado }
      let id = pedido.id
      if (id) await q(supabase.from('pedidos_proveedor').update(row).eq('id', id))
      else id = (await q(supabase.from('pedidos_proveedor').insert({ ...row, fecha: hoyISO(), created_by: nombreCompleto(me) }).select()))[0].id
      await q(supabase.from('pedido_proveedor_items').delete().eq('pedido_id', id))
      const its = items.filter((i) => i.producto.trim()).map((i) => ({ pedido_id: id, producto: i.producto.trim(), cantidad: n(i.cantidad) || 1, unidad: i.unidad || null, precio: i.precio === '' ? null : n(i.precio) }))
      if (its.length) await q(supabase.from('pedido_proveedor_items').insert(its))
      return true
    } catch (e) { setErr(e.message); return false }
  }
  async function enviar(medio) {
    if (!prov) return setErr('Elige el proveedor')
    const txt = textoPedido({ ...v, items }, prov)
    if (medio === 'wa') {
      const tel = (prov.telefono || '').replace(/\D/g, '')
      if (!tel) return setErr('Este proveedor no tiene teléfono')
      window.open(`https://wa.me/${tel.length === 9 ? '34' + tel : tel}?text=${encodeURIComponent(txt)}`, '_blank')
    } else if (medio === 'mail') {
      if (!prov.email) return setErr('Este proveedor no tiene email')
      window.location.href = `mailto:${prov.email}?subject=${encodeURIComponent('Pedido Casa Club')}&body=${encodeURIComponent(txt)}`
    } else { await navigator.clipboard.writeText(txt) }
    if (await guardar('enviado')) onClose(true)
  }
  async function borrar() { if (confirm('¿Borrar este pedido?')) { await q(supabase.from('pedidos_proveedor').delete().eq('id', pedido.id)); onClose(true) } }
  return (
    <Modal titulo={pedido.id ? 'Pedido a proveedor' : 'Nuevo pedido a proveedor'} onClose={() => onClose(false)}>
      <div className="grid g3">
        <div><label>Proveedor</label><select value={v.proveedor_id} onChange={(e) => setV({ ...v, proveedor_id: e.target.value })}><option value="">—</option>{proveedores.filter((p) => p.activo).map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
        <div><label>Entrega para</label><input type="date" value={v.fecha_entrega} onChange={(e) => setV({ ...v, fecha_entrega: e.target.value })} /></div>
        <div><label>Estado</label><select value={v.estado} onChange={(e) => setV({ ...v, estado: e.target.value })}>{ESTADOS.map((s) => <option key={s}>{s}</option>)}</select></div>
      </div>
      {prov?.dias_pedido && <p className="mut">📅 {prov.dias_pedido}</p>}
      <div className="fila entre" style={{ marginTop: '.8rem' }}><label style={{ margin: 0 }}>Productos</label><button className="btn sec peq" onClick={cargarBarras}>+ Añadir lo que han pedido las barras</button></div>
      {barras && <div className="card" style={{ marginTop: '.5rem' }}>
        {barras.length === 0 ? <p className="mut">No hay pedidos de barras pendientes.</p> : <>
          {barras.map((b, i) => <label key={i} className="fila" style={{ margin: 0, color: 'var(--tinta)', fontWeight: 500 }}><input type="checkbox" style={{ width: 'auto' }} checked={b.sel} onChange={(e) => setBarras(barras.map((x, j) => (j === i ? { ...x, sel: e.target.checked } : x)))} /> {b.cantidad} {b.unidad_barra || '×'} {b.producto} <span className="mut">({b.zonas})</span></label>)}
          <button className="btn peq" style={{ marginTop: '.5rem' }} onClick={anadirBarras}>Añadir al pedido</button></>}
      </div>}
      <datalist id="prodsprov">{prods.map((p) => <option key={p.id} value={p.nombre}>{p.unidad || ''} {p.precio_coste ? fmtEur(p.precio_coste) : ''}</option>)}</datalist>
      <div className="scroll"><table className="tabla"><thead><tr><th>Producto</th><th className="n">Cant.</th><th>Unidad</th><th className="n">Precio</th><th></th></tr></thead><tbody>
        {items.map((it, i) => <tr key={i}>
          <td><input list="prodsprov" value={it.producto} onChange={(e) => setI(i, 'producto', e.target.value)} /></td>
          <td><input type="number" value={it.cantidad} onChange={(e) => setI(i, 'cantidad', e.target.value)} style={{ width: 75, textAlign: 'right' }} /></td>
          <td><input value={it.unidad || ''} onChange={(e) => setI(i, 'unidad', e.target.value)} placeholder="cajas, kg…" style={{ width: 95 }} /></td>
          <td><input type="number" step="0.01" value={it.precio ?? ''} onChange={(e) => setI(i, 'precio', e.target.value)} style={{ width: 90, textAlign: 'right' }} /></td>
          <td><button className="btn sec peq" onClick={() => setItems(items.filter((_, j) => j !== i))}>✕</button></td></tr>)}
        <tr className="tot"><td colSpan={3}>Total estimado</td><td className="n">{fmtEur(total)}</td><td></td></tr></tbody></table></div>
      <button className="btn sec peq" onClick={() => setItems([...items, { producto: '', cantidad: 1, unidad: '', precio: '' }])}>+ Producto</button>
      <label>Nota para el proveedor</label><input value={v.nota} onChange={(e) => setV({ ...v, nota: e.target.value })} placeholder="Entregar por la puerta de atrás antes de las 18h…" />
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}>
        <button className="btn sec" onClick={async () => (await guardar()) && onClose(true)}>Guardar</button>
        <button className="btn verde" onClick={() => enviar('wa')}>Enviar por WhatsApp</button>
        <button className="btn" onClick={() => enviar('mail')}>Enviar por email</button>
        <button className="btn sec peq" onClick={() => enviar('copiar')}>Copiar texto</button>
        {pedido.id && <button className="btn rojo peq" onClick={borrar}>Borrar</button>}
      </div>
    </Modal>
  )
}

function ProveedorForm({ p, onClose }) {
  const [v, setV] = useState({ activo: true, ...p }); const [err, setErr] = useState(null)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  async function guardar() {
    try {
      const { id, created_at, ...row } = v
      if (!row.nombre) throw new Error('Pon el nombre')
      if (id) await q(supabase.from('proveedores').update(row).eq('id', id)); else await q(supabase.from('proveedores').insert(row))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal titulo={p.id ? p.nombre : 'Nuevo proveedor'} onClose={() => onClose(false)}>
      <div className="grid g2">
        <div><label>Nombre</label><input value={v.nombre || ''} onChange={set('nombre')} /></div>
        <div><label>Qué nos sirve</label><input value={v.categoria || ''} onChange={set('categoria')} placeholder="Bebidas, hielo, fruta, limpieza…" /></div>
        <div><label>Persona de contacto</label><input value={v.contacto || ''} onChange={set('contacto')} /></div>
        <div><label>Teléfono / WhatsApp</label><input value={v.telefono || ''} onChange={set('telefono')} /></div>
        <div><label>Email</label><input type="email" value={v.email || ''} onChange={set('email')} /></div>
        <div><label>Días de pedido / entrega</label><input value={v.dias_pedido || ''} onChange={set('dias_pedido')} placeholder="Pedir antes del jueves, entrega viernes" /></div>
      </div>
      <label>Notas</label><textarea rows={2} value={v.notas || ''} onChange={set('notas')} />
      <label className="fila" style={{ color: 'var(--tinta)' }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.activo} onChange={set('activo')} /> Activo</label>
      <Error msg={err} /><button className="btn" onClick={guardar}>Guardar</button>
    </Modal>
  )
}

function Catalogo({ productos, proveedores, recargar }) {
  const [filtro, setFiltro] = useState('')
  const [nuevo, setNuevo] = useState({ nombre: '', categoria: '', proveedor_id: '', unidad: '', precio_coste: '', pedible_barras: true })
  const [err, setErr] = useState(null)
  async function upd(p, k, val) { await q(supabase.from('productos').update({ [k]: val === '' ? null : val }).eq('id', p.id)); recargar() }
  async function crear() {
    try {
      if (!nuevo.nombre) throw new Error('Pon el nombre del producto')
      await q(supabase.from('productos').insert({ ...nuevo, proveedor_id: nuevo.proveedor_id || null, precio_coste: nuevo.precio_coste === '' ? null : n(nuevo.precio_coste) }))
      setNuevo({ ...nuevo, nombre: '', precio_coste: '' }); recargar()
    } catch (e) { setErr(e.message) }
  }
  async function borrar(p) { if (confirm(`¿Quitar ${p.nombre}?`)) { await q(supabase.from('productos').delete().eq('id', p.id)); recargar() } }
  const lista = productos.filter((p) => (p.nombre + ' ' + (p.categoria || '')).toLowerCase().includes(filtro.toLowerCase()))
  const provSel = (val, onCh) => <select value={val || ''} onChange={onCh}><option value="">—</option>{proveedores.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
  return (
    <div className="card scroll">
      <p className="mut">Este es el listado de productos. Marca “Barras” en los que las barras pueden pedir al office, y asigna a cada uno su proveedor para hacerle el pedido.</p>
      <div className="grid g4" style={{ alignItems: 'end' }}>
        <div><label>Producto</label><input value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></div>
        <div><label>Categoría</label><input value={nuevo.categoria} onChange={(e) => setNuevo({ ...nuevo, categoria: e.target.value })} /></div>
        <div><label>Proveedor</label>{provSel(nuevo.proveedor_id, (e) => setNuevo({ ...nuevo, proveedor_id: e.target.value }))}</div>
        <div><label>Unidad / precio coste</label><div className="fila" style={{ flexWrap: 'nowrap' }}><input value={nuevo.unidad} onChange={(e) => setNuevo({ ...nuevo, unidad: e.target.value })} placeholder="caja" /><input type="number" step="0.01" value={nuevo.precio_coste} onChange={(e) => setNuevo({ ...nuevo, precio_coste: e.target.value })} placeholder="€" /></div></div>
      </div>
      <div className="fila" style={{ margin: '.6rem 0 1rem' }}><button className="btn peq" onClick={crear}>+ Añadir producto</button><Error msg={err} /></div>
      <input placeholder="Buscar producto…" value={filtro} onChange={(e) => setFiltro(e.target.value)} style={{ maxWidth: 280 }} />
      <table className="tabla"><thead><tr><th>Producto</th><th>Categoría</th><th>Proveedor</th><th>Unidad</th><th className="n">Precio coste</th><th>Barras</th><th></th></tr></thead>
        <tbody>{lista.map((p) => <tr key={p.id}>
          <td>{p.nombre}</td><td className="mut">{p.categoria}</td>
          <td>{provSel(p.proveedor_id, (e) => upd(p, 'proveedor_id', e.target.value ? Number(e.target.value) : ''))}</td>
          <td><input defaultValue={p.unidad || ''} onBlur={(e) => e.target.value !== (p.unidad || '') && upd(p, 'unidad', e.target.value)} style={{ width: 90 }} /></td>
          <td className="n"><input type="number" step="0.01" defaultValue={p.precio_coste ?? ''} onBlur={(e) => String(e.target.value) !== String(p.precio_coste ?? '') && upd(p, 'precio_coste', e.target.value)} style={{ width: 90, textAlign: 'right' }} /></td>
          <td><input type="checkbox" style={{ width: 'auto' }} checked={p.pedible_barras} onChange={(e) => upd(p, 'pedible_barras', e.target.checked)} /></td>
          <td><button className="btn sec peq" onClick={() => borrar(p)}>✕</button></td></tr>)}</tbody></table>
    </div>
  )
}

export default function Proveedores() {
  const [tab, setTab] = useState('pedidos')
  const [ver, setVer] = useState('abiertos')
  const [edit, setEdit] = useState(null); const [editProv, setEditProv] = useState(null)
  const { data: base, recargar: recBase } = useCarga(async () => {
    const [proveedores, productos] = await Promise.all([q(supabase.from('proveedores').select('*').order('nombre')), q(supabase.from('productos').select('*').order('categoria').order('nombre'))])
    return { proveedores, productos }
  }, [])
  const { data: pedidos, recargar } = useCarga(() => {
    let x = supabase.from('pedidos_proveedor').select('*, pedido_proveedor_items(*)').order('created_at', { ascending: false }).limit(100)
    if (ver === 'abiertos') x = x.in('estado', ['borrador', 'enviado'])
    return q(x)
  }, [ver])
  const pm = Object.fromEntries((base?.proveedores || []).map((p) => [p.id, p]))
  async function estado(p, e) { await q(supabase.from('pedidos_proveedor').update({ estado: e }).eq('id', p.id)); recargar() }
  if (!base) return <h1>Proveedores</h1>
  return (
    <>
      <div className="fila entre"><h1>Proveedores</h1>
        <div className="fila">{tab === 'pedidos' && <button className="btn" onClick={() => setEdit({})}>+ Pedido a proveedor</button>}{tab === 'proveedores' && <button className="btn" onClick={() => setEditProv({})}>+ Proveedor</button>}</div></div>
      <div className="tabs">{[['pedidos', 'Pedidos'], ['proveedores', 'Proveedores'], ['catalogo', 'Productos']].map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>
      {tab === 'pedidos' && <>
        <div className="tabs"><button className={ver === 'abiertos' ? 'on' : ''} onClick={() => setVer('abiertos')}>Pendientes</button><button className={ver === 'todos' ? 'on' : ''} onClick={() => setVer('todos')}>Todos</button></div>
        {base.proveedores.length === 0 && <Vacio>Primero añade tus proveedores en la pestaña “Proveedores”.</Vacio>}
        {pedidos?.length === 0 && base.proveedores.length > 0 && <Vacio>No hay pedidos {ver === 'abiertos' ? 'pendientes' : ''}.</Vacio>}
        <div className="grid g3">{pedidos?.map((p) => {
          const tot = p.pedido_proveedor_items.reduce((s, i) => s + n(i.cantidad) * n(i.precio), 0)
          return <div key={p.id} className="card">
            <div className="fila entre"><h3 style={{ cursor: 'pointer' }} onClick={() => setEdit(p)}>{pm[p.proveedor_id]?.nombre}</h3><span className={'chip ' + estadoChip[p.estado]}>{p.estado}</span></div>
            <div className="mut">Hecho el {fmtFecha(p.fecha)}{p.fecha_entrega ? ` · entrega ${fmtFecha(p.fecha_entrega)}` : ''}</div>
            <ul style={{ paddingLeft: '1.1rem' }}>{p.pedido_proveedor_items.map((i) => <li key={i.id}><strong>{n(i.cantidad)}</strong> {i.unidad} {i.producto}</li>)}</ul>
            {tot > 0 && <p><strong>{fmtEur(tot)}</strong></p>}
            <div className="fila"><button className="btn sec peq" onClick={() => setEdit(p)}>Abrir</button>{p.estado === 'enviado' && <button className="btn sec peq" onClick={() => estado(p, 'recibido')}>Marcar recibido</button>}</div>
          </div>
        })}</div>
      </>}
      {tab === 'proveedores' && <div className="card scroll">
        {base.proveedores.length === 0 ? <Vacio>Aún no hay proveedores. Pulsa “+ Proveedor”.</Vacio> :
          <table className="tabla"><thead><tr><th>Proveedor</th><th>Qué nos sirve</th><th>Contacto</th><th>Días</th><th className="n">Productos</th></tr></thead>
            <tbody>{base.proveedores.map((p) => <tr key={p.id} onClick={() => setEditProv(p)} style={{ cursor: 'pointer', opacity: p.activo ? 1 : .5 }}>
              <td><strong>{p.nombre}</strong></td><td>{p.categoria}</td><td>{p.contacto}<div className="mut">{p.telefono} {p.email}</div></td><td className="mut">{p.dias_pedido}</td>
              <td className="n">{base.productos.filter((x) => x.proveedor_id === p.id).length}</td></tr>)}</tbody></table>}
      </div>}
      {tab === 'catalogo' && <Catalogo productos={base.productos} proveedores={base.proveedores} recargar={recBase} />}
      {edit && <PedidoForm pedido={edit} proveedores={base.proveedores} productos={base.productos} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
      {editProv && <ProveedorForm p={editProv} onClose={(ok) => { setEditProv(null); ok && recBase() }} />}
    </>
  )
}
