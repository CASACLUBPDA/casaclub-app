import { useState } from 'react'
import { supabase } from '../supabase'
import { useCarga, Modal, Error, Vacio, Kpi } from '../ui'
import { fmtEur, fmtFecha, q, inicioMes, finMes, hoyISO, mesLargo } from '../lib'

const n = (v) => Number(v) || 0
const TIPOS = { lista: 'Personas en lista', entrada: 'Entradas vendidas', mesa: 'Mesa (gasto)' }

export default function Promotores() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [edit, setEdit] = useState(null); const [reg, setReg] = useState(null); const [ver, setVer] = useState(null)
  const [err, setErr] = useState(null)
  const desde = mes + '-01', hasta = finMes(new Date(desde + 'T12:00:00'))
  const { data, recargar } = useCarga(async () => {
    const [proms, regs, reservas, eventos] = await Promise.all([
      q(supabase.from('promotores').select('*').order('nombre')),
      q(supabase.from('promotor_registros').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha')),
      q(supabase.from('reservas').select('*').not('promotor_id', 'is', null).neq('estado', 'cancelada').gte('fecha', desde).lte('fecha', hasta)),
      q(supabase.from('eventos').select('id,fecha,nombre').gte('fecha', desde).lte('fecha', hasta).order('fecha')),
    ])
    return { proms, regs, reservas, eventos }
  }, [mes])
  const calc = (p) => {
    const rs = (data?.regs || []).filter((r) => r.promotor_id === p.id)
    const vip = (data?.reservas || []).filter((r) => r.promotor_id === p.id)
    const lista = rs.filter((r) => r.tipo === 'lista').reduce((s, r) => s + r.cantidad, 0)
    const entradas = rs.filter((r) => r.tipo === 'entrada').reduce((s, r) => s + r.cantidad, 0)
    const mesasN = rs.filter((r) => r.tipo === 'mesa').reduce((s, r) => s + (r.cantidad || 1), 0) + vip.length
    const gastoMesas = rs.filter((r) => r.tipo === 'mesa').reduce((s, r) => s + n(r.importe), 0) + vip.reduce((s, r) => s + n(r.importe), 0)
    const comision = n(p.fijo_mensual) + lista * n(p.pago_lista) + entradas * n(p.pago_entrada) + gastoMesas * n(p.porcentaje_mesa) / 100
    return { rs, vip, lista, entradas, mesasN, gastoMesas, comision }
  }
  const activos = (data?.proms || []).filter((p) => p.activo)
  const totCom = activos.reduce((s, p) => s + calc(p).comision, 0)
  async function guardarProm() {
    try {
      const { id, ...row } = edit
      for (const k of ['pago_lista', 'pago_entrada', 'porcentaje_mesa', 'fijo_mensual']) row[k] = n(row[k])
      if (!row.nombre) throw new Error('Pon el nombre')
      if (id) await q(supabase.from('promotores').update(row).eq('id', id)); else await q(supabase.from('promotores').insert(row))
      setEdit(null); recargar()
    } catch (e) { setErr(e.message) }
  }
  async function guardarReg() {
    try {
      const row = { promotor_id: Number(reg.promotor_id), fecha: reg.fecha, evento_id: reg.evento_id || null, tipo: reg.tipo, cantidad: Number(reg.cantidad) || 0, importe: n(reg.importe), nota: reg.nota || null }
      if (!row.promotor_id) throw new Error('Elige promotor')
      if (reg.id) await q(supabase.from('promotor_registros').update(row).eq('id', reg.id)); else await q(supabase.from('promotor_registros').insert(row))
      setReg(null); recargar()
    } catch (e) { setErr(e.message) }
  }
  async function borrarReg(r) { if (confirm('¿Borrar registro?')) { await q(supabase.from('promotor_registros').delete().eq('id', r.id)); recargar() } }
  const pv = ver && data?.proms.find((p) => p.id === ver)
  return (
    <>
      <div className="fila entre"><h1>Promotores</h1><div className="fila"><button className="btn sec" onClick={() => setEdit({ activo: true })}>+ Promotor</button><button className="btn" onClick={() => setReg({ fecha: hoyISO(), tipo: 'lista', cantidad: '' })}>+ Apuntar lista / entradas / mesa</button></div></div>
      <div className="fila" style={{ marginBottom: '1rem' }}><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }} /></div>
      <div className="grid g3"><Kpi label="Comisiones del mes" value={fmtEur(totCom)} sub={mesLargo(desde)} />
        <Kpi label="Personas en lista" value={activos.reduce((s, p) => s + calc(p).lista, 0)} /><Kpi label="Mesas VIP de promotores" value={activos.reduce((s, p) => s + calc(p).mesasN, 0)} /></div>
      <div className="card scroll">
        <table className="tabla"><thead><tr><th>Promotor</th><th>Condiciones</th><th className="n">Lista</th><th className="n">Entradas</th><th className="n">Mesas</th><th className="n">Gasto mesas</th><th className="n">Comisión</th><th></th></tr></thead>
          <tbody>{activos.map((p) => { const c = calc(p); return <tr key={p.id}>
            <td><strong style={{ cursor: 'pointer' }} onClick={() => setVer(p.id)}>{p.nombre}</strong><div className="mut">{p.contacto} {p.telefono}</div></td>
            <td className="mut" style={{ maxWidth: 260 }}>{p.condiciones}<div>{[p.fijo_mensual > 0 && `${fmtEur(p.fijo_mensual)} fijo`, p.pago_lista > 0 && `${fmtEur(p.pago_lista)}/pax lista`, p.pago_entrada > 0 && `${fmtEur(p.pago_entrada)}/entrada`, p.porcentaje_mesa > 0 && `${p.porcentaje_mesa}% mesas`].filter(Boolean).join(' · ')}</div></td>
            <td className="n">{c.lista}</td><td className="n">{c.entradas}</td><td className="n">{c.mesasN}</td><td className="n">{fmtEur(c.gastoMesas)}</td><td className="n"><strong>{fmtEur(c.comision)}</strong></td>
            <td><div className="fila"><button className="btn sec peq" onClick={() => setVer(p.id)}>Detalle</button><button className="btn sec peq" onClick={() => setEdit(p)}>Editar</button></div></td></tr> })}</tbody></table>
        {activos.length === 0 && <Vacio>No hay promotores.</Vacio>}
      </div>
      {pv && <Modal titulo={`${pv.nombre} · ${mesLargo(desde)}`} onClose={() => setVer(null)}>
        {(() => { const c = calc(pv); return <>
          {c.rs.length === 0 && c.vip.length === 0 && <p className="mut">Nada apuntado este mes.</p>}
          <table className="tabla"><tbody>
            {c.rs.map((r) => <tr key={r.id}><td>{fmtFecha(r.fecha)}</td><td>{TIPOS[r.tipo]}</td><td className="n">{r.cantidad}</td><td className="n">{r.importe > 0 ? fmtEur(r.importe) : ''}</td><td className="mut">{r.nota}</td><td><button className="btn sec peq" onClick={() => { setVer(null); setReg(r) }}>Editar</button> <button className="btn sec peq" onClick={() => borrarReg(r)}>✕</button></td></tr>)}
            {c.vip.map((r) => <tr key={'v' + r.id}><td>{fmtFecha(r.fecha)}</td><td>Reserva VIP mesa {r.mesa}</td><td className="n">1</td><td className="n">{fmtEur(r.importe)}</td><td className="mut">{r.nombre}</td><td></td></tr>)}
            <tr className="tot"><td colSpan={3}>Comisión</td><td className="n">{fmtEur(c.comision)}</td><td colSpan={2}></td></tr></tbody></table></> })()}
      </Modal>}
      {edit && <Modal titulo={edit.id ? 'Editar promotor' : 'Nuevo promotor'} onClose={() => setEdit(null)}>
        <div className="grid g2">
          <div><label>Nombre</label><input value={edit.nombre || ''} onChange={(e) => setEdit({ ...edit, nombre: e.target.value })} /></div>
          <div><label>Contacto</label><input value={edit.contacto || ''} onChange={(e) => setEdit({ ...edit, contacto: e.target.value })} /></div>
          <div><label>Teléfono</label><input value={edit.telefono || ''} onChange={(e) => setEdit({ ...edit, telefono: e.target.value })} /></div>
          <div><label>Email</label><input value={edit.email || ''} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></div>
          <div><label>Fijo mensual (€)</label><input type="number" value={edit.fijo_mensual ?? ''} onChange={(e) => setEdit({ ...edit, fijo_mensual: e.target.value })} /></div>
          <div><label>€ por persona en lista</label><input type="number" step="0.01" value={edit.pago_lista ?? ''} onChange={(e) => setEdit({ ...edit, pago_lista: e.target.value })} /></div>
          <div><label>€ por entrada vendida</label><input type="number" step="0.01" value={edit.pago_entrada ?? ''} onChange={(e) => setEdit({ ...edit, pago_entrada: e.target.value })} /></div>
          <div><label>% sobre el gasto de sus mesas</label><input type="number" step="0.1" value={edit.porcentaje_mesa ?? ''} onChange={(e) => setEdit({ ...edit, porcentaje_mesa: e.target.value })} /></div>
        </div>
        <label>Condiciones (texto libre)</label><textarea rows={3} value={edit.condiciones || ''} onChange={(e) => setEdit({ ...edit, condiciones: e.target.value })} />
        <label className="fila" style={{ color: 'var(--tinta)' }}><input type="checkbox" style={{ width: 'auto' }} checked={!!edit.activo} onChange={(e) => setEdit({ ...edit, activo: e.target.checked })} /> Activo</label>
        <Error msg={err} /><button className="btn" onClick={guardarProm}>Guardar</button>
      </Modal>}
      {reg && <Modal titulo="Apuntar al promotor" onClose={() => setReg(null)}>
        <div className="grid g2">
          <div><label>Promotor</label><select value={reg.promotor_id || ''} onChange={(e) => setReg({ ...reg, promotor_id: e.target.value })}><option value="">—</option>{activos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select></div>
          <div><label>Fiesta</label><select value={reg.evento_id || ''} onChange={(e) => { const ev = data.eventos.find((x) => String(x.id) === e.target.value); setReg({ ...reg, evento_id: e.target.value, fecha: ev?.fecha || reg.fecha }) }}><option value="">—</option>{data?.eventos.map((e) => <option key={e.id} value={e.id}>{fmtFecha(e.fecha)} {e.nombre}</option>)}</select></div>
          <div><label>Fecha</label><input type="date" value={reg.fecha} onChange={(e) => setReg({ ...reg, fecha: e.target.value })} /></div>
          <div><label>Tipo</label><select value={reg.tipo} onChange={(e) => setReg({ ...reg, tipo: e.target.value })}>{Object.entries(TIPOS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
          <div><label>{reg.tipo === 'mesa' ? 'Nº de mesas' : 'Cantidad de personas'}</label><input type="number" value={reg.cantidad} onChange={(e) => setReg({ ...reg, cantidad: e.target.value })} /></div>
          {reg.tipo === 'mesa' && <div><label>Gasto de las mesas (€)</label><input type="number" step="0.01" value={reg.importe ?? ''} onChange={(e) => setReg({ ...reg, importe: e.target.value })} /></div>}
        </div>
        <label>Nota</label><input value={reg.nota || ''} onChange={(e) => setReg({ ...reg, nota: e.target.value })} />
        <p className="mut">Las reservas VIP con este promotor asignado se cuentan solas.</p>
        <Error msg={err} /><button className="btn" onClick={guardarReg}>Guardar</button>
      </Modal>}
    </>
  )
}
