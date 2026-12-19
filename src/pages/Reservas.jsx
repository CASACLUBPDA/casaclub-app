import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio, Kpi } from '../ui'
import { fmtEur, fmtFecha, q, hoyISO, nombreCompleto } from '../lib'

const ESTADOS = ['pendiente', 'confirmada', 'llegada', 'cancelada']

function ReservaForm({ r, mesas, promotores, onClose }) {
  const { me } = useApp()
  const [v, setV] = useState({ personas: '', pago_previo: 0, estado: 'confirmada', ...r })
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  async function guardar() {
    try {
      const row = { fecha: v.fecha, evento_id: v.evento_id || null, tarifa_id: v.tarifa_id || null, mesa: v.mesa || null, nombre: v.nombre, telefono: v.telefono || null,
        personas: v.personas ? Number(v.personas) : null, importe: v.importe ? Number(v.importe) : null, pago_previo: Number(v.pago_previo) || 0, metodo_pago: v.metodo_pago || null,
        promotor_id: v.promotor_id || null, estado: v.estado, notas: v.notas || null }
      if (!row.nombre) throw new Error('Pon el nombre de la reserva')
      if (v.id) await q(supabase.from('reservas').update(row).eq('id', v.id)); else await q(supabase.from('reservas').insert({ ...row, created_by: nombreCompleto(me) }))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  async function borrar() { if (confirm('¿Borrar la reserva?')) { await q(supabase.from('reservas').delete().eq('id', v.id)); onClose(true) } }
  return (
    <Modal titulo={v.id ? 'Editar reserva' : 'Nueva reserva'} onClose={() => onClose(false)}>
      <div className="grid g2">
        <div><label>Nombre de la reserva</label><input value={v.nombre || ''} onChange={set('nombre')} autoFocus /></div>
        <div><label>Teléfono</label><input value={v.telefono || ''} onChange={set('telefono')} /></div>
        <div><label>Mesa</label><select value={v.mesa || ''} onChange={(e) => { const m = mesas.find((x) => x.codigo === e.target.value); setV({ ...v, mesa: e.target.value, importe: v.importe || m?.precio || '' }) }}>
          <option value="">— sin asignar —</option>{mesas.map((m) => <option key={m.id} value={m.codigo}>Mesa {m.codigo}{m.precio ? ` · ${fmtEur(m.precio)}` : ''}</option>)}</select></div>
        <div><label>Personas</label><input type="number" value={v.personas || ''} onChange={set('personas')} /></div>
        <div><label>Importe a gastar (mínimo)</label><input type="number" step="0.01" value={v.importe ?? ''} onChange={set('importe')} /></div>
        <div><label>Pago previo / señal</label><input type="number" step="0.01" value={v.pago_previo ?? 0} onChange={set('pago_previo')} /></div>
        <div><label>Cómo pagó la señal</label><select value={v.metodo_pago || ''} onChange={set('metodo_pago')}><option value="">—</option><option>Bizum</option><option>Transferencia</option><option>Tarjeta</option><option>Efectivo</option><option>Online</option></select></div>
        <div><label>Promotor</label><select value={v.promotor_id || ''} onChange={set('promotor_id')}><option value="">—</option>{promotores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
        <div><label>Estado</label><select value={v.estado} onChange={set('estado')}>{ESTADOS.map((e) => <option key={e}>{e}</option>)}</select></div>
      </div>
      <label>Notas</label><textarea rows={2} value={v.notas || ''} onChange={set('notas')} placeholder="Cumpleaños, botellas pedidas…" />
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar</button>{v.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
    </Modal>
  )
}

function EditorMapa({ tarifa, mesas, onClose }) {
  const [lista, setLista] = useState(mesas.map((m) => ({ ...m })))
  const [sel, setSel] = useState(null)
  const [nombre, setNombre] = useState(tarifa?.nombre || '')
  const [imagen, setImagen] = useState(tarifa?.imagen || '')
  const [err, setErr] = useState(null)
  async function subirImagen(file) {
    const path = `mapas/${Date.now()}-${file.name.replace(/[^\w.]+/g, '_')}`
    const { error } = await supabase.storage.from('publico').upload(path, file)
    if (error) return setErr(error.message)
    setImagen(supabase.storage.from('publico').getPublicUrl(path).data.publicUrl)
  }
  function clickMapa(e) {
    if (sel == null) return
    const b = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - b.left) / b.width) * 100, y = ((e.clientY - b.top) / b.height) * 100
    setLista(lista.map((m, i) => (i === sel ? { ...m, x, y } : m))); setSel(null)
  }
  async function guardar() {
    try {
      if (!nombre || !imagen) throw new Error('Pon nombre y sube la imagen del mapa')
      let tid = tarifa?.id
      if (tid) await q(supabase.from('tarifas').update({ nombre, imagen }).eq('id', tid))
      else tid = (await q(supabase.from('tarifas').insert({ nombre, imagen }).select()))[0].id
      const borrar = mesas.filter((m) => !lista.find((l) => l.id === m.id)).map((m) => m.id)
      if (borrar.length) await q(supabase.from('mesas').delete().in('id', borrar))
      for (const m of lista) {
        const row = { tarifa_id: tid, codigo: String(m.codigo), precio: Number(m.precio) || 0, x: m.x ?? null, y: m.y ?? null }
        if (m.id) await q(supabase.from('mesas').update(row).eq('id', m.id)); else await q(supabase.from('mesas').insert(row))
      }
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal titulo={tarifa?.id ? 'Editar mapa y precios' : 'Nuevo mapa de mesas'} onClose={() => onClose(false)}>
      <div className="grid g2"><div><label>Nombre (ej. Viernes y sábado noche)</label><input value={nombre} onChange={(e) => setNombre(e.target.value)} /></div>
        <div><label>Imagen del mapa</label><input type="file" accept="image/*" onChange={(e) => subirImagen(e.target.files[0])} /></div></div>
      {imagen && <div className="mapa" style={{ marginTop: '.8rem', cursor: sel != null ? 'crosshair' : 'default' }} onClick={clickMapa}>
        <img src={imagen.startsWith('/') ? '.' + imagen : imagen} alt="" />
        {lista.filter((m) => m.x != null).map((m, i) => <div key={i} className="mesa ocupada" style={{ left: m.x + '%', top: m.y + '%', background: 'rgba(242,58,58,.75)' }}>{m.codigo}</div>)}
      </div>}
      <p className="mut">{sel != null ? `Toca en el mapa dónde está la mesa ${lista[sel].codigo}` : 'Para colocar una mesa en el mapa pulsa “Colocar” y luego toca en el mapa.'}</p>
      <table className="tabla"><thead><tr><th>Mesa</th><th>Precio mínimo</th><th></th></tr></thead><tbody>
        {lista.map((m, i) => <tr key={i}><td><input value={m.codigo} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, codigo: e.target.value } : x)))} style={{ width: 70 }} /></td>
          <td><input type="number" value={m.precio} onChange={(e) => setLista(lista.map((x, j) => (j === i ? { ...x, precio: e.target.value } : x)))} style={{ width: 110 }} /></td>
          <td><div className="fila"><button className="btn sec peq" onClick={() => setSel(i)}>Colocar</button><button className="btn sec peq" onClick={() => setLista(lista.filter((_, j) => j !== i))}>✕</button></div></td></tr>)}
      </tbody></table>
      <button className="btn sec peq" onClick={() => setLista([...lista, { codigo: '', precio: 0 }])}>+ Mesa</button>
      <Error msg={err} />
      <div style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar mapa</button></div>
    </Modal>
  )
}

