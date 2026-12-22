import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Kpi, Error, Vacio } from '../ui'
import FicharBoton from './FicharBoton'
import { fmtFecha, fmtHora, fmtEur, fmtNum, horasEntre, costeFichaje, plusFestivo, cargarFestivos, q, hoyISO, isoDate, inicioMes, nombreCompleto } from '../lib'

function MisFichajes() {
  const { me } = useApp()
  const { data, recargar } = useCarga(() => q(supabase.from('fichajes').select('*').eq('trabajador_id', me.id).is('periodo_id', null).order('entrada', { ascending: false })), [me.id])
  const horas = (data || []).reduce((s, f) => s + horasEntre(f.entrada, f.salida), 0)
  const ses = (data || []).filter((f) => f.salida).reduce((s, f) => s + Number(f.sesiones), 0)
  const { data: fest } = useCarga(() => cargarFestivos(), [])
  const plus = (data || []).reduce((s, f) => s + plusFestivo(f, me, fest), 0)
  const importe = (data || []).filter((f) => f.salida).reduce((s, f) => s + costeFichaje(f, me), 0) + plus
  return (
    <>
      <div className="grid g2">
        <FicharBoton onCambio={recargar} />
        <div className="grid g2" style={{ alignContent: 'start' }}>
          <Kpi label="Horas este mes" value={fmtNum(horas, 1)} sub="Desde el último cierre de nóminas" />
          {me.tipo_pago === 'sesion' ? <Kpi label="Sesiones" value={fmtNum(ses, 1)} /> : null}
          {me.tipo_pago !== 'mensual' && <Kpi label="Importe estimado" value={fmtEur(importe)} sub={(plus ? `Incluye ${fmtEur(plus)} de plus festivo. ` : '') + 'Orientativo, la nómina final la cierra dirección'} />}
        </div>
      </div>
      <div className="card scroll">
        <h3>Mis fichajes del periodo</h3>
        {data?.length === 0 ? <Vacio>Aún no has fichado este mes.</Vacio> :
          <table className="tabla"><thead><tr><th>Día</th><th>Entrada</th><th>Salida</th><th className="n">Horas</th></tr></thead>
            <tbody>{data?.map((f) => <tr key={f.id}><td>{fmtFecha(f.entrada)}{f.atrasado && <div><span className="chip pendiente">de un mes anterior: se paga en este cierre</span></div>}</td><td>{fmtHora(f.entrada)}</td><td>{f.salida ? fmtHora(f.salida) : <span className="chip pendiente">dentro</span>}</td><td className="n">{fmtNum(horasEntre(f.entrada, f.salida), 2)}</td></tr>)}</tbody></table>}
      </div>
    </>
  )
}

