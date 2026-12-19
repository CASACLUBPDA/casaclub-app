import { useState } from 'react'
import { supabase } from '../supabase'
import { useCarga, Modal, Error, Vacio, Kpi } from '../ui'
import { fmtEur, fmtFecha, fmtPct, q, PUNTOS_VENTA, importeLinea, inicioMes, finMes, hoyISO, lunesDe } from '../lib'

const n = (v) => Number(v) || 0

function CierreForm({ cierre, eventos, onClose }) {
  const lineasIni = PUNTOS_VENTA.map((p) => cierre?.cierre_lineas?.find((l) => l.punto_venta === p) || { punto_venta: p, efectivo: '', preventa: '', visas: '', sistema: '' })
  const extra = (cierre?.cierre_lineas || []).filter((l) => !PUNTOS_VENTA.includes(l.punto_venta))
  const [lineas, setLineas] = useState([...lineasIni, ...extra])
  const [gastos, setGastos] = useState(cierre?.cierre_gastos?.length ? cierre.cierre_gastos : [{ concepto: '', importe: '' }])
  const [v, setV] = useState({ fecha: cierre?.fecha || hoyISO(), nombre: cierre?.nombre || '', pax: cierre?.pax || '', evento_id: cierre?.evento_id || '', notas: cierre?.notas || '' })
  const [err, setErr] = useState(null); const [busy, setBusy] = useState(false)
  const setL = (i, k, val) => setLineas(lineas.map((l, j) => (j === i ? { ...l, [k]: val } : l)))
  const tot = (l) => n(l.efectivo) + n(l.preventa) + n(l.visas)
  const T = { e: 0, p: 0, v: 0, t: 0, s: 0 }; lineas.forEach((l) => { T.e += n(l.efectivo); T.p += n(l.preventa); T.v += n(l.visas); T.t += tot(l); T.s += n(l.sistema) })
  const G = gastos.reduce((s, g) => s + n(g.importe), 0)
  async function guardar() {
    setErr(null); setBusy(true)
    try {
      const ev = eventos.find((e) => String(e.id) === String(v.evento_id))
      const row = { fecha: v.fecha, nombre: v.nombre || ev?.nombre || 'Casa Club', pax: v.pax ? Number(v.pax) : null, evento_id: v.evento_id || null, notas: v.notas || null }
      let id = cierre?.id
      if (id) await q(supabase.from('cierres').update(row).eq('id', id)); else id = (await q(supabase.from('cierres').insert(row).select()))[0].id
      await q(supabase.from('cierre_lineas').delete().eq('cierre_id', id))
      await q(supabase.from('cierre_gastos').delete().eq('cierre_id', id))
      const ls = lineas.filter((l) => tot(l) || n(l.sistema)).map((l) => ({ cierre_id: id, punto_venta: l.punto_venta, efectivo: n(l.efectivo), preventa: n(l.preventa), visas: n(l.visas), sistema: l.sistema === '' || l.sistema == null ? null : n(l.sistema) }))
      if (ls.length) await q(supabase.from('cierre_lineas').insert(ls))
      const gs = gastos.filter((g) => n(g.importe)).map((g) => ({ cierre_id: id, concepto: g.concepto, importe: n(g.importe) }))
      if (gs.length) await q(supabase.from('cierre_gastos').insert(gs))
      onClose(true)
    } catch (e) { setErr(e.message) }
    setBusy(false)
  }
  async function borrar() { if (confirm('¿Borrar este cierre?')) { await q(supabase.from('cierres').delete().eq('id', cierre.id)); onClose(true) } }
  const inp = (i, k) => <input type="number" step="0.01" inputMode="decimal" value={lineas[i][k] ?? ''} onChange={(e) => setL(i, k, e.target.value)} style={{ minWidth: 80, textAlign: 'right' }} />
  return (
    <Modal titulo={cierre?.id ? 'Editar cierre' : 'Nuevo cierre de caja'} onClose={() => onClose(false)}>
      <div className="grid g4">
        <div><label>Fecha</label><input type="date" value={v.fecha} onChange={(e) => setV({ ...v, fecha: e.target.value })} /></div>
        <div><label>Fiesta</label><select value={v.evento_id} onChange={(e) => { const ev = eventos.find((x) => String(x.id) === e.target.value); setV({ ...v, evento_id: e.target.value, nombre: ev?.nombre || v.nombre, fecha: ev?.fecha || v.fecha }) }}>
          <option value="">—</option>{eventos.map((e) => <option key={e.id} value={e.id}>{fmtFecha(e.fecha)} {e.nombre}</option>)}</select></div>
        <div><label>Nombre</label><input value={v.nombre} onChange={(e) => setV({ ...v, nombre: e.target.value })} /></div>
        <div><label>PAX</label><input type="number" value={v.pax} onChange={(e) => setV({ ...v, pax: e.target.value })} /></div>
      </div>
      <div className="scroll" style={{ marginTop: '.8rem' }}>
        <table className="tabla"><thead><tr><th>Punto de venta</th><th className="n">Efectivo</th><th className="n">Preventa</th><th className="n">Visas</th><th className="n">Total</th><th className="n">Papillon / TPV</th><th className="n">Dif.</th></tr></thead>
          <tbody>{lineas.map((l, i) => <tr key={i}><td>{PUNTOS_VENTA.includes(l.punto_venta) ? l.punto_venta : <input value={l.punto_venta} onChange={(e) => setL(i, 'punto_venta', e.target.value)} />}</td>
            <td>{inp(i, 'efectivo')}</td><td>{inp(i, 'preventa')}</td><td>{inp(i, 'visas')}</td><td className="n">{fmtEur(tot(l))}</td><td>{inp(i, 'sistema')}</td>
            <td className="n" style={{ color: l.sistema !== '' && l.sistema != null && Math.abs(tot(l) - n(l.sistema)) > 0.5 ? 'var(--mal)' : undefined }}>{l.sistema !== '' && l.sistema != null ? fmtEur(tot(l) - n(l.sistema)) : ''}</td></tr>)}
            <tr className="tot"><td>Recaudación</td><td className="n">{fmtEur(T.e)}</td><td className="n">{fmtEur(T.p)}</td><td className="n">{fmtEur(T.v)}</td><td className="n">{fmtEur(T.t)}</td><td className="n">{fmtEur(T.s)}</td><td className="n">{fmtEur(T.t - T.s)}</td></tr></tbody></table>
      </div>
      <button className="btn sec peq" onClick={() => setLineas([...lineas, { punto_venta: 'Otro', efectivo: '', preventa: '', visas: '', sistema: '' }])}>+ Otro punto de venta</button>
      <h3 style={{ marginTop: '1rem' }}>Gastos pagados de caja</h3>
      {gastos.map((g, i) => <div key={i} className="fila" style={{ marginBottom: '.3rem', flexWrap: 'nowrap' }}><input placeholder="Concepto" value={g.concepto || ''} onChange={(e) => setGastos(gastos.map((x, j) => (j === i ? { ...x, concepto: e.target.value } : x)))} />
        <input type="number" step="0.01" placeholder="€" value={g.importe} onChange={(e) => setGastos(gastos.map((x, j) => (j === i ? { ...x, importe: e.target.value } : x)))} style={{ width: 120 }} /></div>)}
      <button className="btn sec peq" onClick={() => setGastos([...gastos, { concepto: '', importe: '' }])}>+ Gasto</button>
      <div className="card" style={{ marginTop: '1rem' }}><div className="fila entre"><span>Efectivo − gastos = <strong>Total líquido a ingresar</strong></span><strong style={{ fontSize: '1.3rem' }}>{fmtEur(T.e - G)}</strong></div></div>
      <label>Notas</label><input value={v.notas} onChange={(e) => setV({ ...v, notas: e.target.value })} />
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar} disabled={busy}>Guardar cierre</button>{cierre?.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
    </Modal>
  )
}