export default function Reservas() {
  const { es } = useApp()
  const [fecha, setFecha] = useState(null)
  const [tarifaId, setTarifaId] = useState(null)
  const [edit, setEdit] = useState(null)
  const [editMapa, setEditMapa] = useState(null)
  const { data: base, recargar: recBase } = useCarga(async () => {
    const [tarifas, mesas, eventos, promotores] = await Promise.all([
      q(supabase.from('tarifas').select('*').order('id')), q(supabase.from('mesas').select('*').order('id')),
      q(supabase.from('eventos').select('*').gte('fecha', hoyISO()).order('fecha').limit(30)), q(supabase.from('promotores').select('id,nombre').eq('activo', true).order('nombre')),
    ])
    return { tarifas, mesas, eventos, promotores }
  }, [])
  useEffect(() => { if (base && !fecha) setFecha(base.eventos[0]?.fecha || hoyISO()) }, [base, fecha])
  const evento = base?.eventos.find((e) => e.fecha === fecha)
  const dow = fecha ? new Date(fecha + 'T12:00:00').getDay() : 0
  const tid = tarifaId || evento?.tarifa_id || base?.tarifas.find((t) => /fin de a/i.test(t.nombre) && fecha?.endsWith('12-31'))?.id || base?.tarifas[0]?.id
  useEffect(() => setTarifaId(null), [fecha])
  const tarifa = base?.tarifas.find((t) => t.id === Number(tid))
  const mesas = (base?.mesas || []).filter((m) => m.tarifa_id === Number(tid)).sort((a, b) => (isNaN(a.codigo) ? 1e3 : +a.codigo) - (isNaN(b.codigo) ? 1e3 : +b.codigo))
  const { data: reservas, recargar } = useCarga(() => fecha ? q(supabase.from('reservas').select('*').eq('fecha', fecha).order('mesa')) : Promise.resolve([]), [fecha])
  const activas = (reservas || []).filter((r) => r.estado !== 'cancelada')
  const ocupadas = Object.fromEntries(activas.filter((r) => r.mesa).map((r) => [r.mesa, r]))
  const pm = Object.fromEntries((base?.promotores || []).map((p) => [p.id, p.nombre]))
  const nueva = (extra) => setEdit({ fecha, evento_id: evento?.id, tarifa_id: tid, ...extra })
  if (!base) return null
  return (
    <>
      <div className="fila entre"><h1>Reservas VIP</h1><button className="btn" onClick={() => nueva({})}>+ Reserva</button></div>
      <div className="fila" style={{ marginBottom: '1rem' }}>
        <input type="date" value={fecha || ''} onChange={(e) => setFecha(e.target.value)} style={{ width: 'auto' }} />
        <select value={tid || ''} onChange={(e) => setTarifaId(Number(e.target.value))} style={{ width: 'auto' }}>{base.tarifas.map((t) => <option key={t.id} value={t.id}>Mapa: {t.nombre}</option>)}</select>
        {es.vipManager && <><button className="btn sec peq" onClick={() => setEditMapa({ tarifa, mesas })}>Editar precios / mapa</button><button className="btn sec peq" onClick={() => setEditMapa({ tarifa: null, mesas: [] })}>+ Nuevo mapa</button></>}
      </div>
      <div className="tabs">{base.eventos.slice(0, 8).map((e) => <button key={e.id} className={fecha === e.fecha ? 'on' : ''} onClick={() => setFecha(e.fecha)}>{fmtFecha(e.fecha, { day: 'numeric', month: 'short' })} · {e.nombre}</button>)}</div>
      <div className="grid g4">
        <Kpi label="Reservas" value={activas.length} sub={evento ? evento.nombre : fmtFecha(fecha)} />
        <Kpi label="Personas" value={activas.reduce((s, r) => s + (r.personas || 0), 0)} />
        <Kpi label="Gasto previsto" value={fmtEur(activas.reduce((s, r) => s + Number(r.importe || 0), 0))} />
        <Kpi label="Señales cobradas" value={fmtEur(activas.reduce((s, r) => s + Number(r.pago_previo || 0), 0))} />
      </div>
      <div className="grid g2">
        <div>
          {tarifa?.imagen && <div className="mapa">
            <img src={tarifa.imagen.startsWith('/') ? '.' + tarifa.imagen : tarifa.imagen} alt={tarifa.nombre} />
            {mesas.filter((m) => m.x != null).map((m) => {
              const r = ocupadas[m.codigo]
              return <button key={m.id} className={'mesa' + (r ? ' ocupada' : '')} style={{ left: m.x + '%', top: m.y + '%' }} title={r ? `${r.nombre} · ${r.personas || '?'} pax` : `Mesa ${m.codigo} libre · ${fmtEur(m.precio)}`}
                onClick={() => (r ? setEdit(r) : nueva({ mesa: m.codigo, importe: m.precio || '' }))}>{r ? '✓' : ''}</button>
            })}
          </div>}
          <p className="mut">Toca una mesa libre para reservarla. Las mesas oscuras ya están reservadas.</p>
        </div>
        <div className="card scroll">
          <h3>Reservas del {fmtFecha(fecha, { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
          {reservas?.length === 0 ? <Vacio>Sin reservas.</Vacio> :
            <table className="tabla"><thead><tr><th>Mesa</th><th>Nombre</th><th className="n">Pax</th><th className="n">Gasto</th><th className="n">Señal</th><th>Estado</th></tr></thead>
              <tbody>{reservas?.map((r) => <tr key={r.id} onClick={() => setEdit(r)} style={{ cursor: 'pointer', opacity: r.estado === 'cancelada' ? .5 : 1 }}>
                <td><strong>{r.mesa || '—'}</strong></td><td>{r.nombre}<div className="mut">{r.telefono}{r.promotor_id ? ' · ' + pm[r.promotor_id] : ''}</div></td><td className="n">{r.personas}</td><td className="n">{fmtEur(r.importe)}</td>
                <td className="n">{Number(r.pago_previo) > 0 ? fmtEur(r.pago_previo) : '—'}<div className="mut">{r.metodo_pago}</div></td><td><span className={'chip ' + r.estado}>{r.walk_in ? 'walk-in' : r.estado}</span>{(Number(r.pago_puerta_efectivo) + Number(r.pago_puerta_visa)) > 0 && <div className="mut" style={{ fontSize: '.78rem' }}>Puerta: {Number(r.pago_puerta_efectivo) > 0 ? '💶' + fmtEur(r.pago_puerta_efectivo) + ' ' : ''}{Number(r.pago_puerta_visa) > 0 ? '💳' + fmtEur(r.pago_puerta_visa) : ''}</div>}</td></tr>)}</tbody></table>}
          <h3 style={{ marginTop: '1rem' }}>Precios ({tarifa?.nombre}{dow ? '' : ''})</h3>
          <div className="fila">{mesas.filter((m) => m.precio > 0).map((m) => <span key={m.id} className="chip" style={{ background: ocupadas[m.codigo] ? '#ccc' : undefined }}>{m.codigo}: {fmtEur(m.precio)}</span>)}</div>
        </div>
      </div>
      {edit && <ReservaForm r={edit} mesas={mesas} promotores={base.promotores} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
      {editMapa && <EditorMapa tarifa={editMapa.tarifa} mesas={editMapa.mesas} onClose={(ok) => { setEditMapa(null); ok && recBase() }} />}
    </>
  )
}
