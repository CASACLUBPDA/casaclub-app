import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Error, Vacio, Kpi, Modal } from '../ui'
import { fmtEur, fmtNum, mesLargo, q, horasEntre, costeFichaje, plusFestivo, cargarFestivos, nombreCompleto, TIPO_PAGO, inicioMes, fmtFecha, fmtHora, nocheDe, isoDate } from '../lib'
import { leerPaginas, leerResumen, nominasPorPagina, separarPaginas, buscarTrabajador, normalizar } from '../pdfNominas'

async function abrirPdf(path) {
  const { data, error } = await supabase.storage.from('nominas').createSignedUrl(path, 120)
  if (error) return alert(error.message)
  window.open(data.signedUrl, '_blank')
}

function MisNominas() {
  const { me } = useApp()
  const { data: docs } = useCarga(() => q(supabase.from('nominas_docs').select('*').eq('trabajador_id', me.id).order('mes', { ascending: false })), [])
  const { data: lineas } = useCarga(() => q(supabase.from('nomina_lineas').select('*, periodos_nomina(mes)').eq('trabajador_id', me.id).order('id', { ascending: false })), [])
  return (
    <div className="grid g2">
      <div className="card"><h3>Mis nóminas</h3>
        {docs?.length === 0 && <p className="mut">Todavía no hay nóminas subidas.</p>}
        {docs?.map((d) => <div key={d.id} className="fila entre" style={{ padding: '.4rem 0', borderBottom: '1px solid var(--linea)' }}>
          <strong>{mesLargo(d.mes)}</strong><button className="btn peq" onClick={() => abrirPdf(d.archivo)}>Ver PDF</button></div>)}
      </div>
      <div className="card"><h3>Horas por mes</h3>
        {lineas?.length === 0 && <p className="mut">Sin meses cerrados todavía.</p>}
        <table className="tabla"><tbody>{lineas?.map((l) => <tr key={l.id}><td>{mesLargo(l.periodos_nomina?.mes)}</td><td className="n">{fmtNum(l.horas, 1)} h</td>{l.tipo_pago === 'sesion' && <td className="n">{fmtNum(l.sesiones, 1)} ses.</td>}<td className="n">{fmtEur(l.total)}</td></tr>)}</tbody></table>
      </div>
    </div>
  )
}

