import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio } from '../ui'
import { fmtFecha, q } from '../lib'

export default function Anuncios() {
  const { me, es } = useApp()
  const [edit, setEdit] = useState(null)
  const [err, setErr] = useState(null)
  const { data, recargar } = useCarga(() => q(supabase.from('anuncios').select('*').order('fijado', { ascending: false }).order('created_at', { ascending: false })), [])
  async function guardar() {
    try {
      const row = { titulo: edit.titulo, cuerpo: edit.cuerpo, fijado: !!edit.fijado, autor: edit.autor || me.nombre }
      if (!row.titulo) throw new Error('Pon un título')
      if (edit.id) await q(supabase.from('anuncios').update(row).eq('id', edit.id)); else await q(supabase.from('anuncios').insert(row))
      setEdit(null); recargar()
    } catch (e) { setErr(e.message) }
  }
  async function borrar(id) { if (confirm('¿Borrar anuncio?')) { await q(supabase.from('anuncios').delete().eq('id', id)); recargar() } }
  return (
    <>
      <div className="fila entre"><h1>Tablón de anuncios</h1>{es.gestor && <button className="btn peq" onClick={() => setEdit({})}>+ Anuncio</button>}</div>
      {data?.length === 0 && <Vacio>No hay anuncios.</Vacio>}
      {data?.map((a) => (
        <div key={a.id} className={'card anuncio' + (a.fijado ? ' fijado' : '')}>
          <div className="fila entre"><h3>{a.fijado && '📌 '}{a.titulo}</h3>
            {es.gestor && <div className="fila"><button className="btn sec peq" onClick={() => setEdit(a)}>Editar</button><button className="btn sec peq" onClick={() => borrar(a.id)}>Borrar</button></div>}</div>
          <p style={{ whiteSpace: 'pre-wrap' }}>{a.cuerpo}</p>
          <span className="mut">{a.autor} · {fmtFecha(a.created_at, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}</span>
        </div>))}
      {edit && <Modal titulo={edit.id ? 'Editar anuncio' : 'Nuevo anuncio'} onClose={() => setEdit(null)}>
        <label>Título</label><input value={edit.titulo || ''} onChange={(e) => setEdit({ ...edit, titulo: e.target.value })} />
        <label>Texto</label><textarea rows={6} value={edit.cuerpo || ''} onChange={(e) => setEdit({ ...edit, cuerpo: e.target.value })} />
        <label className="fila" style={{ color: 'var(--tinta)' }}><input type="checkbox" style={{ width: 'auto' }} checked={!!edit.fijado} onChange={(e) => setEdit({ ...edit, fijado: e.target.checked })} /> Fijar arriba</label>
        <Error msg={err} />
        <button className="btn" onClick={guardar}>Publicar</button>
      </Modal>}
    </>
  )
}
