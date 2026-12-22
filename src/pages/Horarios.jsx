import { useState } from 'react'
import { AvisarEquipo } from './Avisos'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { cap, fmtFecha, isoDate, lunesDe, q, ZONAS, nombreCompleto, hoyISO, POSICIONES, CATEGORIAS, posicionDe, etiquetaPosicion, horaTurno } from '../lib'

const ZC = { 'Barra 1': '#EC6B24', 'Barra 2': '#F5A524', VIP: '#B8892B', 'Barra VIP terraza': '#C2185B', 'Barra terraza': '#2E9D6A', "Barra Tiffany's": '#38B6FF', Seguridad: '#141110', Taquilla: '#7B5CD6', Guardarropa: '#9C6ADE', Limpieza: '#6b675e', Office: '#4E7D8C', Dirección: '#D9521A', 'Relaciones públicas': '#E05297', Frankfurt: '#A0522D', DJ: '#5B3FD6' }
const ordenZona = (z) => { const i = ZONAS.indexOf(z); return i < 0 ? 99 : i }
const ordenPos = (h) => { const l = CATEGORIAS[h.zona] || []; const i = l.indexOf(h.posicion); return i < 0 ? 99 : i }
const colorZona = (z) => ZC[z] || '#8a7f6a'
const iniciales = (t) => (((t?.nombre || '?')[0] || '') + ((t?.apellidos || '')[0] || '')).toUpperCase()
const sumarDias = (iso, n) => isoDate(new Date(new Date(iso + 'T12:00:00').getTime() + n * 864e5))

