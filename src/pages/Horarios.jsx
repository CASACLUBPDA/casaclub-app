import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { cap, fmtFecha, isoDate, lunesDe, q, ZONAS, nombreCompleto, hoyISO } from '../lib'

const sumarDias = (iso, n) => isoDate(new Date(new Date(iso + 'T12:00:00').getTime() + n * 864e5))

function TurnoForm({ turno, trabajadores, eventos, onClose }) {
  const [v, setV] = useState({ fecha: turno.fecha || hoyISO(), hora_inicio: turno.hora_inicio?.slice(0, 5) || '23:30', hora_fin: turno.hora_fin?.slice(0, 5) || '06:00', zona: turno.zona || '', evento_id: turno.evento_id || '', nota: turno.nota || '' })
  const [sel, setSel] = useState(turno.trabajador_id ? [turno.trabajador_id] : [])
  const [filtro, setFiltro] = useState('')
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  const lista = trabajadores.filter((t) => (nombreCompleto(t) + ' ' + (t.zona || '')).toLowerCase().includes(filtro.toLowerCase()))
  async function guardar() {
    try {
      if (!sel.length) throw new Error('Elige al menos una persona')
      const tm = Object.fromEntries(trabajadores.map((t) => [t.id, t]))
      const base = { fecha: v.fecha, hora_inicio: v.hora_inicio || null, hora_fin: v.hora_fin || null, evento_id: v.evento_id || null, nota: v.nota || null }
      if (turno.id) await q(supabase.from('horarios').update({ ...base, trabajador_id: sel[0], zona: v.zona || tm[sel[0]]?.zona }).eq('id', turno.id))
      else await q(supabase.from('horarios').insert(sel.map((id) => ({ ...base, trabajador_id: id, zona: v.zona || tm[id]?.zona }))))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  async function borrar() { await q(supabase.from('horarios').delete().eq('id', turno.id)); onClose(true) }
  return (
    <Modal titulo={turno.id ? 'Editar turno' : 'Nuevos turnos'} onClose={() => onClose(false)}>
      <div className="grid g3">
        <div><label>Día</label><input type="date" value={v.fecha} onChange={set('fecha')} /></div>
        <div><label>Entrada</label><input type="time" value={v.hora_inicio} onChange={set('hora_inicio')} /></div>
        <div><label>Salida</label><input type="time" value={v.hora_fin} onChange={set('hora_fin')} /></div>
      </div>
      <div className="grid g2">
        <div><label>Zona (vacío = la habitual de cada uno)</label><select value={v.zona} onChange={set('zona')}><option value="">— habitual —</option>{ZONAS.map((z) => <option key={z}>{z}</option>)}</select></div>
        <div><label>Fiesta</label><select value={v.evento_id} onChange={set('evento_id')}><option value="">—</option>{eventos.map((e) => <option key={e.id} value={e.id}>{fmtFecha(e.fecha)} · {e.nombre}</option>)}</select></div>
      </div>
      <label>Personas ({sel.length} elegidas)</label>
      <input placeholder="Buscar por nombre o zona…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <div style={{ maxHeight: 220, overflow: 'auto', border: '1.5px solid var(--linea)', borderRadius: 10, marginTop: '.4rem', background: '#fff' }}>
        {lista.map((t) => <label key={t.id} className="fila" style={{ margin: 0, padding: '.35rem .6rem', color: 'var(--tinta)', fontWeight: 500 }}>
          <input type={turno.id ? 'radio' : 'checkbox'} style={{ width: 'auto' }} checked={sel.includes(t.id)} onChange={(e) => setSel(turno.id ? [t.id] : e.target.checked ? [...sel, t.id] : sel.filter((x) => x !== t.id))} />
          {nombreCompleto(t)} <span className="mut">· {t.zona}{t.empresa ? ' · ' + t.empresa : ''}</span></label>)}
      </div>
      <label>Nota</label><input value={v.nota} onChange={set('nota')} />
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar</button>{turno.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
    </Modal>
  )
}

export default function Horarios() {
  const { me, es } = useApp()
  const [lunes, setLunes] = useState(lunesDe(new Date()))
  const [edit, setEdit] = useState(null)
  const [msg, setMsg] = useState(null)
  const domingo = sumarDias(lunes, 6)
  const { data: trab } = useCarga(() => es.gestor ? q(supabase.from('trabajadores').select('*').eq('activo', true).order('nombre')) : q(supabase.rpc('equipo')), [])
  const { data: eventos } = useCarga(() => q(supabase.from('eventos').select('*').gte('fecha', sumarDias(lunes, -7)).order('fecha')), [lunes])
  const { data, recargar } = useCarga(() => {
    let x = supabase.from('horarios').select('*').gte('fecha', lunes).lte('fecha', domingo).order('hora_inicio')
    return q(x)
  }, [lunes])
  const tm = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  const dias = [...Array(7)].map((_, i) => sumarDias(lunes, i))

  async function copiarSemana() {
    const prev = await q(supabase.from('horarios').select('*').gte('fecha', sumarDias(lunes, -7)).lte('fecha', sumarDias(lunes, -1)))
    if (!prev.length) return setMsg('La semana anterior no tiene turnos.')
    if (!confirm(`Copiar ${prev.length} turnos de la semana anterior a esta?`)) return
    await q(supabase.from('horarios').insert(prev.map(({ id, evento_id, ...t }) => ({ ...t, fecha: sumarDias(t.fecha, 7) }))))
    setMsg(`${prev.length} turnos copiados.`); recargar()
  }

  return (
    <>
      <div className="fila entre"><h1>Horarios</h1>
        {es.gestor && <div className="fila"><button className="btn sec peq" onClick={copiarSemana}>Copiar semana anterior</button><button className="btn peq" onClick={() => setEdit({ fecha: lunes })}>+ Turnos</button></div>}</div>
      <div className="fila" style={{ marginBottom: '1rem' }}>
        <button className="btn sec peq" onClick={() => setLunes(sumarDias(lunes, -7))}>←</button>
        <strong>{fmtFecha(lunes, { day: 'numeric', month: 'short' })} – {fmtFecha(domingo, { day: 'numeric', month: 'short', year: 'numeric' })}</strong>
        <button className="btn sec peq" onClick={() => setLunes(sumarDias(lunes, 7))}>→</button>
        <button className="btn sec peq" onClick={() => setLunes(lunesDe(new Date()))}>Hoy</button>
      </div>
      {msg && <div className="okmsg">{msg}</div>}
      {data && data.length === 0 && <Vacio>{es.gestor ? 'No hay turnos esta semana. Pulsa “+ Turnos” para añadirlos.' : 'Todavía no hay turnos esta semana.'}</Vacio>}
      <div className="grid g2">
        {dias.map((d) => {
          const ts = (data || []).filter((h) => h.fecha === d)
          const ev = (eventos || []).filter((e) => e.fecha === d)
          if (!ts.length && !ev.length) return null
          const porZona = {}; ts.forEach((h) => { (porZona[h.zona || 'Sin zona'] ||= []).push(h) })
          return (
            <div key={d} className="card">
              <div className="fila entre"><h3>{cap(fmtFecha(d, { weekday: 'long', day: 'numeric', month: 'short' }))}</h3>{es.gestor && <button className="btn sec peq" onClick={() => setEdit({ fecha: d })}>+</button>}</div>
              {ev.map((e) => <div key={e.id} className="chip" style={{ background: 'var(--amarillo)', marginBottom: '.4rem' }}>🎉 {e.nombre}</div>)}
              {Object.entries(porZona).map(([z, hs]) => (
                <div key={z} style={{ marginBottom: '.5rem' }}><div className="mut" style={{ fontWeight: 700 }}>{z}</div>
                  {hs.map((h) => <div key={h.id} className="fila entre" style={{ padding: '.2rem 0', cursor: es.gestor ? 'pointer' : 'default' }} onClick={() => es.gestor && setEdit(h)}>
                    <span style={{ fontWeight: h.trabajador_id === me.id ? 800 : 400 }}>{nombreCompleto(tm[h.trabajador_id]) || '—'}{h.trabajador_id === me.id ? ' (tú)' : ''}</span><span className="mut">{h.hora_inicio?.slice(0, 5)}–{h.hora_fin?.slice(0, 5)}</span></div>)}
                </div>))}
            </div>)
        })}
      </div>
      {edit && <TurnoForm turno={edit} trabajadores={trab || []} eventos={eventos || []} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
    </>
  )
}
