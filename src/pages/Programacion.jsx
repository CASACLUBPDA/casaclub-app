import { AvisarEquipo } from './Avisos'
import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { cap, fmtFecha, q, hoyISO } from '../lib'

const TIPOS = { noche: 'Noche', tardeo: 'Tardeo', especial: 'Especial' }

export default function Programacion() {
  const { es } = useApp()
  const [pasadas, setPasadas] = useState(false)
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState(null)
  const hoy = hoyISO()
  const { data, recargar } = useCarga(() => {
    let x = supabase.from('eventos').select('*')
    x = pasadas ? x.lt('fecha', hoy).order('fecha', { ascending: false }).limit(60) : x.gte('fecha', hoy).order('fecha')
    return q(x)
  }, [pasadas])
  const { data: tarifas } = useCarga(() => es.vip ? q(supabase.from('tarifas').select('id,nombre')) : Promise.resolve([]), [])
  async function subirCartel(file) {
    const path = `carteles/${Date.now()}-${file.name.replace(/[^\w.]+/g, '_')}`
    const { error } = await supabase.storage.from('publico').upload(path, file)
    if (error) throw error
    return supabase.storage.from('publico').getPublicUrl(path).data.publicUrl
  }
  async function guardar() {
    try {
      const { id, created_at, ...row } = edit
      if (!row.fecha || !row.nombre) throw new Error('Pon fecha y nombre')
      for (const k of ['hora_apertura', 'hora_cierre', 'tarifa_id']) if (!row[k]) row[k] = null
      if (id) await q(supabase.from('eventos').update(row).eq('id', id)); else await q(supabase.from('eventos').insert(row))
      setEdit(null); recargar()
    } catch (e) { setErr(e.message) }
  }
  async function borrar() { if (confirm('¿Borrar esta fiesta?')) { await q(supabase.from('eventos').delete().eq('id', edit.id)); setEdit(null); recargar() } }
  return (
    <>
      <div className="fila entre"><h1>Programación</h1><div className="fila"><AvisarEquipo tipo="programacion" />{es.admin && <button className="btn peq" onClick={() => setEdit({ tipo: 'noche', fecha: hoy })}>+ Fiesta</button>}</div></div>
      <div className="tabs"><button className={!pasadas ? 'on' : ''} onClick={() => setPasadas(false)}>Próximas</button><button className={pasadas ? 'on' : ''} onClick={() => setPasadas(true)}>Pasadas</button></div>
      {data?.length === 0 && <Vacio>No hay fiestas {pasadas ? 'pasadas' : 'programadas'}.</Vacio>}
      <div className="grid g3">
        {data?.map((e) => (
          <div key={e.id} className="card" style={{ cursor: es.admin ? 'pointer' : 'default' }} onClick={() => es.admin && setEdit(e)}>
            {e.cartel_url && <img src={e.cartel_url} alt="" style={{ width: '100%', borderRadius: 10, marginBottom: '.5rem' }} />}
            <div className="mut">{cap(fmtFecha(e.fecha, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
            <h3>{e.nombre}</h3>
            <div className="fila"><span className="chip">{TIPOS[e.tipo]}</span>{e.hora_apertura && <span className="mut">{e.hora_apertura.slice(0, 5)}–{e.hora_cierre?.slice(0, 5)}</span>}</div>
            {e.artistas && <p>🎧 {e.artistas}</p>}
            {e.descripcion && <p className="mut">{e.descripcion}</p>}
          </div>))}
      </div>
      {edit && <Modal titulo={edit.id ? 'Editar fiesta' : 'Nueva fiesta'} onClose={() => setEdit(null)}>
        <div className="grid g2">
          <div><label>Fecha</label><input type="date" value={edit.fecha || ''} onChange={(x) => setEdit({ ...edit, fecha: x.target.value })} /></div>
          <div><label>Nombre</label><input value={edit.nombre || ''} onChange={(x) => setEdit({ ...edit, nombre: x.target.value })} placeholder="Casoplón, Shark, T'estimo…" /></div>
          <div><label>Tipo</label><select value={edit.tipo} onChange={(x) => setEdit({ ...edit, tipo: x.target.value })}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Mapa / precios VIP</label><select value={edit.tarifa_id || ''} onChange={(x) => setEdit({ ...edit, tarifa_id: x.target.value })}><option value="">—</option>{tarifas?.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}</select></div>
          <div><label>Apertura</label><input type="time" value={edit.hora_apertura?.slice(0, 5) || ''} onChange={(x) => setEdit({ ...edit, hora_apertura: x.target.value })} /></div>
          <div><label>Cierre</label><input type="time" value={edit.hora_cierre?.slice(0, 5) || ''} onChange={(x) => setEdit({ ...edit, hora_cierre: x.target.value })} /></div>
        </div>
        <label>Artistas / DJs</label><input value={edit.artistas || ''} onChange={(x) => setEdit({ ...edit, artistas: x.target.value })} />
        <label>Descripción</label><textarea rows={3} value={edit.descripcion || ''} onChange={(x) => setEdit({ ...edit, descripcion: x.target.value })} />
        <label>Cartel</label><input type="file" accept="image/*" onChange={async (x) => { try { const url = await subirCartel(x.target.files[0]); setEdit((o) => ({ ...o, cartel_url: url })) } catch (e) { setErr(e.message) } }} />
        {edit.cartel_url && <img src={edit.cartel_url} alt="" style={{ width: 120, marginTop: '.5rem', borderRadius: 8 }} />}
        <Error msg={err} />
        <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Guardar</button>{edit.id && <button className="btn rojo" onClick={borrar}>Borrar</button>}</div>
      </Modal>}
    </>
  )
}