export default function Facturacion() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [edit, setEdit] = useState(null)
  const desde = mes + '-01', hasta = finMes(new Date(desde + 'T12:00:00'))
  const { data, recargar } = useCarga(() => q(supabase.from('cierres').select('*, cierre_lineas(*), cierre_gastos(*)').gte('fecha', desde).lte('fecha', hasta).order('fecha').order('id')), [mes])
  const { data: eventos } = useCarga(() => q(supabase.from('eventos').select('id,fecha,nombre').gte('fecha', desde).lte('fecha', hasta).order('fecha')), [mes])
  const cierres = data || []
  const totC = (c) => c.cierre_lineas.reduce((s, l) => s + importeLinea(l), 0)
  const porPV = {}; cierres.forEach((c) => c.cierre_lineas.forEach((l) => { porPV[l.punto_venta] = (porPV[l.punto_venta] || 0) + importeLinea(l) }))
  const total = cierres.reduce((s, c) => s + totC(c), 0)
  const pax = cierres.reduce((s, c) => s + (c.pax || 0), 0)
  const gastos = cierres.reduce((s, c) => s + c.cierre_gastos.reduce((a, g) => a + n(g.importe), 0), 0)
  const porSemana = {}; cierres.forEach((c) => { const k = lunesDe(new Date(c.fecha + 'T12:00:00')); porSemana[k] = (porSemana[k] || 0) + totC(c) })
  const pvs = [...PUNTOS_VENTA, ...Object.keys(porPV).filter((p) => !PUNTOS_VENTA.includes(p))].filter((p) => porPV[p])
  return (
    <>
      <div className="fila entre"><h1>Facturación</h1><button className="btn" onClick={() => setEdit({})}>+ Nuevo cierre</button></div>
      <div className="fila" style={{ marginBottom: '1rem' }}><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }} /></div>
      <div className="grid g4">
        <Kpi label="Total del mes" value={fmtEur(total)} sub={`${cierres.length} aperturas`} />
        <Kpi label="PAX" value={pax.toLocaleString('es-ES')} sub={pax ? `${fmtEur(total / pax)} por persona` : ''} />
        <Kpi label="Media por apertura" value={fmtEur(cierres.length ? total / cierres.length : 0)} />
        <Kpi label="Gastos de caja" value={fmtEur(gastos)} />
      </div>
      <div className="grid g2">
        <div className="card scroll"><h3>Por punto de venta</h3>
          {pvs.length === 0 ? <Vacio>Sin datos este mes.</Vacio> : <table className="tabla"><tbody>
            {pvs.map((p) => <tr key={p}><td>{p}</td><td style={{ width: '40%' }}><div className="barra"><div style={{ width: (porPV[p] / total) * 100 + '%' }} /></div></td><td className="n">{fmtEur(porPV[p])}</td><td className="n mut">{fmtPct(porPV[p] / total)}</td></tr>)}
            <tr className="tot"><td>Total</td><td></td><td className="n">{fmtEur(total)}</td><td></td></tr></tbody></table>}
        </div>
        <div className="card scroll"><h3>Por semana</h3>
          <table className="tabla"><tbody>{Object.entries(porSemana).map(([k, v]) => <tr key={k}><td>Semana del {fmtFecha(k, { day: 'numeric', month: 'short' })}</td><td className="n">{fmtEur(v)}</td></tr>)}</tbody></table>
        </div>
      </div>
      <div className="card scroll"><h3>Cierres</h3>
        {cierres.length === 0 ? <Vacio>No hay cierres este mes.</Vacio> :
          <table className="tabla"><thead><tr><th>Día</th><th>Fiesta</th><th className="n">PAX</th><th className="n">Efectivo</th><th className="n">Preventa</th><th className="n">Visas</th><th className="n">Total</th><th className="n">Dif. TPV</th><th className="n">Gastos</th><th className="n">Líquido</th></tr></thead>
            <tbody>{cierres.map((c) => {
              const e = c.cierre_lineas.reduce((s, l) => s + n(l.efectivo), 0), p = c.cierre_lineas.reduce((s, l) => s + n(l.preventa), 0), vv = c.cierre_lineas.reduce((s, l) => s + n(l.visas), 0)
              const t = c.cierre_lineas.reduce((s, l) => s + n(l.total), 0), si = c.cierre_lineas.reduce((s, l) => s + n(l.sistema), 0), g = c.cierre_gastos.reduce((s, x) => s + n(x.importe), 0)
              return <tr key={c.id} onClick={() => setEdit(c)} style={{ cursor: 'pointer' }}><td>{fmtFecha(c.fecha)}</td><td>{c.nombre}</td><td className="n">{c.pax}</td><td className="n">{fmtEur(e)}</td><td className="n">{fmtEur(p)}</td><td className="n">{fmtEur(vv)}</td>
                <td className="n"><strong>{fmtEur(totC(c))}</strong></td><td className="n" style={{ color: t && Math.abs(t - si) > 1 ? 'var(--mal)' : undefined }}>{t ? fmtEur(t - si) : '—'}</td><td className="n">{fmtEur(g)}</td><td className="n">{fmtEur(e - g)}</td></tr>
            })}</tbody></table>}
      </div>
      {edit && <CierreForm cierre={edit} eventos={eventos || []} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
    </>
  )
}
