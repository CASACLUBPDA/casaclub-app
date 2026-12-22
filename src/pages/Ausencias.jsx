import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { fmtFecha, hoyISO, nombreCompleto, q, traducirError, TIPOS_AUSENCIA } from '../lib'

const MAX_MB = 10
const TIPOS_ARCHIVO = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
const dia = (d) => fmtFecha(d, { day: 'numeric', month: 'short', year: 'numeric' })

async function subir(trabajadorId, file) {
  if (file.size > MAX_MB * 1024 * 1024) throw new globalThis.Error(`El archivo pesa demasiado (máximo ${MAX_MB} MB)`)
  if (!TIPOS_ARCHIVO.includes(file.type)) throw new globalThis.Error('El archivo tiene que ser un PDF o una foto')
  const ext = (file.name.split('.').pop() || 'pdf').toLowerCase().replace(/[^a-z0-9]/g, '')
  const path = `${trabajadorId}/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from('ausencias').upload(path, file, { contentType: file.type })
  if (error) throw new globalThis.Error(traducirError(error.message))
  return path
}

function AusenciaForm({ a, equipo, onClose }) {
  const { me, es } = useApp()
  const [v, setV] = useState({ trabajador_id: a.trabajador_id || (es.admin ? '' : me.id), tipo: a.tipo || 'baja_medica', desde: a.desde || hoyISO(), hasta: a.hasta || '', nota: a.nota || '' })
  const [file, setFile] = useState(null)
  const [err, setErr] = useState(null)
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  const medico = v.tipo !== 'ausencia'
  async function guardar() {
    setErr(null)
    if (!v.trabajador_id) return setErr('Elige a la persona')
    if (!v.desde) return setErr('Pon el día de inicio')
    if (v.hasta && v.hasta < v.desde) return setErr('El último día no puede ser anterior al primero')
    if (!es.admin && medico && !file) return setErr('Adjunta el documento (PDF o foto)')
    if (v.tipo !== 'baja_medica' && !v.hasta) return setErr('Pon el último día (si es un solo día, el mismo)')
    setBusy(true)
    try {
      const row = { trabajador_id: Number(v.trabajador_id), tipo: v.tipo, desde: v.desde, hasta: v.hasta || null, nota: v.nota.trim() || null }
      if (file) row.archivo = await subir(row.trabajador_id, file)
      if (a.id) await q(supabase.from('ausencias').update(row).eq('id', a.id)); else await q(supabase.from('ausencias').insert(row))
      if (a.id && file && a.archivo) await supabase.storage.from('ausencias').remove([a.archivo])
      onClose(true)
    } catch (e) { setErr(e.message); setBusy(false) }
  }
  async function borrar() {
    if (!confirm('¿Borrar este registro y su documento?')) return
    try {
      await q(supabase.from('ausencias').delete().eq('id', a.id))
      if (a.archivo) await supabase.storage.from('ausencias').remove([a.archivo])
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal titulo={a.id ? 'Editar' : 'Subir baja, justificante o ausencia'} onClose={() => onClose(false)}>
      {es.admin && <><label>Persona</label><select value={v.trabajador_id} onChange={set('trabajador_id')} disabled={!!a.id}><option value="">—</option>{equipo.filter((t) => t.rol !== 'externo').map((t) => <option key={t.id} value={t.id}>{nombreCompleto(t)}</option>)}</select></>}
      <label>Qué es</label>
      <select value={v.tipo} onChange={set('tipo')}>{Object.entries(TIPOS_AUSENCIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {v.tipo === 'ausencia' && !es.editaFichajes && <div className="mut" style={{ fontSize: '.85rem' }}>Es una petición: Marina o Marta la aprobarán o rechazarán y lo verás aquí.</div>}
      <div className="grid g2">
        <div><label>Desde</label><input type="date" value={v.desde} onChange={set('desde')} /></div>
        <div><label>{v.tipo === 'baja_medica' ? 'Hasta (vacío si aún no hay alta)' : 'Hasta'}</label><input type="date" value={v.hasta} min={v.desde} onChange={set('hasta')} /></div>
      </div>
      <label>Documento: PDF o foto{medico ? '' : ' (opcional)'}</label>
      <input type="file" accept="application/pdf,image/*" onChange={(e) => { setErr(null); setFile(e.target.files[0] || null) }} />
      <label>{v.tipo === 'ausencia' ? 'Motivo' : 'Nota (opcional)'}</label><textarea rows={2} value={v.nota} onChange={set('nota')} />
      <p className="mut">Solo lo ven {es.admin ? 'la persona' : 'tú'}, dirección y la gestoría. No hace falta que pongas el diagnóstico.</p>
      <Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar} disabled={busy}>{busy ? 'Guardando…' : 'Guardar'}</button>{a.id && <button className="btn rojo" onClick={borrar} disabled={busy}>Borrar</button>}</div>
    </Modal>
  )
}

export default function Ausencias() {
  const { me, es } = useApp()
  const todos = es.admin || es.gestoria
  const [filtro, setFiltro] = useState({ texto: '', tipo: '' })
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState(null)
  const { data: equipo } = useCarga(() => (es.admin ? q(supabase.from('trabajadores').select('id,nombre,apellidos,rol').order('nombre')) : es.gestoria ? q(supabase.rpc('equipo')) : Promise.resolve([me])), [])
  const { data, error, recargar } = useCarga(() => q(supabase.from('ausencias').select('*').order('desde', { ascending: false }).order('id', { ascending: false })), [])
  const tm = Object.fromEntries((equipo || []).map((t) => [t.id, t]))
  const lista = (data || []).filter((a) => (!filtro.tipo || a.tipo === filtro.tipo) && nombreCompleto(tm[a.trabajador_id]).toLowerCase().includes(filtro.texto.toLowerCase()))
  const pendientes = (data || []).filter((a) => a.tipo === 'ausencia' && a.estado === 'pendiente')
  async function resolver(a, aprobar) {
    setErr(null)
    const r = prompt(aprobar ? 'Respuesta (opcional)' : 'Motivo del rechazo (opcional)')
    if (r === null) return
    try { await q(supabase.rpc('ausencia_resolver', { p_id: a.id, p_aprobar: aprobar, p_respuesta: r })); recargar() } catch (e) { setErr(e.message) }
  }
  async function retirar(a) { if (!confirm('¿Retirar esta solicitud?')) return; try { await q(supabase.from('ausencias').delete().eq('id', a.id)); recargar() } catch (e) { setErr(e.message) } }
  async function abrir(a) {
    setErr(null)
    const w = window.open('', '_blank') // se abre antes de la espera para que el móvil no lo bloquee
    const { data: s, error: e } = await supabase.storage.from('ausencias').createSignedUrl(a.archivo, 120)
    if (e) { w?.close(); return setErr('No se ha podido abrir el documento: ' + e.message) }
    if (w) w.location = s.signedUrl; else window.location = s.signedUrl
  }
  return (
    <>
      <div className="fila entre"><h1>Bajas y ausencias</h1>{me.rol !== 'externo' && <button className="btn" onClick={() => setEdit({})}>+ Subir</button>}</div>
      {!todos && <p className="mut">Sube aquí tus bajas médicas y justificantes del médico, o pide una ausencia. Las ausencias las aprueba dirección.</p>}
      {es.editaFichajes && pendientes.length > 0 && <div className="card" style={{ borderLeft: '5px solid #F5A524' }}>
        <h3 style={{ marginTop: 0 }}>Solicitudes de ausencia por aprobar ({pendientes.length})</h3>
        {pendientes.map((a) => <div key={a.id} className="fila entre" style={{ padding: '.5rem 0', borderTop: '1px solid var(--linea)', flexWrap: 'wrap', gap: '.5rem' }}>
          <div><strong>{nombreCompleto(tm[a.trabajador_id])}</strong> · {a.hasta === a.desde ? dia(a.desde) : <>{dia(a.desde)} – {dia(a.hasta)}</>}<div className="mut">{a.nota}</div></div>
          <div className="fila"><button className="btn peq verde" onClick={() => resolver(a, true)}>Aprobar</button><button className="btn sec peq" onClick={() => resolver(a, false)}>Rechazar</button></div></div>)}
      </div>}
      {todos && <div className="fila" style={{ marginBottom: '1rem' }}>
        <input placeholder="Buscar persona…" value={filtro.texto} onChange={(e) => setFiltro({ ...filtro, texto: e.target.value })} style={{ maxWidth: 260 }} />
        <select value={filtro.tipo} onChange={(e) => setFiltro({ ...filtro, tipo: e.target.value })} style={{ width: 'auto' }}><option value="">Todo</option>{Object.entries(TIPOS_AUSENCIA).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>}
      <Error msg={err || error} />
      <div className="card scroll">
        {data && lista.length === 0 ? <Vacio>No hay nada registrado.</Vacio> :
          <table className="tabla"><thead><tr>{todos && <th>Persona</th>}<th>Tipo</th><th>Días</th><th>Nota</th><th>Estado</th><th>Documento</th>{es.admin && <th></th>}</tr></thead>
            <tbody>{lista.map((a) => <tr key={a.id}>
              {todos && <td><strong>{nombreCompleto(tm[a.trabajador_id]) || '—'}</strong></td>}
              <td>{TIPOS_AUSENCIA[a.tipo]}<div className="mut">Subido el {dia(a.created_at)}</div></td>
              <td>{a.hasta === a.desde ? dia(a.desde) : <>{dia(a.desde)} – {a.hasta ? dia(a.hasta) : <span className="chip pendiente">sin alta</span>}</>}</td>
              <td>{a.nota}</td>
              <td>{a.tipo === 'ausencia' ? <><span className={'chip ' + (a.estado === 'aprobada' ? 'entregado' : a.estado === 'rechazada' ? 'cancelado' : 'pendiente')}>{a.estado === 'aprobada' ? 'Aprobada' : a.estado === 'rechazada' ? 'Rechazada' : 'Pendiente'}</span>{a.respuesta && <div className="mut">“{a.respuesta}”</div>}
                {a.estado === 'pendiente' && a.trabajador_id === me.id && <div><button className="btn sec peq" onClick={() => retirar(a)}>Retirar</button></div>}</> : <span className="mut">—</span>}</td>
              <td>{a.archivo ? <button className="btn sec peq" onClick={() => abrir(a)}>Ver</button> : <span className="mut">—</span>}</td>
              {es.admin && <td><button className="btn sec peq" onClick={() => setEdit(a)}>Editar</button></td>}
            </tr>)}</tbody></table>}
      </div>
      {edit && <AusenciaForm a={edit} equipo={equipo || []} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
    </>
  )
}