// Sesión olvidada de un mes ya cerrado: guarda su fecha real y se paga en el próximo cierre
function SesionAnterior({ trabajadores, onClose }) {
  const ayer = new Date(); ayer.setMonth(ayer.getMonth() - 1)
  const [v, setV] = useState({ trabajador_id: '', fecha: isoDate(ayer), entrada: '23:30', salida: '06:00', sesiones: 1, nota: '' })
  const [err, setErr] = useState(null); const [aviso, setAviso] = useState(null)
  const set = (k) => (e) => { setV({ ...v, [k]: e.target.value }); setAviso(null) }
  const t = trabajadores.find((x) => x.id === Number(v.trabajador_id))
  async function guardar() {
    setErr(null)
    try {
      if (!t) throw new Error('Elige un trabajador')
      const entrada = new Date(v.fecha + 'T' + v.entrada)
      const salida = new Date(v.fecha + 'T' + v.salida); if (salida <= entrada) salida.setDate(salida.getDate() + 1)
      if (!aviso) {
        const desde = new Date(v.fecha + 'T10:00:00'), hasta = new Date(desde.getTime() + 864e5)
        const ya = await q(supabase.from('fichajes').select('id, entrada, salida').eq('trabajador_id', t.id).gte('entrada', desde.toISOString()).lt('entrada', hasta.toISOString()))
        if (ya.length) { setAviso(`Ojo: ${nombreCompleto(t)} ya tiene un fichaje esa noche (${ya.map((f) => fmtHora(f.entrada) + '–' + (f.salida ? fmtHora(f.salida) : '?')).join(', ')}). Si la añades igualmente, se pagará dos veces. Pulsa otra vez "Añadir" para confirmarlo.`); return }
      }
      if (!v.nota.trim()) throw new Error('Escribe el motivo (queda en el historial)')
      await q(supabase.rpc('fichaje_guardar', { p_id: null, p_datos: { trabajador_id: t.id, entrada: entrada.toISOString(), salida: salida.toISOString(), sesiones: Number(v.sesiones) || 1, nota: v.nota, atrasado: true }, p_motivo: 'Sesión de mes anterior: ' + v.nota }))
      onClose(true)
    } catch (e) { setErr(e.message) }
  }
  return (
    <Modal titulo="Añadir sesión de un mes anterior" onClose={() => onClose(false)}>
      <p className="mut" style={{ marginTop: 0 }}>Para una sesión que no se fichó y no se pagó. Guarda su fecha real y se paga en el próximo cierre de nóminas. El mes cerrado no cambia.</p>
      <label>Trabajador</label>
      <select value={v.trabajador_id} onChange={set('trabajador_id')}><option value="">—</option>{trabajadores.map((x) => <option key={x.id} value={x.id}>{nombreCompleto(x)}</option>)}</select>
      <div className="grid g3"><div><label>Noche</label><input type="date" value={v.fecha} onChange={set('fecha')} /></div><div><label>Entrada</label><input type="time" value={v.entrada} onChange={set('entrada')} /></div><div><label>Salida</label><input type="time" value={v.salida} onChange={set('salida')} /></div></div>
      <div className="grid g2">{t?.tipo_pago === 'sesion' && <div><label>Sesiones</label><input type="number" step="0.5" value={v.sesiones} onChange={set('sesiones')} /></div>}<div><label>Motivo</label><input value={v.nota} placeholder="Se olvidó de fichar" onChange={set('nota')} /></div></div>
      {aviso && <div className="error">{aviso}</div>}<Error msg={err} />
      <div className="fila" style={{ marginTop: '1rem' }}><button className="btn" onClick={guardar}>Añadir</button></div>
    </Modal>
  )
}

