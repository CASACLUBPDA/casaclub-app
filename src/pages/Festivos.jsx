import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Error, Vacio } from '../ui'
import { q, fmtFecha, fmtEur, fmtNum, horasEntre, costeFichaje, plusFestivo, fmtTarifa, nombreCompleto, hoyISO, isoDate } from '../lib'

const RAPIDAS = [['multiplicador', 1.5], ['multiplicador', 1.7], ['multiplicador', 2]]

function EditorTarifa({ valor, onGuardar, disabled }) {
  const [tipo, setTipo] = useState(valor?.tipo || 'multiplicador')
  const [v, setV] = useState(valor ? String(valor.valor) : '')
  const guardar = () => { const n = Number(String(v).replace(',', '.')); if (n > 0) onGuardar({ tipo, valor: n }) }
  return (
    <div className="fila" style={{ gap: '.3rem', flexWrap: 'nowrap' }}>
      <select value={tipo} onChange={(e) => setTipo(e.target.value)} disabled={disabled} style={{ width: 'auto' }}><option value="multiplicador">×</option><option value="fijo">+ €</option></select>
      <input value={v} onChange={(e) => setV(e.target.value)} placeholder={tipo === 'fijo' ? '50' : '1,7'} disabled={disabled} style={{ width: 70, textAlign: 'right' }} onKeyDown={(e) => e.key === 'Enter' && guardar()} />
      <button className="btn sec peq" onClick={guardar} disabled={disabled}>OK</button>
    </div>
  )
}