function FichajeForm({ fichaje, trabajadores, onClose }) {
  const loc = (d) => (d ? isoDate(d) + 'T' + new Date(d).toTimeString().slice(0, 5) : '')
  const [v, setV] = useState({ trabajador_id: fichaje?.trabajador_id || '', entrada: loc(fichaje?.entrada) || hoyISO() + 'T23:30', salida: loc(fichaje?.salida), sesiones: fichaje?.sesiones ?? 1, nota: fichaje?.nota || '', plus_manual: fichaje?.plus_manual ?? '', motivo: '' })
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  async function guardar() {
    try {
      const row = { trabajador_id: Number(v.trabajador_id), entrada: new Date(v.entrada).toISOString(), salida: v.salida ? new Date(v.salida).toISOString() : null, sesiones: Number(v.sesiones) || 1, nota: v.nota || null, manual: true, plus_manual: v.plus_manual === '' || v.plus_manual === null ? null : Number(String(v.plus_manual).replace(',', '.')) }
      if (!row.trabajador_id) throw new Error('Elige un trabajador')
      if (!v.motivo.trim()) throw new Error('Escribe el motivo del cambio (queda en el historial)')
      await q(supabase.rpc('fichaje_guardar', { p_id: fichaje?.id || null, p_datos: row, p_motivo: v.motivo }))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  async function borrar() { const m = v.motivo.trim() || prompt('¿Por qué se borra este fichaje? (queda en el historial)'); if (!m) return; try { await q(supabase.rpc('fichaje_guardar', { p_id: fichaje.id, p_datos: {}, p_motivo: m, p_borrar: true })); onClose(true) } catch (e) { setErr(e.message) } }
  return (
    <Modal titulo={fichaje?.id ? 'Editar fichaje' : 'Añadir fichaje manual'} onClose={() => onClose(false)}>
      <label>Trabajador</label>
      <select value={v.trabajador_id} onChange={set('trabajador_id')}><option value="">—</option>{trabajadores.map((t) => <option key={t.id} value={t.id}>{nombreCompleto(t)}</option>)}</select>
      <div className="grid g2"><div><label>Entrada</label><input type="datetime-local" value={v.entrada} onChange={set('entrada')} /></div><div><label>Salida</label><input type="datetime-local" value={v.salida} onChange={set('salida')} /></div></div>
      <div className="grid g2"><div><label>Sesiones (para quien cobra por sesión)</label><input type="number" step="0.1" value={v.sesiones} onChange={set('sesiones')} /></div><div><label>Nota</label><input value={v.nota} onChange={set('nota')} /></div></div>
      <label>Plus de este turno (€)</label><input type="number" step="0.01" value={v.plus_manual} onChange={set('plus_manual')} placeholder="Vacío = lo que diga Festivos y pluses" />
      <div className="mut" style={{ fontSize: '.8rem' }}>Solo si quieres cambiar el plus de este turno en concreto. 0 = sin plus.</div>
      <label>Motivo del cambio (obligatorio)</label><input value={v.motivo} onChange={set('motivo')} placeholder="Ej.: se olvidó de fichar la salida" />
      <div className="mut" style={{ fontSize: '.8rem' }}>Queda guardado en el historial quién lo cambió, cuándo, por qué y cómo estaba antes.</div>
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar</button>{fichaje?.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
    </Modal>
  )
}

// El servidor devuelve como máximo 1000 filas por consulta: se piden por páginas
async function todas(consulta) {
  const filas = []
  for (;;) {
    const p = await q(consulta(filas.length, filas.length + 999))
    filas.push(...p)
    if (p.length < 1000) return filas
  }
}

const ACCION = { alta: 'Añadido', cambio: 'Cambiado', borrado: 'Borrado' }
function Historial() {
  const { es } = useApp()
  const { data: trab } = useCarga(() => (es.gestoria && !es.admin ? q(supabase.rpc('equipo')) : q(supabase.from('trabajadores').select('id,nombre,apellidos'))), [])
  const tmap = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  const { data } = useCarga(() => q(supabase.from('fichajes_historial').select('*').order('en', { ascending: false }).limit(200)), [])
  const hm = (x) => x ? `${fmtFecha(x.entrada)} ${fmtHora(x.entrada)}–${x.salida ? fmtHora(x.salida) : '…'}` : '—'
  return (
    <div className="card scroll">
      <h3>Historial de cambios en fichajes</h3>
      <p className="mut" style={{ marginTop: 0 }}>Cada vez que alguien añade, corrige o borra un fichaje a mano queda aquí. No se puede editar ni borrar.</p>
      {data?.length === 0 ? <Vacio>Todavía no se ha cambiado ningún fichaje.</Vacio> :
        <table className="tabla"><thead><tr><th>Cuándo</th><th>Quién</th><th>Trabajador</th><th>Qué</th><th>Antes</th><th>Después</th><th>Motivo</th></tr></thead>
          <tbody>{data?.map((h) => <tr key={h.id}><td>{fmtFecha(h.en)} {fmtHora(h.en)}</td><td>{h.por_nombre || '—'}</td><td>{nombreCompleto(tmap[h.trabajador_id]) || '—'}</td>
            <td><span className={'chip ' + (h.accion === 'borrado' ? 'cancelado' : h.accion === 'alta' ? 'entregado' : 'pendiente')}>{ACCION[h.accion]}</span></td>
            <td className="mut">{hm(h.antes)}</td><td>{hm(h.despues)}</td><td>{h.motivo || '—'}</td></tr>)}</tbody></table>}
    </div>
  )
}

function TodosFichajes() {
  const { es } = useApp()
  const [desde, setDesde] = useState(es.gestoria ? inicioMes() : isoDate(new Date(Date.now() - 2 * 864e5)))
  const [hasta, setHasta] = useState(hoyISO())
  const [edit, setEdit] = useState(null)
  const { data: trab } = useCarga(() => (es.gestor ? q(supabase.from('trabajadores').select('*').eq('activo', true).order('nombre')) : q(supabase.rpc('equipo'))), [])
  const { data, recargar } = useCarga(async () => {
    const [a, b] = await Promise.all([
      q(supabase.from('fichajes').select('*').is('salida', null).order('entrada', { ascending: false })),
      todas((a, b) => supabase.from('fichajes').select('*').not('salida', 'is', null).gte('entrada', new Date(desde + 'T00:00:00').toISOString()).lte('entrada', new Date(hasta + 'T23:59:59').toISOString()).order('entrada', { ascending: false }).order('id').range(a, b)),
    ])
    return [...a, ...b]
  }, [desde, hasta])
  const { data: fest } = useCarga(() => cargarFestivos(), [data])
  const { data: sinSalida } = useCarga(() => q(supabase.rpc('salidas_pendientes')), [data])
  const olvidos = Object.fromEntries((sinSalida || []).map((x) => [x.fichaje_id, x]))
  const tmap = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  const dentro = (data || []).filter((f) => !f.salida)
  const resto = (data || []).filter((f) => f.salida)
  const fila = (f) => { const t = tmap[f.trabajador_id]; return (
    <tr key={f.id}><td>{nombreCompleto(t)}<div className="mut">{t?.zona}{t?.empresa ? ' · ' + t.empresa : ''}</div></td><td>{fmtFecha(f.entrada)}{f.atrasado && <div><span className="chip pendiente">mes anterior</span></div>}</td><td>{fmtHora(f.entrada)}</td><td>{f.salida ? fmtHora(f.salida) : olvidos[f.id] ? <span className="chip cancelado" title={'Debía salir como tarde a las ' + fmtHora(olvidos[f.id].limite)}>salida sin fichar</span> : <span className="chip pendiente">dentro</span>}</td>
      <td className="n">{fmtNum(horasEntre(f.entrada, f.salida || new Date()), 2)}</td>{es.admin && <td className="n">{fmtEur(costeFichaje({ ...f, salida: f.salida || new Date() }, t))}{plusFestivo(f, t, fest) ? <div><span className="chip entregado">+{fmtEur(plusFestivo(f, t, fest))} plus</span></div> : null}</td>}
      {es.editaFichajes && <td><button className="btn sec peq" onClick={() => setEdit(f)} disabled={!!f.periodo_id} title={f.periodo_id ? 'Mes ya cerrado' : ''}>Editar</button></td>}</tr>) }
  return (
    <>
      <div className="card">
        <div className="fila entre"><h3>Dentro ahora ({dentro.length}){Object.keys(olvidos).length > 0 && <span className="chip cancelado" style={{ marginLeft: '.5rem' }}>{Object.keys(olvidos).length} sin fichar la salida</span>}</h3>{es.editaFichajes && <button className="btn peq" onClick={() => setEdit({})}>+ Fichaje manual</button>}</div>
        {dentro.length === 0 ? <p className="mut">Nadie fichado ahora mismo.</p> :
          <div className="scroll"><table className="tabla"><tbody>{dentro.map(fila)}</tbody></table></div>}
      </div>
      <div className="card scroll">
        <div className="fila entre"><h3>Registro de jornada</h3>
          <div className="fila"><input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} style={{ width: 'auto' }} /> a <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} style={{ width: 'auto' }} /></div></div>
        <table className="tabla"><thead><tr><th>Trabajador</th><th>Día</th><th>Entrada</th><th>Salida</th><th className="n">Horas</th>{es.admin && <th className="n">Coste</th>}{es.editaFichajes && <th></th>}</tr></thead>
          <tbody>{resto.map(fila)}</tbody></table>
        {resto.length === 0 && <Vacio>Sin fichajes en estas fechas.</Vacio>}
      </div>
      {edit && <FichajeForm fichaje={edit} trabajadores={trab || []} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
    </>
  )
}

export default function Fichaje() {
  const { es } = useApp()
  const [tab, setTab] = useState(es.admin || es.gestoria ? 'todos' : 'mio')
  return (
    <>
      <h1>Fichaje</h1>
      {(es.admin || es.gestoria) && <div className="tabs"><button className={tab === 'todos' ? 'on' : ''} onClick={() => setTab('todos')}>Todo el equipo</button><button className={tab === 'mio' ? 'on' : ''} onClick={() => setTab('mio')}>Mi fichaje</button><button className={tab === 'historial' ? 'on' : ''} onClick={() => setTab('historial')}>Historial de cambios</button></div>}
      {tab === 'mio' ? <MisFichajes /> : tab === 'historial' ? <Historial /> : <TodosFichajes />}
    </>
  )
}
