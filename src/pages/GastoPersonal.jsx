import { useState } from 'react'
import { supabase } from '../supabase'
import { useCarga, Modal, Error, Kpi, Vacio } from '../ui'
import { fmtEur, fmtFecha, fmtPct, q, importeLinea, inicioMes, finMes, lunesDe, isoDate, costeFichaje, plusFestivo, cargarFestivos, mesLargo } from '../lib'

const n = (v) => Number(v) || 0

export default function GastoPersonal() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [edit, setEdit] = useState(null); const [err, setErr] = useState(null)
  const desde = mes + '-01', hasta = finMes(new Date(desde + 'T12:00:00'))
  const { data, recargar } = useCarga(async () => {
    const [cierres, facturas, periodo, resumen, trab, fich, fest] = await Promise.all([
      q(supabase.from('cierres').select('fecha, cierre_lineas(total,sistema)').gte('fecha', desde).lte('fecha', hasta)),
      q(supabase.from('facturas_externas').select('*').gte('fecha', desde).lte('fecha', hasta).order('fecha')),
      q(supabase.from('periodos_nomina').select('*, nomina_lineas(total, trabajador_id)').eq('mes', desde).maybeSingle()),
      q(supabase.from('nominas_resumen').select('*').eq('mes', desde).maybeSingle()),
      q(supabase.from('trabajadores').select('*')),
      q(supabase.from('fichajes').select('*').not('salida', 'is', null).gte('entrada', desde + 'T06:00:00').lte('entrada', isoDate(new Date(new Date(hasta + 'T12:00:00').getTime() + 864e5)) + 'T06:00:00')),
      cargarFestivos(),
    ])
    return { cierres, facturas, periodo, resumen, trab, fich, fest }
  }, [mes])
  if (!data) return <h1>% Gasto de personal</h1>
  const tm = Object.fromEntries(data.trab.map((t) => [t.id, t]))
  const diasMes = new Date(desde.slice(0, 4), desde.slice(5, 7), 0).getDate()
  const mensuales = data.trab.filter((t) => t.activo && t.tipo_pago === 'mensual' && t.rol !== 'externo').reduce((s, t) => s + n(t.precio), 0)
  const fact = data.cierres.reduce((s, c) => s + c.cierre_lineas.reduce((a, l) => a + importeLinea(l), 0), 0)
  const ext = data.facturas.reduce((s, f) => s + n(f.importe), 0)
  // Los externos (DJ, seguridad o limpieza externa) cuentan por su factura, no por fichajes
  const fichP = data.fich.filter((f) => tm[f.trabajador_id]?.rol !== 'externo')
  const estFich = fichP.reduce((s, f) => s + (costeFichaje(f, tm[f.trabajador_id]) + plusFestivo(f, tm[f.trabajador_id], data.fest)), 0)
  const cerrado = data.periodo?.cerrado
  const pagosApp = cerrado ? data.periodo.nomina_lineas.reduce((s, l) => s + n(l.total), 0) : estFich + mensuales
  // Lo que la app calcula que cobra cada persona (horas × tarifa, sesiones o sueldo fijo)
  const porPersona = {}
  if (cerrado) data.periodo.nomina_lineas.forEach((l) => { porPersona[l.trabajador_id] = (porPersona[l.trabajador_id] || 0) + n(l.total) })
  else {
    fichP.forEach((f) => { porPersona[f.trabajador_id] = (porPersona[f.trabajador_id] || 0) + (costeFichaje(f, tm[f.trabajador_id]) + plusFestivo(f, tm[f.trabajador_id], data.fest)) })
    data.trab.filter((t) => t.activo && t.tipo_pago === 'mensual' && t.rol !== 'externo').forEach((t) => { porPersona[t.id] = (porPersona[t.id] || 0) + n(t.precio) })
  }
  // Con resumen de la gestoría: coste empresa de las nóminas + lo que se paga por encima del líquido de nómina
  const res = data.resumen
  const liqRes = {}; (res?.lineas || []).forEach((l) => { if (l.trabajador_id) liqRes[l.trabajador_id] = (liqRes[l.trabajador_id] || 0) + n(l.liquido) })
  const extraFuera = res ? Object.entries(porPersona).reduce((s, [id, v]) => s + Math.max(0, v - (liqRes[id] || 0)), 0) : 0
  const nominas = res ? n(res.coste_total) + extraFuera : pagosApp
  const coste = nominas + ext
  // semanas
  const semanas = {}
  const key = (d) => lunesDe(new Date(d))
  data.cierres.forEach((c) => { const k = key(c.fecha + 'T12:00:00'); (semanas[k] ||= { f: 0, p: 0, e: 0 }).f += c.cierre_lineas.reduce((a, l) => a + importeLinea(l), 0) })
  fichP.forEach((f) => { const d = new Date(f.entrada); d.setHours(d.getHours() - 8); const k = key(d); (semanas[k] ||= { f: 0, p: 0, e: 0 }).p += (costeFichaje(f, tm[f.trabajador_id]) + plusFestivo(f, tm[f.trabajador_id], data.fest)) })
  data.facturas.forEach((f) => { const k = key(f.fecha + 'T12:00:00'); (semanas[k] ||= { f: 0, p: 0, e: 0 }).e += n(f.importe) })
  // en meses cerrados sin fichajes (datos importados), repartimos la nómina por facturación
  const sinFich = (cerrado && estFich === 0) || !!res
  Object.values(semanas).forEach((s) => { if (res) s.p = 0; s.p += sinFich ? (fact ? nominas * (s.f / fact) : 0) : (mensuales * 7) / diasMes })
  async function guardar() {
    try {
      const row = { fecha: edit.fecha, empresa: edit.empresa, categoria: edit.categoria || 'seguridad', concepto: edit.concepto || null, importe: n(edit.importe) }
      if (!row.fecha || !row.empresa) throw new Error('Pon fecha y empresa')
      if (edit.id) await q(supabase.from('facturas_externas').update(row).eq('id', edit.id)); else await q(supabase.from('facturas_externas').insert(row))
      setEdit(null); recargar()
    } catch (e) { setErr(e.message) }
  }
  async function borrar() { if (confirm('¿Borrar factura?')) { await q(supabase.from('facturas_externas').delete().eq('id', edit.id)); setEdit(null); recargar() } }
  return (
    <>
      <h1>% Gasto de personal</h1>
      <div className="fila" style={{ marginBottom: '1rem' }}><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }} />
        <span className="mut">{res ? 'Con el resumen de nóminas de la gestoría: coste empresa de las nóminas + lo pagado por encima del líquido de nómina.' : cerrado ? 'Mes cerrado: se usan las nóminas cerradas.' : 'Mes abierto: estimación con fichajes × tarifas + sueldos fijos.'}</span></div>
      <div className="grid g4">
        <Kpi label="% gasto de personal" value={fmtPct(fact ? coste / fact : NaN)} sub={mesLargo(desde)} />
        <Kpi label="Facturación" value={fmtEur(fact)} />
        <Kpi label="Personal en nómina" value={fmtEur(nominas)} sub={res ? `Gestoría ${fmtEur(res.coste_total)} + fuera de nómina ${fmtEur(extraFuera)}` : fmtPct(fact ? nominas / fact : NaN) + ' de la facturación'} />
        <Kpi label="Facturas externos" value={fmtEur(ext)} sub="Seguridad, limpieza, DJ…" />
      </div>
      <div className="grid g2">
        <div className="card scroll"><h3>Por semana</h3>
          {Object.keys(semanas).length === 0 ? <Vacio>Sin datos.</Vacio> :
            <table className="tabla"><thead><tr><th>Semana</th><th className="n">Facturación</th><th className="n">Personal</th><th className="n">Externos</th><th className="n">%</th></tr></thead>
              <tbody>{Object.entries(semanas).sort().map(([k, s]) => <tr key={k}><td>{fmtFecha(k, { day: 'numeric', month: 'short' })}</td><td className="n">{fmtEur(s.f)}</td><td className="n">{fmtEur(s.p)}</td><td className="n">{fmtEur(s.e)}</td><td className="n"><strong>{fmtPct(s.f ? (s.p + s.e) / s.f : NaN)}</strong></td></tr>)}</tbody></table>}
          {sinFich && <p className="mut">{res ? 'El coste de nóminas del mes se reparte por semanas según lo facturado.' : 'Este mes se importó de tu Excel sin fichajes, así que la nómina se reparte por semanas según lo facturado.'}</p>}
        </div>
        <div className="card scroll">
          <div className="fila entre"><h3>Facturas de trabajadores externos</h3><button className="btn peq" onClick={() => setEdit({ fecha: hasta, categoria: 'seguridad' })}>+ Factura</button></div>
          {data.facturas.length === 0 ? <p className="mut">Ninguna este mes.</p> :
            <table className="tabla"><tbody>{data.facturas.map((f) => <tr key={f.id} onClick={() => setEdit(f)} style={{ cursor: 'pointer' }}><td>{fmtFecha(f.fecha)}</td><td>{f.empresa}<div className="mut">{f.categoria} · {f.concepto}</div></td><td className="n">{fmtEur(f.importe)}</td></tr>)}</tbody></table>}
        </div>
      </div>
      {edit && <Modal titulo={edit.id ? 'Editar factura' : 'Nueva factura de externos'} onClose={() => setEdit(null)}>
        <div className="grid g2">
          <div><label>Fecha</label><input type="date" value={edit.fecha || ''} onChange={(e) => setEdit({ ...edit, fecha: e.target.value })} /></div>
          <div><label>Empresa</label><input value={edit.empresa || ''} onChange={(e) => setEdit({ ...edit, empresa: e.target.value })} /></div>
          <div><label>Tipo</label><select value={edit.categoria} onChange={(e) => setEdit({ ...edit, categoria: e.target.value })}><option value="seguridad">Seguridad</option><option value="limpieza">Limpieza</option><option value="dj">DJ</option><option value="otros">Otros</option></select></div>
          <div><label>Importe (€)</label><input type="number" step="0.01" value={edit.importe ?? ''} onChange={(e) => setEdit({ ...edit, importe: e.target.value })} /></div>
        </div>
        <label>Concepto</label><input value={edit.concepto || ''} onChange={(e) => setEdit({ ...edit, concepto: e.target.value })} />
        <Error msg={err} />
        <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar</button>{edit.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
      </Modal>}
    </>
  )
}