function Dia({ dia, onBorrado }) {
  const { es } = useApp()
  const [sel, setSel] = useState({}); const [err, setErr] = useState(null); const [editando, setEditando] = useState(null)
  const desde = new Date(dia.fecha + 'T10:00:00'), hasta = new Date(desde.getTime() + 864e5)
  const { data, recargar } = useCarga(async () => {
    const [trab, hor, fich, tar, per] = await Promise.all([
      q(supabase.from('trabajadores').select('*').eq('activo', true).not('rol', 'in', '(externo,gestoria)').order('nombre')),
      q(supabase.from('horarios').select('trabajador_id, hora_inicio, hora_fin, zona').eq('fecha', dia.fecha)),
      q(supabase.from('fichajes').select('*').gte('entrada', desde.toISOString()).lt('entrada', hasta.toISOString())),
      q(supabase.from('festivo_tarifas').select('*').eq('fecha', dia.fecha)),
      q(supabase.from('periodos_nomina').select('cerrado').eq('mes', dia.fecha.slice(0, 7) + '-01').maybeSingle()),
    ])
    return { trab, hor, fich, tar, cerrado: !!per?.cerrado }
  }, [dia.fecha])
  if (!data) return null
  const bloqueado = data.cerrado || !es.editaFichajes
  const fest = { dias: { [dia.fecha]: dia }, tarifas: Object.fromEntries(data.tar.map((x) => [x.fecha + '|' + x.trabajador_id, x])) }
  const filas = data.trab.map((t) => {
    const turno = data.hor.find((h) => h.trabajador_id === t.id)
    const fs = data.fich.filter((f) => f.trabajador_id === t.id)
    const tarifa = fest.tarifas[dia.fecha + '|' + t.id]
    const base = fs.filter((f) => f.salida).reduce((s, f) => s + costeFichaje(f, t), 0)
    const plus = fs.reduce((s, f) => s + plusFestivo(f, t, fest), 0)
    return { t, turno, fs, tarifa, base, plus }
  }).sort((a, b) => (!!b.turno || b.fs.length > 0) - (!!a.turno || a.fs.length > 0) || nombreCompleto(a.t).localeCompare(nombreCompleto(b.t)))
  const ids = Object.keys(sel).filter((k) => sel[k]).map(Number)
  async function poner(trabIds, r) {
    setErr(null)
    try { await q(supabase.from('festivo_tarifas').upsert(trabIds.map((id) => ({ fecha: dia.fecha, trabajador_id: id, ...r })))); setSel({}); setEditando(null); recargar() } catch (e) { setErr(e.message) }
  }
  async function quitar(trabIds) { setErr(null); try { await q(supabase.from('festivo_tarifas').delete().eq('fecha', dia.fecha).in('trabajador_id', trabIds)); setSel({}); recargar() } catch (e) { setErr(e.message) } }
  async function borrarDia() { if (!confirm(`¿Quitar el festivo "${dia.nombre}" y todas sus tarifas?`)) return; await q(supabase.from('festivos').delete().eq('fecha', dia.fecha)); onBorrado() }
  const totalPlus = filas.reduce((s, r) => s + r.plus, 0)
  const conTarifa = filas.filter((r) => r.tarifa && !(r.tarifa.tipo === 'multiplicador' && Number(r.tarifa.valor) === 1)).length
  return (
    <>
      <div className="card">
        <div className="fila entre"><div><h3 style={{ margin: 0 }}>{dia.nombre}</h3><div className="mut">Noche del {fmtFecha(dia.fecha + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
          <div className="fila"><span className="chip">{conTarifa} con plus</span><span className="chip entregado">Plus: {fmtEur(totalPlus)}</span>{!bloqueado && <button className="btn sec peq" onClick={borrarDia}>Quitar festivo</button>}</div></div>
        {data.cerrado && <div className="error" style={{ marginTop: '.6rem' }}>Las nóminas de este mes ya están cerradas: las tarifas ya no se pueden cambiar.</div>}
        {!bloqueado && <div className="fila" style={{ marginTop: '.8rem', flexWrap: 'wrap', gap: '.5rem', alignItems: 'center', background: 'var(--fondo2, #f6efe6)', padding: '.6rem .8rem', borderRadius: 12 }}>
          <strong>{ids.length ? `${ids.length} seleccionados:` : 'Marca personas y elige cuánto cobran:'}</strong>
          {RAPIDAS.map(([tipo, valor]) => <button key={valor} className="btn peq" style={{ width: 'auto' }} disabled={!ids.length} onClick={() => poner(ids, { tipo, valor })}>×{String(valor).replace('.', ',')}</button>)}
          <EditorTarifa disabled={!ids.length} onGuardar={(r) => poner(ids, r)} />
          <button className="btn sec peq" style={{ width: 'auto' }} disabled={!ids.length} onClick={() => quitar(ids)}>Normal</button>
        </div>}
        <Error msg={err} />
      </div>
      <div className="card scroll">
        <table className="tabla"><thead><tr>{!bloqueado && <th><input type="checkbox" style={{ width: 'auto' }} checked={ids.length > 0 && ids.length === filas.length} onChange={(e) => setSel(e.target.checked ? Object.fromEntries(filas.map((r) => [r.t.id, true])) : {})} /></th>}
          <th>Trabajador</th><th className="ocm">Turno</th><th className="n ocm">Horas fichadas</th><th>Cobra</th><th className="n ocm">Normal</th><th className="n">Plus</th></tr></thead>
          <tbody>{filas.map((r) => <tr key={r.t.id} style={{ opacity: r.turno || r.fs.length ? 1 : .55 }}>
            {!bloqueado && <td><input type="checkbox" style={{ width: 'auto' }} checked={!!sel[r.t.id]} onChange={(e) => setSel({ ...sel, [r.t.id]: e.target.checked })} /></td>}
            <td><strong>{nombreCompleto(r.t)}</strong><div className="mut">{r.t.zona} · {fmtEur(r.t.precio)}/{r.t.tipo_pago === 'sesion' ? 'sesión' : r.t.tipo_pago === 'mensual' ? 'mes' : 'h'}</div>
              {r.fs.length > 0 && <div className="mut solo-movil">{fmtNum(r.fs.reduce((s, f) => s + horasEntre(f.entrada, f.salida || new Date()), 0), 1)} h · normal {fmtEur(r.base)}</div>}</td>
            <td className="ocm">{r.turno ? `${(r.turno.hora_inicio || '').slice(0, 5)}–${(r.turno.hora_fin || '').slice(0, 5)}` : <span className="mut">—</span>}</td>
            <td className="n ocm">{r.fs.length ? fmtNum(r.fs.reduce((s, f) => s + horasEntre(f.entrada, f.salida || new Date()), 0), 2) : <span className="mut">—</span>}</td>
            <td>{editando === r.t.id ? <EditorTarifa valor={r.tarifa} onGuardar={(x) => poner([r.t.id], x)} /> :
              <span className={'chip' + (r.tarifa ? ' entregado' : '')} style={{ cursor: bloqueado ? 'default' : 'pointer' }} onClick={() => !bloqueado && setEditando(r.t.id)}>{fmtTarifa(r.tarifa)}{!bloqueado && ' ✎'}</span>}
              {r.fs.some((f) => f.plus_manual !== null) && <div className="mut">ajustado en el fichaje</div>}</td>
            <td className="n ocm">{r.base ? fmtEur(r.base) : ''}</td><td className="n"><strong>{r.plus ? fmtEur(r.plus) : ''}</strong></td></tr>)}
            <tr className="tot"><td colSpan={bloqueado ? 1 : 2}>Total de la noche</td><td className="ocm"></td><td className="ocm"></td><td></td><td className="n ocm">{fmtEur(filas.reduce((s, r) => s + r.base, 0))}</td><td className="n">{fmtEur(totalPlus)}</td></tr></tbody></table>
        <p className="mut" style={{ marginTop: '.6rem' }}>Las horas no cambian: el plus va aparte en el contador de nóminas y en el cierre del mes. ×1,7 = cobra un 70% más esa noche; "+ €" = una cantidad fija de más. Se puede poner antes, durante o después de la noche, hasta que se cierre el mes.</p>
      </div>
    </>
  )
}

export default function Festivos() {
  const { es } = useApp()
  const [nuevo, setNuevo] = useState({ fecha: hoyISO(), nombre: '' }); const [err, setErr] = useState(null)
  const [abierto, setAbierto] = useState(null)
  const { data, recargar } = useCarga(() => q(supabase.from('festivos').select('*').order('fecha', { ascending: false })), [])
  async function crear() {
    setErr(null)
    try {
      if (!nuevo.nombre.trim()) throw new Error('Pon un nombre, por ejemplo "Fin de año"')
      await q(supabase.from('festivos').insert({ fecha: nuevo.fecha, nombre: nuevo.nombre.trim(), tipo: 'multiplicador', valor: 1 }))
      setAbierto(nuevo.fecha); setNuevo({ fecha: hoyISO(), nombre: '' }); recargar()
    } catch (e) { setErr(e.message.includes('duplicate') ? 'Ese día ya está marcado como festivo' : e.message) }
  }
  const dia = (data || []).find((d) => d.fecha === abierto) || (abierto === null ? (data || []).find((d) => d.fecha >= isoDate(new Date(Date.now() - 30 * 864e5))) : null)
  return (
    <>
      <h1>Festivos y pluses</h1>
      <p className="mut">Marca una noche especial (fin de año, un festivo que se paga de más…) y decide cuánto cobra cada persona esa noche.</p>
      <div className="grid g2" style={{ alignItems: 'start' }}>
        <div className="card">
          <h3>Noches marcadas</h3>
          {data?.length === 0 && <Vacio>Aún no hay ningún festivo.</Vacio>}
          <div className="fila" style={{ flexWrap: 'wrap' }}>{data?.map((d) => <button key={d.fecha} className={'btn peq' + (dia?.fecha === d.fecha ? '' : ' sec')} onClick={() => setAbierto(d.fecha)}>{d.nombre} · {fmtFecha(d.fecha + 'T12:00:00', { day: 'numeric', month: 'short' })}</button>)}</div>
        </div>
        {es.editaFichajes && <div className="card">
          <h3>Nuevo festivo</h3>
          <div className="grid g2"><div><label style={{ marginTop: 0 }}>Noche</label><input type="date" value={nuevo.fecha} onChange={(e) => setNuevo({ ...nuevo, fecha: e.target.value })} /></div>
            <div><label style={{ marginTop: 0 }}>Nombre</label><input value={nuevo.nombre} placeholder="Fin de año" onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} /></div></div>
          <Error msg={err} />
          <button className="btn" style={{ marginTop: '.8rem' }} onClick={crear}>Marcar noche</button>
        </div>}
      </div>
      {dia && <Dia key={dia.fecha} dia={dia} onBorrado={() => { setAbierto(null); recargar() }} />}
    </>
  )
}
