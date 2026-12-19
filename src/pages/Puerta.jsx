import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Modal, Error, Vacio, Kpi } from '../ui'
import { cap, fmtEur, fmtFecha, fmtHora, q } from '../lib'

// La noche de trabajo: hasta las 10:00 cuenta como la noche anterior (igual que en la base de datos)
export const fechaNoche = () => new Date(Date.now() - 10 * 3600e3).toLocaleDateString('sv-SE', { timeZone: 'Europe/Madrid' })
const n = (x) => Number(x || 0)
const pagadoPuerta = (r) => n(r.pago_puerta_efectivo) + n(r.pago_puerta_visa)
const pendiente = (r) => Math.max(n(r.importe) - n(r.pago_previo) - pagadoPuerta(r), 0)

function Cobro({ r, onClose }) {
  const [ef, setEf] = useState(r.pago_puerta_efectivo > 0 ? String(r.pago_puerta_efectivo) : '')
  const [vi, setVi] = useState(r.pago_puerta_visa > 0 ? String(r.pago_puerta_visa) : '')
  const [err, setErr] = useState(null)
  const resto = Math.max(n(r.importe) - n(r.pago_previo), 0)
  async function guardar() {
    try { await q(supabase.rpc('puerta_marcar', { p_id: r.id, p_entrada: true, p_efectivo: n(ef), p_visa: n(vi) })); onClose(true) } catch (e) { setErr(e.message) }
  }
  return (
    <Modal titulo={`Cobro en puerta · Mesa ${r.mesa || '—'}`} onClose={() => onClose(false)}>
      <p><strong>{r.nombre}</strong> · {r.personas || '?'} pax</p>
      <div className="pz-resumen">
        <div><small>Mínimo</small><b>{fmtEur(r.importe)}</b></div>
        <div><small>Señal{r.metodo_pago ? ' (' + r.metodo_pago + ')' : ''}</small><b>{fmtEur(r.pago_previo)}</b></div>
        <div className="falta"><small>Falta</small><b>{fmtEur(resto)}</b></div>
      </div>
      <div className="fila" style={{ margin: '.3rem 0' }}>
        <button className="btn sec peq" onClick={() => { setEf(String(resto)); setVi('') }}>💶 Todo en efectivo</button>
        <button className="btn sec peq" onClick={() => { setVi(String(resto)); setEf('') }}>💳 Todo con visa</button>
      </div>
      <div className="grid g2">
        <div><label>💶 Efectivo</label><input type="number" inputMode="decimal" step="0.01" value={ef} onChange={(e) => setEf(e.target.value)} placeholder="0" /></div>
        <div><label>💳 Visa</label><input type="number" inputMode="decimal" step="0.01" value={vi} onChange={(e) => setVi(e.target.value)} placeholder="0" /></div>
      </div>
      <p className="mut">Total cobrado en puerta: <strong>{fmtEur(n(ef) + n(vi))}</strong>. Al guardar, la mesa queda marcada como entrada.</p>
      <Error msg={err} />
      <button className="btn" onClick={guardar}>Guardar cobro</button>
    </Modal>
  )
}