function MesEnCurso() {
  const { es } = useApp()
  const [nueva, setNueva] = useState(false)
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [msg, setMsg] = useState(null); const [err, setErr] = useState(null)
  const { data, recargar } = useCarga(async () => {
    const [trab, fich, fest] = await Promise.all([
      q(supabase.from('trabajadores').select('*').eq('activo', true).neq('rol', 'externo').order('nombre')),
      q(supabase.from('fichajes').select('*').is('periodo_id', null).not('salida', 'is', null)),
      cargarFestivos(),
    ])
    const filas = trab.map((t) => {
      const fs = fich.filter((f) => f.trabajador_id === t.id)
      const horas = fs.reduce((s, f) => s + horasEntre(f.entrada, f.salida), 0)
      const ses = fs.reduce((s, f) => s + Number(f.sesiones), 0)
      const imp = t.tipo_pago === 'mensual' ? Number(t.precio) : fs.reduce((s, f) => s + costeFichaje(f, t), 0)
      const plus = fs.reduce((s, f) => s + plusFestivo(f, t, fest), 0)
      const atr = fs.filter((f) => f.atrasado).map((f) => ({ ...f, importe: costeFichaje(f, t) + plusFestivo(f, t, fest) }))
      return { t, n: fs.length, horas, ses, imp: imp + plus, plus, atr }
    }).filter((r) => r.n > 0 || (r.t.tipo_pago === 'mensual' && r.t.precio > 0))
    filas.trab = trab
    return filas
  }, [])
  const atrasados = (data || []).flatMap((r) => r.atr.map((f) => ({ ...f, t: r.t })))
  async function quitarAtrasado(f) { if (!confirm('¿Quitar esta sesión de mes anterior?')) return; setErr(null); try { await q(supabase.rpc('fichaje_guardar', { p_id: f.id, p_datos: {}, p_motivo: 'Quitada la sesión de mes anterior', p_borrar: true })); recargar() } catch (e) { setErr(e.message) } }
  const total = (data || []).reduce((s, r) => s + r.imp, 0)
  async function cerrar() {
    if (!confirm(`¿Cerrar las nóminas de ${mesLargo(mes + '-01')}? Los contadores de horas volverán a cero.`)) return
    setErr(null)
    try { await q(supabase.rpc('cerrar_nominas', { p_mes: mes + '-01' })); setMsg('Mes cerrado. Los contadores empiezan de cero.'); recargar() } catch (e) { setErr(e.message) }
  }
  return (
    <>
      <div className="grid g3">
        <Kpi label="Personas con horas" value={data?.length ?? '…'} />
        <Kpi label="Coste acumulado" value={fmtEur(total)} sub="Según fichajes y tarifas" />
        <div className="card"><label style={{ marginTop: 0 }}>Cerrar nóminas del mes</label>
          <div className="fila"><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }} /><button className="btn" onClick={cerrar}>Cerrar mes</button></div></div>
      </div>
      {msg && <div className="okmsg">{msg}</div>}<Error msg={err} />
      <div className="card scroll">
        <div className="fila entre"><h3>Contador actual (desde el último cierre)</h3>{es.editaFichajes && <button className="btn sec peq" onClick={() => setNueva(true)}>+ Sesión de mes anterior</button>}</div>
        {data?.length === 0 ? <Vacio>Nadie ha fichado desde el último cierre.</Vacio> :
          <table className="tabla"><thead><tr><th>Trabajador</th><th>Zona</th><th>Tarifa</th><th className="n">Turnos</th><th className="n">Horas</th><th className="n">Sesiones</th><th className="n">Plus festivo</th><th className="n">Importe</th></tr></thead>
            <tbody>{data?.map((r) => <tr key={r.t.id}><td>{nombreCompleto(r.t)}{r.atr.length > 0 && <div><span className="chip pendiente">{r.atr.length} de mes anterior</span></div>}</td><td>{r.t.zona}</td><td>{fmtEur(r.t.precio)} <span className="mut">{TIPO_PAGO[r.t.tipo_pago]}</span></td><td className="n">{r.n}</td><td className="n">{fmtNum(r.horas, 2)}</td><td className="n">{r.t.tipo_pago === 'sesion' ? fmtNum(r.ses, 1) : ''}</td><td className="n">{r.plus ? fmtEur(r.plus) : ''}</td><td className="n">{fmtEur(r.imp)}</td></tr>)}
              <tr className="tot"><td colSpan={7}>Total</td><td className="n">{fmtEur(total)}</td></tr></tbody></table>}
      </div>
      {atrasados.length > 0 && <div className="card scroll">
        <h3>Sesiones de meses anteriores que se pagan en este cierre</h3>
        <table className="tabla"><thead><tr><th>Trabajador</th><th>Noche real</th><th>Horario</th><th>Motivo</th><th className="n">Importe</th>{es.editaFichajes && <th></th>}</tr></thead>
          <tbody>{atrasados.map((f) => <tr key={f.id}><td>{nombreCompleto(f.t)}</td><td><span className="chip pendiente">{mesLargo(nocheDe(f.entrada).slice(0, 7) + '-01')}</span> {fmtFecha(nocheDe(f.entrada) + 'T12:00:00')}</td><td>{fmtHora(f.entrada)}–{fmtHora(f.salida)}</td><td className="mut">{f.nota}</td><td className="n">{fmtEur(f.importe)}</td>
            {es.editaFichajes && <td><button className="btn sec peq" onClick={() => quitarAtrasado(f)}>Quitar</button></td>}</tr>)}</tbody></table>
      </div>}
      {nueva && <SesionAnterior trabajadores={data?.trab || []} onClose={(ok) => { setNueva(false); ok && recargar() }} />}
    </>
  )
}

