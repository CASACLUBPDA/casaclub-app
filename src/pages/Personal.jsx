import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error } from '../ui'
import { fmtEur, q, ZONAS, ROLES, TIPO_PAGO, nombreCompleto, CATEGORIAS } from '../lib'

function Ficha({ t, onClose }) {
  const { es } = useApp()
  const [v, setV] = useState({ rol: 'trabajador', contrato: 'Fijo discontinuo', tipo_pago: 'hora', precio: 0, activo: true, acceso_vip: false, ...t })
  const { data: priv } = useCarga(() => t.id && es.admin ? q(supabase.from('trabajadores_privado').select('*').eq('trabajador_id', t.id).maybeSingle()) : Promise.resolve(null), [t.id])
  const [p, setP] = useState(null)
  const pv = p || priv || {}
  const [err, setErr] = useState(null); const [msg, setMsg] = useState(null); const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const ro = !es.admin
  async function guardar() {
    setErr(null)
    try {
      const { id, user_id, created_at, ...row } = v
      row.email = row.email ? row.email.trim().toLowerCase() : null
      row.precio = Number(row.precio) || 0
      if (!row.nombre) throw new Error('Pon el nombre')
      let tid = id
      if (id) await q(supabase.from('trabajadores').update(row).eq('id', id)); else tid = (await q(supabase.from('trabajadores').insert(row).select()))[0].id
      if (p) await q(supabase.from('trabajadores_privado').upsert({ trabajador_id: tid, dni: p.dni || null, num_ss: p.num_ss || null, iban: p.iban || null }))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  async function crearAcceso() {
    setErr(null); setMsg(null); setBusy(true)
    const { data, error } = await supabase.functions.invoke('crear-acceso', { body: { trabajador_id: v.id } })
    setBusy(false)
    if (error || data?.error) return setErr(data?.error || error.message)
    setMsg(data.password ? `Cuenta creada. Usuario: ${data.email} · Contraseña provisional: ${data.password} (que la cambie en "Mi perfil")` : 'Esta persona ya tenía cuenta. ' + (data.mensaje || ''))
  }
  const inp = (k, props = {}) => <input value={v[k] ?? ''} onChange={set(k)} disabled={ro} {...props} />
  return (
    <Modal titulo={t.id ? nombreCompleto(t) : 'Nuevo trabajador'} onClose={() => onClose(false)}>
      <div className="grid g2">
        <div><label>Nombre</label>{inp('nombre')}</div><div><label>Apellidos</label>{inp('apellidos')}</div>
        <div><label>Email (para entrar en la app y recibir nóminas)</label>{inp('email', { type: 'email' })}</div><div><label>Teléfono</label>{inp('telefono')}</div>
        <div><label>Categoría</label><select value={v.zona || ''} onChange={(e) => setV({ ...v, zona: e.target.value, categoria: e.target.value, ...(e.target.value === 'DJ' ? { rol: 'externo', contrato: 'Externo (factura)' } : {}) })} disabled={ro}><option value="">—</option>{ZONAS.map((z) => <option key={z}>{z}</option>)}</select></div>
        <div><label>Posición habitual</label>{inp('puesto', { list: 'posiciones', placeholder: 'Elige o escribe' })}<datalist id="posiciones">{(CATEGORIAS[v.zona] || Object.values(CATEGORIAS).flat()).map((c) => <option key={c} value={c} />)}</datalist></div>
        <div><label>Permisos en la app</label><select value={v.rol} onChange={set('rol')} disabled={ro}>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div><label>Empresa externa (si no es de plantilla)</label>{inp('empresa', { placeholder: 'Ej. empresa de seguridad' })}</div>
        <div><label>Tipo de contrato</label><select value={v.contrato || ''} onChange={set('contrato')} disabled={ro}><option value="">—</option>{['Fijo discontinuo', 'Indefinido', 'Temporal', 'Externo (factura)'].map((c) => <option key={c}>{c}</option>)}</select></div>
        <div><label>Forma de pago</label><select value={v.tipo_pago} onChange={set('tipo_pago')} disabled={ro}>{Object.entries(TIPO_PAGO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div><label>Precio ({v.tipo_pago === 'hora' ? '€/hora' : v.tipo_pago === 'sesion' ? '€/sesión' : '€/mes'})</label>{inp('precio', { type: 'number', step: '0.01' })}</div>
      </div>
      <div className="fila" style={{ marginTop: '.6rem' }}>
        <label className="fila" style={{ color: 'var(--tinta)', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.activo} onChange={set('activo')} disabled={ro} /> Activo</label>
        <label className="fila" style={{ color: 'var(--tinta)', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.acceso_vip} onChange={set('acceso_vip')} disabled={ro} /> Puede ver y hacer reservas VIP</label>
        <label className="fila" style={{ color: 'var(--tinta)', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.gestion_vip} onChange={set('gestion_vip')} disabled={ro} /> VIP manager: añade mesas/mapas VIP y lleva los promotores</label>
        <label className="fila" style={{ color: 'var(--tinta)', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.acceso_gestoria} onChange={set('acceso_gestoria')} disabled={ro} /> Gestoría: consulta los fichajes, horarios, bajas y ausencias de todos</label>
        {es.editaFichajes && <label className="fila" style={{ color: 'var(--tinta)', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.edita_fichajes} onChange={set('edita_fichajes')} disabled={ro} /> Puede añadir, corregir y borrar fichajes de cualquiera</label>}
        {es.editaFichajes && <label className="fila" style={{ color: 'var(--tinta)', margin: 0 }}><input type="checkbox" style={{ width: 'auto' }} checked={!!v.hace_recuento} onChange={set('hace_recuento')} disabled={ro} /> Hace el recuento de stock y lo envía a Marina</label>}
      </div>
      <label>Notas</label><textarea rows={2} value={v.notas || ''} onChange={set('notas')} disabled={ro} />
      {es.admin && <>
        <h3 style={{ marginTop: '1rem' }}>Datos privados (solo dirección y el propio trabajador)</h3>
        <div className="grid g3">
          <div><label>DNI / NIE</label><input value={pv.dni || ''} onChange={(e) => setP({ ...pv, dni: e.target.value })} /></div>
          <div><label>Nº Seguridad Social</label><input value={pv.num_ss || ''} onChange={(e) => setP({ ...pv, num_ss: e.target.value })} /></div>
          <div><label>IBAN</label><input value={pv.iban || ''} onChange={(e) => setP({ ...pv, iban: e.target.value })} /></div>
        </div>
      </>}
      <Error msg={err} />{msg && <div className="okmsg">{msg}</div>}
      {es.admin && <div className="fila" style={{ marginTop: '1rem' }}>
        <button className="btn" onClick={guardar}>Guardar</button>
        {v.id && !v.user_id && v.email && <button className="btn sec" onClick={crearAcceso} disabled={busy}>Crear acceso a la app</button>}
        {v.user_id && <span className="chip entregado">Tiene cuenta en la app</span>}
      </div>}
    </Modal>
  )
}

export default function Personal() {
  const { es } = useApp()
  const [f, setF] = useState({ texto: '', cat: '', activos: true })
  const [edit, setEdit] = useState(null)
  const { data, recargar } = useCarga(() => q(supabase.from('trabajadores').select('*').order('categoria').order('nombre')), [])
  const cats = [...new Set((data || []).map((t) => t.zona).filter(Boolean))].sort()
  const lista = (data || []).filter((t) => (!f.activos || t.activo) && (!f.cat || t.zona === f.cat) && (nombreCompleto(t) + ' ' + t.puesto + ' ' + t.zona + ' ' + (t.empresa || '')).toLowerCase().includes(f.texto.toLowerCase()))
  return (
    <>
      <div className="fila entre"><h1>Personal</h1>{es.admin && <div className="fila"><button className="btn sec" onClick={() => setEdit({ rol: 'externo', contrato: 'Externo (factura)', tipo_pago: 'sesion' })}>+ Externo</button><button className="btn" onClick={() => setEdit({})}>+ Trabajador</button></div>}</div>
      <div className="fila" style={{ marginBottom: '1rem' }}>
        <input placeholder="Buscar…" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} style={{ maxWidth: 260 }} />
        <select value={f.cat} onChange={(e) => setF({ ...f, cat: e.target.value })} style={{ width: 'auto' }}><option value="">Todas las categorías</option>{cats.map((c) => <option key={c}>{c}</option>)}</select>
        <label className="fila" style={{ margin: 0, color: 'var(--tinta)' }}><input type="checkbox" style={{ width: 'auto' }} checked={f.activos} onChange={(e) => setF({ ...f, activos: e.target.checked })} /> Solo activos</label>
        <span className="mut">{lista.length} personas</span>
      </div>
      {[['Plantilla', lista.filter((t) => t.rol !== 'externo')], ['Externos (facturan: DJ, seguridad o limpieza externa…)', lista.filter((t) => t.rol === 'externo')]].map(([titulo, l]) => l.length > 0 && (
      <div key={titulo} className="card scroll">
        <h3>{titulo} <span className="mut" style={{ fontSize: '.85rem', fontWeight: 400 }}>· {l.length}</span></h3>
        <table className="tabla"><thead><tr><th>Nombre</th><th>Posición</th><th>Categoría</th>{es.admin && <th className="n">Tarifa</th>}<th>App</th></tr></thead>
          <tbody>{l.map((t) => <tr key={t.id} onClick={() => setEdit(t)} style={{ cursor: 'pointer', opacity: t.activo ? 1 : .5 }}>
            <td><strong>{nombreCompleto(t)}</strong><div className="mut">{t.email || 'sin email'}</div></td><td>{t.puesto}</td><td>{t.zona}{t.empresa && <div className="mut">{t.empresa}</div>}</td>
            {es.admin && <td className="n">{fmtEur(t.precio)}<div className="mut">{TIPO_PAGO[t.tipo_pago]}</div></td>}
            <td>{t.user_id ? <span className="chip entregado">sí</span> : <span className="chip">no</span>} {t.rol === 'directora' || t.rol === 'encargado' ? <span className="chip">{ROLES[t.rol]?.split(':')[0]}</span> : null}{t.acceso_gestoria && <span className="chip">Gestoría</span>}</td></tr>)}</tbody></table>
      </div>))}
      {edit && <Ficha t={edit} onClose={(ok) => { setEdit(null); ok && recargar() }} />}
    </>
  )
}