function WalkIn({ libres, onClose }) {
  const [v, setV] = useState({ mesa: '', nombre: '', personas: '', ef: '', vi: '', telefono: '' })
  const [err, setErr] = useState(null)
  const set = (k) => (e) => setV({ ...v, [k]: e.target.value })
  async function guardar() {
    try {
      await q(supabase.rpc('puerta_walkin', { p_mesa: v.mesa || null, p_nombre: v.nombre, p_personas: v.personas ? Number(v.personas) : null, p_efectivo: n(v.ef), p_visa: n(v.vi), p_telefono: v.telefono || null }))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  const precio = libres.find((m) => m.codigo === v.mesa)?.precio
  return (
    <Modal titulo="Mesa walk-in (venta en puerta)" onClose={() => onClose(false)}>
      <label>Mesa libre</label>
      <div className="fila" style={{ gap: '.35rem' }}>
        {libres.map((m) => <button key={m.id} className={'pz-mesa-btn' + (v.mesa === m.codigo ? ' on' : '')} onClick={() => setV({ ...v, mesa: m.codigo })}>{m.codigo}{m.precio ? <small>{fmtEur(m.precio)}</small> : null}</button>)}
        {!libres.length && <span className="mut">No quedan mesas libres en el mapa de esta noche.</span>}
      </div>
      <div className="grid g2">
        <div><label>Nombre</label><input value={v.nombre} onChange={set('nombre')} placeholder="Nombre del cliente" /></div>
        <div><label>Personas</label><input type="number" inputMode="numeric" value={v.personas} onChange={set('personas')} /></div>
        <div><label>💶 Cobrado en efectivo</label><input type="number" inputMode="decimal" value={v.ef} onChange={set('ef')} placeholder={precio ? String(precio) : '0'} /></div>
        <div><label>💳 Cobrado con visa</label><input type="number" inputMode="decimal" value={v.vi} onChange={set('vi')} placeholder="0" /></div>
      </div>
      {precio > 0 && <div className="fila" style={{ marginTop: '.4rem' }}>
        <button className="btn sec peq" onClick={() => setV({ ...v, ef: String(precio), vi: '' })}>💶 {fmtEur(precio)} en efectivo</button>
        <button className="btn sec peq" onClick={() => setV({ ...v, vi: String(precio), ef: '' })}>💳 {fmtEur(precio)} con visa</button></div>}
      <label>Teléfono (opcional)</label><input value={v.telefono} onChange={set('telefono')} />
      <Error msg={err} />
      <div style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Añadir mesa y marcar como entrada</button></div>
    </Modal>
  )
}

export default function Puerta() {
  const { me, es } = useApp()
  const fecha = fechaNoche()
  const [ver, setVer] = useState('fuera')
  const [buscar, setBuscar] = useState('')
  const [cobro, setCobro] = useState(null)
  const [walk, setWalk] = useState(false)
  const [err, setErr] = useState(null)
  const puedeWalkin = es.vipManager || /host/i.test(me.puesto || '')
  const { data, recargar } = useCarga(async () => {
    const [reservas, eventos, tarifas, mesas] = await Promise.all([
      q(supabase.from('reservas').select('*').eq('fecha', fecha).neq('estado', 'cancelada').order('mesa')),
      q(supabase.from('eventos').select('*').eq('fecha', fecha)), q(supabase.from('tarifas').select('*').order('id')), q(supabase.from('mesas').select('*')),
    ])
    return { reservas, evento: eventos[0], tarifas, mesas }
  }, [fecha])
  if (!data) return null
  const { evento } = data
  const reservas = data.reservas.filter((r) => r.fecha === fecha)
  const tid = evento?.tarifa_id || data.tarifas.find((t) => /fin de a/i.test(t.nombre) && fecha.endsWith('12-31'))?.id || data.tarifas[0]?.id
  const ocupadas = new Set(reservas.map((r) => r.mesa).filter(Boolean))
  const libres = data.mesas.filter((m) => m.tarifa_id === tid && !ocupadas.has(m.codigo)).sort((a, b) => (isNaN(a.codigo) ? 1e3 : +a.codigo) - (isNaN(b.codigo) ? 1e3 : +b.codigo))
  const dentro = reservas.filter((r) => r.entrada_en)
  const lista = reservas.filter((r) => (ver === 'todas' || (ver === 'dentro' ? r.entrada_en : !r.entrada_en)) && (!buscar || (r.nombre + ' ' + (r.mesa || '')).toLowerCase().includes(buscar.toLowerCase())))
  async function entrada(r, si) {
    setErr(null)
    try { await q(supabase.rpc('puerta_marcar', { p_id: r.id, p_entrada: si, p_efectivo: n(r.pago_puerta_efectivo), p_visa: n(r.pago_puerta_visa) })); recargar() } catch (e) { setErr(e.message) }
  }
  return (
    <>
      <div className="fila entre">
        <div><h1 style={{ marginBottom: 0 }}>Puerta VIP</h1><div className="mut">{cap(fmtFecha(fecha, { weekday: 'long', day: 'numeric', month: 'long' }))}{evento ? ' · ' + evento.nombre : ''}</div></div>
        {puedeWalkin && <button className="btn" onClick={() => setWalk(true)}>+ Walk-in</button>}
      </div>
      <div className="grid g4" style={{ marginTop: '1rem' }}>
        <Kpi label="Mesas dentro" value={`${dentro.length} / ${reservas.length}`} sub={`${dentro.reduce((s, r) => s + (r.personas || 0), 0)} personas`} />
        <Kpi label="💶 Efectivo puerta" value={fmtEur(reservas.reduce((s, r) => s + n(r.pago_puerta_efectivo), 0))} />
        <Kpi label="💳 Visa puerta" value={fmtEur(reservas.reduce((s, r) => s + n(r.pago_puerta_visa), 0))} />
        <Kpi label="Falta por cobrar" value={fmtEur(reservas.reduce((s, r) => s + pendiente(r), 0))} />
      </div>
      <div className="fila" style={{ marginBottom: '1rem' }}>
        <div className="tabs" style={{ margin: 0 }}>
          <button className={ver === 'fuera' ? 'on' : ''} onClick={() => setVer('fuera')}>Por llegar ({reservas.length - dentro.length})</button>
          <button className={ver === 'dentro' ? 'on' : ''} onClick={() => setVer('dentro')}>Dentro ({dentro.length})</button>
          <button className={ver === 'todas' ? 'on' : ''} onClick={() => setVer('todas')}>Todas</button>
        </div>
        <input placeholder="Buscar nombre o mesa…" value={buscar} onChange={(e) => setBuscar(e.target.value)} style={{ maxWidth: 260 }} />
      </div>
      <Error msg={err} />
      {lista.length === 0 && <Vacio>{reservas.length ? 'Nada por aquí.' : 'No hay reservas VIP para esta noche.'}</Vacio>}
      <div className="grid g2">
        {lista.map((r) => {
          const falta = pendiente(r)
          return (
            <div key={r.id} className={'pz-card' + (r.entrada_en ? ' dentro' : '')}>
              <div className="pz-mesa">{r.mesa || '—'}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="fila entre" style={{ flexWrap: 'nowrap' }}>
                  <strong className="pz-nom">{r.nombre}</strong>
                  {r.walk_in && <span className="chip">walk-in</span>}
                </div>
                <div className="mut">{r.personas || '?'} pax · mínimo {fmtEur(r.importe)}{n(r.pago_previo) > 0 ? ` · señal ${fmtEur(r.pago_previo)}` : ''}</div>
                {r.notas && <div className="mut">📝 {r.notas}</div>}
                <div className="fila" style={{ marginTop: '.35rem', gap: '.35rem' }}>
                  {n(r.pago_puerta_efectivo) > 0 && <span className="chip entregado">💶 {fmtEur(r.pago_puerta_efectivo)}</span>}
                  {n(r.pago_puerta_visa) > 0 && <span className="chip llegada">💳 {fmtEur(r.pago_puerta_visa)}</span>}
                  {falta > 0 ? <span className="chip pendiente">Falta {fmtEur(falta)}</span> : <span className="chip confirmada">Pagada ✓</span>}
                  {r.entrada_en && <span className="mut" style={{ fontSize: '.8rem' }}>Entró {fmtHora(r.entrada_en)}{r.puerta_por ? ' · ' + r.puerta_por.split(' ')[0] : ''}</span>}
                </div>
                <div className="fila" style={{ marginTop: '.6rem' }}>
                  {r.entrada_en
                    ? <button className="btn sec peq" onClick={() => entrada(r, false)}>Deshacer entrada</button>
                    : <button className="btn verde peq" onClick={() => entrada(r, true)}>✓ Ha entrado</button>}
                  <button className="btn peq" onClick={() => setCobro(r)}>💶 Cobro en puerta</button>
                </div>
              </div>
            </div>)
        })}
      </div>
      {cobro && <Cobro r={cobro} onClose={(ok) => { setCobro(null); ok && recargar() }} />}
      {walk && <WalkIn libres={libres} onClose={(ok) => { setWalk(false); ok && recargar() }} />}
    </>
  )
}