function Cerrados() {
  const [abierto, setAbierto] = useState(null)
  const { data: periodos } = useCarga(() => q(supabase.from('periodos_nomina').select('*, nomina_lineas(total)').order('mes', { ascending: false })), [])
  const { data: lineas, recargar } = useCarga(() => abierto ? q(supabase.from('nomina_lineas').select('*').eq('periodo_id', abierto).order('nombre')) : Promise.resolve(null), [abierto])
  const { data: atr } = useCarga(() => abierto ? q(supabase.from('fichajes').select('trabajador_id, entrada').eq('periodo_id', abierto).eq('atrasado', true)) : Promise.resolve([]), [abierto])
  async function extras(l, v) { await q(supabase.from('nomina_lineas').update({ extras: Number(v) || 0 }).eq('id', l.id)); recargar() }
  return (
    <div className="card scroll">
      <h3>Meses cerrados</h3>
      {periodos?.length === 0 && <Vacio>Aún no hay meses cerrados.</Vacio>}
      {periodos?.map((p) => (
        <div key={p.id}>
          <div className="fila entre" style={{ padding: '.5rem 0', borderBottom: '1px solid var(--linea)', cursor: 'pointer' }} onClick={() => setAbierto(abierto === p.id ? null : p.id)}>
            <strong>{mesLargo(p.mes)}</strong><span>{fmtEur(p.nomina_lineas.reduce((s, l) => s + Number(l.total), 0))} · {p.nomina_lineas.length} personas {abierto === p.id ? '▲' : '▼'}</span></div>
          {abierto === p.id && lineas && <table className="tabla"><thead><tr><th>Nombre</th><th className="n">Horas</th><th className="n">Sesiones</th><th className="n">Importe</th><th className="n">Plus festivo</th><th className="n">Extras / ajustes</th><th className="n">Total</th></tr></thead>
            <tbody>{lineas.map((l) => <tr key={l.id}><td>{l.nombre}{(atr || []).filter((f) => f.trabajador_id === l.trabajador_id).map((f, i) => <div key={i}><span className="chip pendiente">incluye {fmtFecha(nocheDe(f.entrada) + 'T12:00:00')} (mes anterior)</span></div>)}</td><td className="n">{fmtNum(l.horas, 2)}</td><td className="n">{fmtNum(l.sesiones, 1)}</td><td className="n">{fmtEur(l.importe)}</td><td className="n">{Number(l.plus_festivo) ? fmtEur(l.plus_festivo) : ''}</td>
              <td className="n"><input type="number" step="0.01" defaultValue={l.extras} onBlur={(e) => Number(e.target.value) !== Number(l.extras) && extras(l, e.target.value)} style={{ width: 100, textAlign: 'right' }} /></td><td className="n">{fmtEur(l.total)}</td></tr>)}</tbody></table>}
        </div>))}
    </div>
  )
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const mesDeTexto = (t) => { const m = (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().match(/([a-z]+)\s+(\d{4})/); const k = m ? MESES.indexOf(m[1]) : -1; return k >= 0 ? `${m[2]}-${String(k + 1).padStart(2, '0')}` : null }

function SubirNominas() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [items, setItems] = useState([]) // {nombre, origen, blob, trabajador_id}
  const [msg, setMsg] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false)
  const { data: trab } = useCarga(() => q(supabase.from('trabajadores').select('id,nombre,apellidos,email,activo').order('nombre')), [])
  const { data: docs, recargar } = useCarga(() => q(supabase.from('nominas_docs').select('*').eq('mes', mes + '-01').order('created_at')), [mes])
  async function elegir(files) {
    setErr(null); setMsg('Leyendo los PDF…'); const out = []
    try {
      for (const f of files) {
        const buf = new Uint8Array(await f.arrayBuffer())
        const pags = await leerPaginas(buf)
        const quien = nominasPorPagina(pags)
        const mesPdf = pags.map((fl) => fl.map((r) => r.items.map((x) => x.s).join(' ')).join(' ')).join(' ').match(/Del\s+0?1\s+de\s+(\d{1,2})\s+al\s+\d+\s+de\s+\d+\s+de\s+(\d{4})/)
        if (mesPdf) setMes(`${mesPdf[2]}-${mesPdf[1].padStart(2, '0')}`)
        if (quien.some(Boolean)) {
          // Agrupar páginas seguidas de la misma persona
          const grupos = []
          quien.forEach((w, k) => {
            const clave = w ? (w.dni || w.apellidos + w.nombre) : null
            const g = grupos[grupos.length - 1]
            if (g && (clave === null || g.clave === clave)) g.paginas.push(k); else grupos.push({ clave, w, paginas: [k] })
          })
          const blobs = await separarPaginas(buf, grupos)
          grupos.forEach((g, k) => { const nom = g.w ? `${g.w.nombre} ${g.w.apellidos}` : f.name; out.push({ nombre: nom, origen: `${f.name} · pág. ${g.paginas.map((x) => x + 1).join(',')}`, blob: blobs[k], trabajador_id: buscarTrabajador(trab || [], nom)?.id || '' }) })
        } else {
          out.push({ nombre: f.name.replace(/\.pdf$/i, ''), origen: f.name, blob: f, trabajador_id: buscarTrabajador(trab || [], f.name.replace(/[_-]/g, ' '))?.id || '' })
        }
      }
      setItems(out); setMsg(null)
    } catch (e) { setErr('No he podido leer el PDF: ' + e.message); setMsg(null) }
  }
  async function guardar() {
    setErr(null); setMsg(null); setBusy(true)
    let ok = 0; const fallos = []
    for (const it of items) {
      if (!it.trabajador_id) { fallos.push(it.nombre + ' (sin trabajador)'); continue }
      const path = `${it.trabajador_id}/${mes}-${Date.now()}-${ok}.pdf`
      const { error } = await supabase.storage.from('nominas').upload(path, it.blob, { contentType: 'application/pdf' })
      if (error) { fallos.push(it.nombre + ': ' + error.message); continue }
      await q(supabase.from('nominas_docs').insert({ trabajador_id: Number(it.trabajador_id), mes: mes + '-01', archivo: path }))
      ok++
    }
    setMsg(`${ok} nóminas guardadas. Cada persona ya la ve en la app. Cuando quieras, pulsa “Enviar a trabajadores” para mandárselas por email.`)
    if (fallos.length) setErr(fallos.join(' · '))
    setItems([]); recargar(); setBusy(false)
  }
  async function enviar(lista) {
    setErr(null); setBusy(true); let n = 0; const fallos = []
    for (const d of lista) {
      setMsg(`Enviando ${n + 1} de ${lista.length}…`)
      const { data, error } = await supabase.functions.invoke('enviar-nomina', { body: { doc_id: d.id } })
      if (error || data?.error) fallos.push(nombreCompleto(tm[d.trabajador_id]) + ': ' + (data?.error || error.message)); else n++
    }
    setMsg(`${n} nóminas enviadas por email.`); if (fallos.length) setErr(fallos.join(' · '))
    recargar(); setBusy(false)
  }
  async function borrar(d) {
    if (!confirm('¿Quitar esta nómina?')) return
    await supabase.storage.from('nominas').remove([d.archivo]); await q(supabase.from('nominas_docs').delete().eq('id', d.id)); recargar()
  }
  const tm = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  const pendientes = (docs || []).filter((d) => !d.enviado_en && tm[d.trabajador_id]?.email)
  return (
    <>
      <div className="card">
        <h3>1. Adjuntar nóminas</h3>
        <p className="mut">Sube el PDF de la gestoría con todas las nóminas (o varios PDF sueltos). La app lo separa sola y asigna cada nómina a su trabajador. Revisa la lista y guarda.</p>
        <div className="fila"><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }} /><input type="file" accept="application/pdf" multiple onChange={(e) => elegir([...e.target.files])} style={{ width: 'auto' }} /></div>
        {items.length > 0 && <>
          <table className="tabla" style={{ marginTop: '.8rem' }}><thead><tr><th>En el PDF</th><th>Trabajador en la app</th></tr></thead><tbody>{items.map((it, i) => <tr key={i}><td><strong>{it.nombre}</strong><div className="mut">{it.origen}</div></td><td>
            <select value={it.trabajador_id} onChange={(e) => setItems(items.map((x, j) => (j === i ? { ...x, trabajador_id: e.target.value } : x)))} style={{ borderColor: it.trabajador_id ? undefined : 'var(--rojo)' }}><option value="">— elegir —</option>{trab?.filter((t) => t.activo || t.id === Number(it.trabajador_id)).map((t) => <option key={t.id} value={t.id}>{nombreCompleto(t)}</option>)}</select></td></tr>)}</tbody></table>
          <div className="fila" style={{ marginTop: '.8rem' }}><button className="btn" disabled={busy} onClick={guardar}>Guardar {items.length} nóminas de {mesLargo(mes + '-01')}</button></div>
        </>}
        {msg && <div className="okmsg">{msg}</div>}<Error msg={err} />
      </div>
      <div className="card scroll">
        <div className="fila entre"><h3 style={{ margin: 0 }}>2. Nóminas de {mesLargo(mes + '-01')}</h3>
          {pendientes.length > 0 && <button className="btn" disabled={busy} onClick={() => { if (confirm(`¿Enviar ${pendientes.length} nóminas por email, cada una a su trabajador?`)) enviar(pendientes) }}>📧 Enviar a trabajadores ({pendientes.length})</button>}</div>
        {docs?.length === 0 && <p className="mut">Ninguna adjuntada.</p>}
        <table className="tabla"><tbody>{docs?.map((d) => <tr key={d.id}><td>{nombreCompleto(tm[d.trabajador_id])}</td><td className="mut">{tm[d.trabajador_id]?.email || 'sin email: solo la verá en la app'}</td><td>{d.enviado_en ? <span className="chip entregado">enviada</span> : <span className="chip pendiente">no enviada</span>}</td>
          <td><div className="fila"><button className="btn sec peq" onClick={() => abrirPdf(d.archivo)}>Ver</button>{tm[d.trabajador_id]?.email && <button className="btn sec peq" disabled={busy} onClick={() => enviar([d])}>{d.enviado_en ? 'Reenviar' : 'Enviar'}</button>}<button className="btn sec peq" onClick={() => borrar(d)}>✕</button></div></td></tr>)}</tbody></table>
      </div>
    </>
  )
}