function TurnoForm({ turno, trabajadores, eventos, onClose }) {
  const [v, setV] = useState({ fecha: turno.fecha || hoyISO(), hora_inicio: turno.hora_inicio?.slice(0, 5) || '23:30', hora_fin: turno.id ? (turno.hora_fin?.slice(0, 5) || '') : '', zona: turno.zona || '', posicion: turno.posicion || '', evento_id: turno.evento_id || '', nota: turno.nota || '' })
  const [sel, setSel] = useState(turno.trabajador_id ? [turno.trabajador_id] : [])
  const [filtro, setFiltro] = useState('')
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  const { data: aus } = useCarga(() => q(supabase.from('ausencias').select('trabajador_id, tipo, estado, desde, hasta').lte('desde', v.fecha)), [v.fecha])
  const ausente = (id) => (aus || []).find((a) => a.trabajador_id === id && (!a.hasta || a.hasta >= v.fecha) && (a.tipo !== 'ausencia' || a.estado === 'aprobada'))
  const lista = trabajadores.filter((t) => (nombreCompleto(t) + ' ' + (t.zona || '')).toLowerCase().includes(filtro.toLowerCase()))
  async function guardar() {
    try {
      if (!sel.length) throw new Error('Elige al menos una persona')
      const tm = Object.fromEntries(trabajadores.map((t) => [t.id, t]))
      const base = { fecha: v.fecha, hora_inicio: v.hora_inicio || null, hora_fin: v.hora_fin || null, evento_id: v.evento_id || null, nota: v.nota || null }
      if (turno.id) await q(supabase.from('horarios').update({ ...base, trabajador_id: sel[0], zona: v.zona || tm[sel[0]]?.zona, posicion: v.posicion || posicionDe(tm[sel[0]]) || null }).eq('id', turno.id))
      else await q(supabase.from('horarios').insert(sel.map((id) => ({ ...base, trabajador_id: id, zona: v.zona || tm[id]?.zona, posicion: v.posicion || posicionDe(tm[id]) || null }))))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  async function borrar() { await q(supabase.from('horarios').delete().eq('id', turno.id)); onClose(true) }
  return (
    <Modal titulo={turno.id ? 'Editar turno' : 'Nuevos turnos'} onClose={() => onClose(false)}>
      <div className="grid g3">
        <div><label>Día</label><input type="date" value={v.fecha} onChange={set('fecha')} /></div>
        <div><label>Entrada</label><input type="time" value={v.hora_inicio} onChange={set('hora_inicio')} /></div>
        <div><label>Salida</label>
          <div className="tabs" style={{ margin: 0 }}><button type="button" className={!v.hora_fin ? 'on' : ''} onClick={() => setV({ ...v, hora_fin: '' })}>Fin de sesión</button><button type="button" className={v.hora_fin ? 'on' : ''} onClick={() => setV({ ...v, hora_fin: v.hora_fin || '06:00' })}>Hora concreta</button></div>
          {v.hora_fin ? <input type="time" value={v.hora_fin} onChange={set('hora_fin')} style={{ marginTop: '.4rem' }} /> : <div className="mut" style={{ fontSize: '.8rem', marginTop: '.4rem' }}>La hora real de salida la dará el fichaje.</div>}</div>
      </div>
      <div className="grid g2">
        <div><label>Categoría (vacío = la habitual de cada uno)</label><select value={v.zona} onChange={(e) => setV({ ...v, zona: e.target.value, posicion: CATEGORIAS[e.target.value]?.includes(v.posicion) ? v.posicion : '' })}><option value="">— habitual —</option>{ZONAS.map((z) => <option key={z}>{z}</option>)}</select></div>
        <div><label>Posición (vacío = la habitual de cada uno)</label><select value={v.posicion} onChange={set('posicion')}><option value="">— habitual —</option>{(v.zona && CATEGORIAS[v.zona] ? [{ g: v.zona, p: CATEGORIAS[v.zona] }] : POSICIONES).map((g) => <optgroup key={g.g} label={g.g}>{g.p.map((p) => <option key={p}>{p}</option>)}</optgroup>)}</select></div>
        <div><label>Fiesta</label><select value={v.evento_id} onChange={set('evento_id')}><option value="">—</option>{eventos.map((e) => <option key={e.id} value={e.id}>{fmtFecha(e.fecha)} · {e.nombre}</option>)}</select></div>
      </div>
      <label>Personas ({sel.length} elegidas)</label>
      <input placeholder="Buscar por nombre o zona…" value={filtro} onChange={(e) => setFiltro(e.target.value)} />
      <div style={{ maxHeight: 220, overflow: 'auto', border: '1.5px solid var(--linea)', borderRadius: 10, marginTop: '.4rem', background: '#fff' }}>
        {lista.map((t) => <label key={t.id} className="fila" style={{ margin: 0, padding: '.35rem .6rem', color: 'var(--tinta)', fontWeight: 500 }}>
          <input type={turno.id ? 'radio' : 'checkbox'} style={{ width: 'auto' }} checked={sel.includes(t.id)} onChange={(e) => setSel(turno.id ? [t.id] : e.target.checked ? [...sel, t.id] : sel.filter((x) => x !== t.id))} />
          {nombreCompleto(t)} <span className="mut">· {etiquetaPosicion(posicionDe(t), t) || t.puesto || t.zona}{t.empresa ? ' · ' + t.empresa : ''}</span>{ausente(t.id) && <span className="chip cancelado" style={{ marginLeft: 'auto' }}>{ausente(t.id).tipo === 'ausencia' ? 'Ausencia aprobada' : 'De baja'}</span>}</label>)}
      </div>
      <label>Nota</label><input value={v.nota} onChange={set('nota')} />
      {!turno.id && <p className="mut" style={{ fontSize: '.85rem' }}>Los turnos nuevos se guardan en borrador hasta que pulses «Publicar semana».</p>}
      {turno.id && turno.publicado && <p className="mut" style={{ fontSize: '.85rem' }}>Este turno ya está publicado: si cambias el día o la hora, se le pedirá otra vez que lo confirme.</p>}
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar</button>{turno.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
    </Modal>
  )
}

// Estado de confirmación del turno (✓ puede, ✗ no puede, … sin responder)
export function Confirma({ h }) {
  if (!h.publicado) return null
  if (h.confirmacion === 'si') return <span className="hz-conf si" title={'Confirmado' + (h.confirmacion_nota ? ': ' + h.confirmacion_nota : '')}>✓</span>
  if (h.confirmacion === 'no') return <span className="hz-conf no" title={'No puede' + (h.confirmacion_nota ? ': ' + h.confirmacion_nota : '')}>✗</span>
  return <span className="hz-conf" title="Sin responder">…</span>
}

function ConfirmarTurno({ h, onClose }) {
  const [nota, setNota] = useState(h.confirmacion_nota || ''); const [err, setErr] = useState(null)
  async function responder(puede) { try { await q(supabase.rpc('confirmar_turno', { p_id: h.id, p_puede: puede, p_nota: nota })); onClose(true) } catch (e) { setErr(e.message) } }
  return (
    <Modal titulo="¿Puedes hacer este turno?" onClose={() => onClose(false)}>
      <p style={{ marginTop: 0 }}><strong>{cap(fmtFecha(h.fecha, { weekday: 'long', day: 'numeric', month: 'long' }))}</strong> · {horaTurno(h)} · {h.posicion || h.zona}</p>
      <label>Comentario (opcional)</label><input value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Ej.: llegaré 15 min tarde" />
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn verde" onClick={() => responder(true)}>✓ Puedo</button><button className="btn rojo" onClick={() => responder(false)}>✗ No puedo</button></div>
    </Modal>
  )
}

function ProponerCambio({ h, equipo, onClose }) {
  const { me } = useApp()
  const [comp, setComp] = useState(''); const [suyo, setSuyo] = useState(''); const [nota, setNota] = useState(''); const [err, setErr] = useState(null)
  const { data: turnosComp } = useCarga(() => comp ? q(supabase.from('horarios').select('*').eq('trabajador_id', comp).eq('publicado', true).gte('fecha', hoyISO()).order('fecha')) : Promise.resolve([]), [comp])
  async function enviar() {
    try {
      if (!comp) throw new Error('Elige con quién quieres cambiar')
      await q(supabase.rpc('cambio_proponer', { p_horario: h.id, p_companero: Number(comp), p_horario_companero: suyo ? Number(suyo) : null, p_nota: nota }))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal titulo="Proponer un cambio de turno" onClose={() => onClose(false)}>
      <p style={{ marginTop: 0 }}>Tu turno: <strong>{cap(fmtFecha(h.fecha, { weekday: 'long', day: 'numeric', month: 'long' }))}</strong> · {horaTurno(h)}</p>
      <label>Compañero/a</label>
      <select value={comp} onChange={(e) => { setComp(e.target.value); setSuyo('') }}><option value="">—</option>{equipo.filter((t) => t.id !== me.id && t.rol !== 'externo').map((t) => <option key={t.id} value={t.id}>{nombreCompleto(t)}</option>)}</select>
      {comp && <><label>¿Te quedas con un turno suyo a cambio?</label>
        <select value={suyo} onChange={(e) => setSuyo(e.target.value)}><option value="">No, solo me cubre</option>{(turnosComp || []).map((x) => <option key={x.id} value={x.id}>{cap(fmtFecha(x.fecha))} · {horaTurno(x)} · {x.posicion || x.zona}</option>)}</select></>}
      <label>Mensaje (opcional)</label><input value={nota} onChange={(e) => setNota(e.target.value)} />
      <p className="mut" style={{ fontSize: '.85rem' }}>Primero lo acepta tu compañero/a y después dirección. El horario solo cambia cuando dirección lo aprueba.</p>
      <Error msg={err} />
      <button className="btn" onClick={enviar}>Enviar propuesta</button>
    </Modal>
  )
}

const ESTADO_CAMBIO = { companero: 'Espera al compañero/a', direccion: 'Espera a dirección', aprobado: 'Aprobado', rechazado: 'Rechazado', cancelado: 'Cancelado' }
function Cambios({ tm, onCambio }) {
  const { me, es } = useApp()
  const [err, setErr] = useState(null)
  const { data, recargar } = useCarga(() => q(supabase.from('cambios_turno').select('*, h:horario_id(fecha, hora_inicio, hora_fin, zona, posicion), hc:horario_companero_id(fecha, hora_inicio, hora_fin, zona, posicion)').in('estado', ['companero', 'direccion']).order('created_at')), [])
  const lista = (data || []).filter((c) => c.solicitante_id === me.id || c.companero_id === me.id || es.gestor)
  if (!lista.length) return null
  async function responder(c, acepta) {
    setErr(null)
    const nota = !acepta && c.solicitante_id !== me.id ? prompt('Motivo (opcional)') : null
    try { await q(supabase.rpc('cambio_responder', { p_id: c.id, p_acepta: acepta, p_nota: nota })); recargar(); onCambio() } catch (e) { setErr(e.message) }
  }
  const t = (h) => h ? `${cap(fmtFecha(h.fecha))} ${horaTurno(h)}` : ''
  return (
    <div className="card hz-cambios">
      <h3>🔁 Cambios de turno pendientes</h3>
      {lista.map((c) => <div key={c.id} className="fila entre" style={{ padding: '.5rem 0', borderTop: '1px solid var(--linea)', flexWrap: 'wrap', gap: '.5rem' }}>
        <div><strong>{nombreCompleto(tm[c.solicitante_id])}</strong> {c.hc ? 'cambia' : 'pide que le cubra'} su turno del <strong>{t(c.h)}</strong> {c.hc ? <>por el del <strong>{t(c.hc)}</strong> de</> : 'a'} <strong>{nombreCompleto(tm[c.companero_id])}</strong>
          {c.nota && <div className="mut">“{c.nota}”</div>}<div><span className="chip pendiente">{ESTADO_CAMBIO[c.estado]}</span></div></div>
        <div className="fila">
          {c.estado === 'companero' && c.companero_id === me.id && <><button className="btn peq verde" onClick={() => responder(c, true)}>Aceptar</button><button className="btn sec peq" onClick={() => responder(c, false)}>No puedo</button></>}
          {c.estado === 'direccion' && es.editaFichajes && <><button className="btn peq verde" onClick={() => responder(c, true)}>Aprobar</button><button className="btn sec peq" onClick={() => responder(c, false)}>Rechazar</button></>}
          {c.solicitante_id === me.id && <button className="btn sec peq" onClick={() => responder(c, false)}>Cancelar</button>}
        </div></div>)}
      <Error msg={err} />
    </div>
  )
}

function TablaSemana({ dias, data, tm, me, hoy, onEdit }) {
  const gente = [...new Set(data.map((h) => h.trabajador_id))].map((id) => ({ id, t: tm[id], z: data.find((h) => h.trabajador_id === id)?.zona }))
    .sort((a, b) => ordenZona(a.z) - ordenZona(b.z) || (nombreCompleto(a.t) || '').localeCompare(nombreCompleto(b.t) || ''))
  if (!gente.length) return null
  return (
    <div className="card scroll" style={{ padding: 0 }}>
      <table className="tabla hz-tabla">
        <thead><tr><th>Persona</th>{dias.map((d) => <th key={d} className={d === hoy ? 'hoy' : ''}>{cap(fmtFecha(d, { weekday: 'short' }).replace('.', ''))} {new Date(d + 'T12:00:00').getDate()}</th>)}</tr></thead>
        <tbody>{gente.map(({ id, t, z }) => (
          <tr key={id} className={id === me.id ? 'yo' : ''}>
            <td style={{ borderLeft: `4px solid ${colorZona(z)}` }}><strong>{nombreCompleto(t) || '—'}</strong><div className="mut">{z}</div></td>
            {dias.map((d) => { const hs = data.filter((h) => h.fecha === d && h.trabajador_id === id)
              return <td key={d} className={d === hoy ? 'hoy' : ''}>{hs.map((h) => <div key={h.id} className={'hz-celda' + (h.publicado ? '' : ' borrador')} style={{ '--zc': colorZona(h.zona), cursor: onEdit ? 'pointer' : 'default' }} onClick={() => onEdit && onEdit(h)}><b>{horaTurno(h, true)} <Confirma h={h} /></b><span>{h.posicion || h.zona}</span></div>)}</td> })}
          </tr>))}</tbody>
      </table>
    </div>)
}

export default function Horarios() {
  const { me, es } = useApp()
  const [lunes, setLunes] = useState(lunesDe(new Date()))
  const [edit, setEdit] = useState(null)
  const [msg, setMsg] = useState(null)
  const [vista, setVista] = useState('tarjetas')
  const [confirmar, setConfirmar] = useState(null); const [cambio, setCambio] = useState(null)
  const domingo = sumarDias(lunes, 6)
  const { data: trab } = useCarga(() => es.gestor ? q(supabase.from('trabajadores').select('*').eq('activo', true).order('nombre')) : q(supabase.rpc('equipo')), [])
  const { data: eventos } = useCarga(() => q(supabase.from('eventos').select('*').gte('fecha', sumarDias(lunes, -7)).order('fecha')), [lunes])
  const { data, recargar } = useCarga(() => {
    let x = supabase.from('horarios').select('*').gte('fecha', lunes).lte('fecha', domingo).order('hora_inicio')
    return q(x)
  }, [lunes])
  const tm = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  const dias = [...Array(7)].map((_, i) => sumarDias(lunes, i))

  const borradores = (data || []).filter((h) => !h.publicado).length
  async function publicar() {
    if (!confirm(`¿Publicar ${borradores} turnos de esta semana? A partir de ahora los verá el equipo.`)) return
    const n = await q(supabase.rpc('publicar_horarios', { p_desde: lunes, p_hasta: domingo }))
    setMsg(`${n} turnos publicados. Si quieres, avisa al equipo por email con «Avisar al equipo».`); recargar()
  }
  async function copiarSemana() {
    const prev = await q(supabase.from('horarios').select('*').gte('fecha', sumarDias(lunes, -7)).lte('fecha', sumarDias(lunes, -1)))
    if (!prev.length) return setMsg('La semana anterior no tiene turnos.')
    if (!confirm(`Copiar ${prev.length} turnos de la semana anterior a esta?`)) return
    await q(supabase.from('horarios').insert(prev.map(({ id, evento_id, publicado, publicado_en, confirmacion, confirmacion_nota, confirmacion_en, ...t }) => ({ ...t, fecha: sumarDias(t.fecha, 7) }))))
    setMsg(`${prev.length} turnos copiados en borrador. Cuando estén listos, pulsa «Publicar semana».`); recargar()
  }

  const hoy = hoyISO()
  const hm = (t) => t?.slice(0, 5) || ''
  const proximo = (data || []).filter((h) => h.trabajador_id === me.id && h.fecha >= hoy).sort((a, b) => (a.fecha + a.hora_inicio).localeCompare(b.fecha + b.hora_inicio))[0]
  const diasCon = dias.filter((d) => (data || []).some((h) => h.fecha === d) || (eventos || []).some((e) => e.fecha === d))
  const irA = (d) => document.getElementById('dia-' + d)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <>
      <div className="fila entre"><h1>Horarios</h1>
        {es.gestor && <div className="fila">{borradores > 0 && <button className="btn peq verde" onClick={publicar}>Publicar semana ({borradores} en borrador)</button>}<AvisarEquipo tipo="horarios" /><button className="btn sec peq" onClick={copiarSemana}>Copiar semana anterior</button><button className="btn peq" onClick={() => setEdit({ fecha: lunes })}>+ Turnos</button></div>}</div>

      {proximo && (
        <div className="hz-hero">
          <div className="hz-hero-l">Tu próximo turno</div>
          <div className="hz-hero-d">{cap(fmtFecha(proximo.fecha, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
          <div className="hz-hero-h">{hm(proximo.hora_inicio)} – {proximo.hora_fin ? hm(proximo.hora_fin) : 'fin de sesión'}</div>
          <div className="hz-hero-z">📍 {proximo.zona || 'Sin zona'}</div>
          <div className="fila" style={{ marginTop: '.7rem', position: 'relative', flexWrap: 'wrap' }}>
            {proximo.confirmacion === 'si' ? <span className="chip entregado">✓ Confirmado</span> : proximo.confirmacion === 'no' ? <span className="chip cancelado">✗ Has dicho que no puedes</span> : null}
            <button className="btn peq" onClick={() => setConfirmar(proximo)}>{proximo.confirmacion ? 'Cambiar respuesta' : '¿Puedes? Confirma'}</button>
            <button className="btn sec peq" style={{ background: 'transparent', color: '#fff', borderColor: '#fff6' }} onClick={() => setCambio(proximo)}>🔁 Proponer cambio</button>
          </div>
        </div>)}
      <Cambios tm={tm} onCambio={recargar} />
      {es.gestor && borradores > 0 && <div className="aviso-borrador">📝 Hay {borradores} turnos en <strong>borrador</strong> esta semana: el equipo aún no los ve.</div>}

      <div className="hz-semana">
        <button className="hz-flecha" onClick={() => setLunes(sumarDias(lunes, -7))} aria-label="Semana anterior">‹</button>
        <div className="hz-dias">
          {dias.map((d) => {
            const n = (data || []).filter((h) => h.fecha === d).length
            const fiesta = (eventos || []).some((e) => e.fecha === d)
            const mio = (data || []).some((h) => h.fecha === d && h.trabajador_id === me.id)
            return (
              <button key={d} className={'hz-dia' + (d === hoy ? ' hoy' : '') + (n ? ' con' : '') + (mio ? ' mio' : '')} onClick={() => irA(d)}>
                <span className="hz-dia-s">{fmtFecha(d, { weekday: 'short' }).replace('.', '').slice(0, 3)}</span>
                <span className="hz-dia-n">{new Date(d + 'T12:00:00').getDate()}</span>
                <span className="hz-dia-p">{fiesta ? '🎉' : n ? '•' : ''}</span>
              </button>)
          })}
        </div>
        <button className="hz-flecha" onClick={() => setLunes(sumarDias(lunes, 7))} aria-label="Semana siguiente">›</button>
      </div>
      <div className="fila" style={{ justifyContent: 'center', marginBottom: '1rem' }}>
        <span className="mut">{fmtFecha(lunes, { day: 'numeric', month: 'short' })} – {fmtFecha(domingo, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
        {!dias.includes(hoy) && <button className="btn sec peq" onClick={() => setLunes(lunesDe(new Date()))}>Volver a hoy</button>}
      </div>

      <div className="tabs" style={{ justifyContent: 'center' }}><button className={vista === 'tarjetas' ? 'on' : ''} onClick={() => setVista('tarjetas')}>Por días</button><button className={vista === 'tabla' ? 'on' : ''} onClick={() => setVista('tabla')}>Tabla semanal</button></div>
      {msg && <div className="okmsg">{msg}</div>}
      {data && diasCon.length === 0 && <Vacio>{es.gestor ? 'No hay turnos esta semana. Pulsa “+ Turnos” para añadirlos.' : 'Todavía no hay turnos esta semana.'}</Vacio>}
      {vista === 'tabla' && <TablaSemana dias={dias} data={data || []} tm={tm} me={me} hoy={hoy} onEdit={es.gestor ? setEdit : null} />}
      {vista === 'tarjetas' && <div className="grid g2">
        {diasCon.map((d) => {
          const ts = (data || []).filter((h) => h.fecha === d)
          const ev = (eventos || []).filter((e) => e.fecha === d)
          const porZona = {}; ts.forEach((h) => { (porZona[h.zona || 'Sin zona'] ||= []).push(h) })
          const fecha = new Date(d + 'T12:00:00')
          return (
            <div key={d} id={'dia-' + d} className={'hz-card' + (d === hoy ? ' hoy' : '')}>
              <div className="hz-cab">
                <div className="hz-num"><span>{fecha.getDate()}</span><small>{fmtFecha(d, { month: 'short' }).replace('.', '')}</small></div>
                <div style={{ flex: 1 }}>
                  <div className="hz-sem">{cap(fmtFecha(d, { weekday: 'long' }))}{d === hoy && <span className="hz-hoy">HOY</span>}</div>
                  <div className="mut">{ts.length} {ts.length === 1 ? 'persona' : 'personas'} trabajando</div>
                </div>
                {es.gestor && <button className="btn sec peq" onClick={() => setEdit({ fecha: d })}>+</button>}
              </div>
              {ev.map((e) => <div key={e.id} className="hz-fiesta">🎉 {e.nombre}</div>)}
              {Object.entries(porZona).sort((a, b) => ordenZona(a[0]) - ordenZona(b[0])).map(([z, hs]) => (
                <div key={z} className="hz-zona" style={{ '--zc': colorZona(z) }}>
                  <div className="hz-zona-t">{z}</div>
                  {[...hs].sort((a, b) => ordenPos(a) - ordenPos(b)).map((h) => {
                    const t = tm[h.trabajador_id]; const yo = h.trabajador_id === me.id
                    return (
                      <div key={h.id} className={'hz-per' + (yo ? ' yo' : '') + (h.publicado ? '' : ' borrador')} style={{ cursor: es.gestor || yo ? 'pointer' : 'default' }} onClick={() => es.gestor ? setEdit(h) : yo && setConfirmar(h)}>
                        <span className="hz-av">{iniciales(t)}</span>
                        <span className="hz-nom">{nombreCompleto(t) || '—'}{yo && <em> · tú</em>}{(h.posicion || posicionDe(t)) && <small className="hz-pos">{etiquetaPosicion(h.posicion || posicionDe(t), t)}</small>}</span>
                        <span className="hz-hora">{horaTurno(h)}</span>{(es.gestor || yo) && <Confirma h={h} />}{!h.publicado && <small className="chip">borrador</small>}
                      </div>)
                  })}
                </div>))}
            </div>)
        })}
      </div>}
      {confirmar && <ConfirmarTurno h={confirmar} onClose={(ok) => { setConfirmar(null); ok && recargar() }} />}
      {cambio && <ProponerCambio h={cambio} equipo={trab || []} onClose={(ok) => { setCambio(null); ok && setMsg('Propuesta enviada. Te avisamos aquí cuando respondan.') }} />}
      {edit && <TurnoForm turno={edit} trabajadores={trab || []} eventos={eventos || []} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
    </>
  )
}