function ResumenGestoria() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [prev, setPrev] = useState(null)
  const [msg, setMsg] = useState(null); const [err, setErr] = useState(null)
  const { data: trab } = useCarga(() => q(supabase.from('trabajadores').select('id,nombre,apellidos,activo').order('nombre')), [])
  const { data: guardado, recargar } = useCarga(() => q(supabase.from('nominas_resumen').select('*').eq('mes', mes + '-01').maybeSingle()), [mes])
  const tm = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  async function elegir(f) {
    setErr(null); setMsg(null)
    try {
      const r = leerResumen(await leerPaginas(new Uint8Array(await f.arrayBuffer())))
      if (!r.empleados.length) throw new Error('no parece un resumen de nóminas')
      const m = mesDeTexto(r.mesTxt); if (m) setMes(m)
      setPrev({ ...r, empleados: r.empleados.map((e) => ({ ...e, trabajador_id: buscarTrabajador(trab || [], e.nombre)?.id || '' })) })
    } catch (e) { setErr('No he podido leer el resumen: ' + e.message) }
  }
  async function guardar() {
    try {
      const t = prev.total
      await q(supabase.from('nominas_resumen').upsert({ mes: mes + '-01', empresa: 'Gestoría', devengos: t.devengos, liquido: t.liquido, ss_empresa: t.ss_empresa, acc_empresa: t.acc_empresa, total_coste_ss: t.total_coste_ss, coste_total: t.coste_total,
        lineas: prev.empleados.map((e) => ({ ...e, trabajador_id: e.trabajador_id ? Number(e.trabajador_id) : null })) }, { onConflict: 'mes' }))
      setPrev(null); setMsg('Resumen guardado. Ya cuenta en % Gasto de personal.'); recargar()
    } catch (e) { setErr(e.message) }
  }
  const ver = prev || (guardado && { total: guardado, empleados: guardado.lineas })
  return (
    <div className="card scroll">
      <h3>Resumen de nóminas de la gestoría</h3>
      <p className="mut">Sube el “Resumen de nómina contable y de costes”. Con él se calcula el coste de personal del mes (sueldos + Seguridad Social de empresa).</p>
      <div className="fila"><input type="month" value={mes} onChange={(e) => { setMes(e.target.value); setPrev(null) }} style={{ width: 'auto' }} /><input type="file" accept="application/pdf" onChange={(e) => e.target.files[0] && elegir(e.target.files[0])} style={{ width: 'auto' }} /></div>
      {msg && <div className="okmsg">{msg}</div>}<Error msg={err} />
      {ver && <>
        <div className="grid g4" style={{ marginTop: '1rem' }}>
          <Kpi label="Coste total empresa" value={fmtEur(ver.total.coste_total)} sub={mesLargo(mes + '-01')} />
          <Kpi label="Bruto (devengos)" value={fmtEur(ver.total.devengos)} />
          <Kpi label="Líquido a pagar" value={fmtEur(ver.total.liquido)} />
          <Kpi label="S.S. empresa" value={fmtEur(Number(ver.total.ss_empresa) + Number(ver.total.acc_empresa))} />
        </div>
        <table className="tabla"><thead><tr><th>Trabajador (gestoría)</th><th>En la app</th><th className="n">Bruto</th><th className="n">Líquido</th><th className="n">Coste empresa</th></tr></thead>
          <tbody>{ver.empleados.map((e, i) => <tr key={i}><td>{e.nombre}<div className="mut">{e.codigo}</div></td>
            <td>{prev ? <select value={e.trabajador_id} onChange={(ev) => setPrev({ ...prev, empleados: prev.empleados.map((x, j) => (j === i ? { ...x, trabajador_id: ev.target.value } : x)) })}><option value="">— no está en la app —</option>{trab?.map((t) => <option key={t.id} value={t.id}>{nombreCompleto(t)}{t.activo ? '' : ' (baja)'}</option>)}</select> : (nombreCompleto(tm[e.trabajador_id]) || <span className="mut">—</span>)}</td>
            <td className="n">{fmtEur(e.devengos)}</td><td className="n">{fmtEur(e.liquido)}</td><td className="n"><strong>{fmtEur(e.coste_total)}</strong></td></tr>)}</tbody></table>
        {prev && <div className="fila" style={{ marginTop: '.8rem' }}><button className="btn" onClick={guardar}>Guardar como coste de personal de {mesLargo(mes + '-01')}</button>{guardado && <span className="mut">Sustituye al resumen que ya había de este mes.</span>}</div>}
      </>}
    </div>
  )
}

export default function Nominas() {
  const { es } = useApp()
  const [tab, setTab] = useState(es.admin ? 'curso' : 'mias')
  const tabs = es.admin ? [['curso', 'Mes en curso'], ['cerrados', 'Meses cerrados'], ['pdf', 'Nóminas PDF'], ['resumen', 'Resumen gestoría'], ['mias', 'Las mías']] : [['mias', 'Mis nóminas']]
  return (
    <>
      <h1>Nóminas</h1>
      {tabs.length > 1 && <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>}
      {tab === 'curso' && <MesEnCurso />}{tab === 'cerrados' && <Cerrados />}{tab === 'pdf' && <SubirNominas />}{tab === 'resumen' && <ResumenGestoria />}{tab === 'mias' && <MisNominas />}
    </>
  )
}
