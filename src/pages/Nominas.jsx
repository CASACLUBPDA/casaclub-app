import { useState } from 'react'
import { supabase } from '../supabase'
import { useApp, useCarga, Error, Vacio, Kpi } from '../ui'
import { fmtEur, fmtNum, mesLargo, q, horasEntre, costeFichaje, nombreCompleto, TIPO_PAGO, inicioMes } from '../lib'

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

function MesEnCurso() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [msg, setMsg] = useState(null); const [err, setErr] = useState(null)
  const { data, recargar } = useCarga(async () => {
    const [trab, fich] = await Promise.all([
      q(supabase.from('trabajadores').select('*').eq('activo', true).neq('rol', 'externo').order('nombre')),
      q(supabase.from('fichajes').select('*').is('periodo_id', null).not('salida', 'is', null)),
    ])
    const filas = trab.map((t) => {
      const fs = fich.filter((f) => f.trabajador_id === t.id)
      const horas = fs.reduce((s, f) => s + horasEntre(f.entrada, f.salida), 0)
      const ses = fs.reduce((s, f) => s + Number(f.sesiones), 0)
      const imp = t.tipo_pago === 'mensual' ? Number(t.precio) : fs.reduce((s, f) => s + costeFichaje(f, t), 0)
      return { t, n: fs.length, horas, ses, imp }
    }).filter((r) => r.n > 0 || (r.t.tipo_pago === 'mensual' && r.t.precio > 0))
    return filas
  }, [])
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
        <h3>Contador actual (desde el último cierre)</h3>
        {data?.length === 0 ? <Vacio>Nadie ha fichado desde el último cierre.</Vacio> :
          <table className="tabla"><thead><tr><th>Trabajador</th><th>Zona</th><th>Tarifa</th><th className="n">Turnos</th><th className="n">Horas</th><th className="n">Sesiones</th><th className="n">Importe</th></tr></thead>
            <tbody>{data?.map((r) => <tr key={r.t.id}><td>{nombreCompleto(r.t)}</td><td>{r.t.zona}</td><td>{fmtEur(r.t.precio)} <span className="mut">{TIPO_PAGO[r.t.tipo_pago]}</span></td><td className="n">{r.n}</td><td className="n">{fmtNum(r.horas, 2)}</td><td className="n">{r.t.tipo_pago === 'sesion' ? fmtNum(r.ses, 1) : ''}</td><td className="n">{fmtEur(r.imp)}</td></tr>)}
              <tr className="tot"><td colSpan={6}>Total</td><td className="n">{fmtEur(total)}</td></tr></tbody></table>}
      </div>
    </>
  )
}

function Cerrados() {
  const [abierto, setAbierto] = useState(null)
  const { data: periodos } = useCarga(() => q(supabase.from('periodos_nomina').select('*, nomina_lineas(total)').order('mes', { ascending: false })), [])
  const { data: lineas, recargar } = useCarga(() => abierto ? q(supabase.from('nomina_lineas').select('*').eq('periodo_id', abierto).order('nombre')) : Promise.resolve(null), [abierto])
  async function extras(l, v) { await q(supabase.from('nomina_lineas').update({ extras: Number(v) || 0 }).eq('id', l.id)); recargar() }
  return (
    <div className="card scroll">
      <h3>Meses cerrados</h3>
      {periodos?.length === 0 && <Vacio>Aún no hay meses cerrados.</Vacio>}
      {periodos?.map((p) => (
        <div key={p.id}>
          <div className="fila entre" style={{ padding: '.5rem 0', borderBottom: '1px solid var(--linea)', cursor: 'pointer' }} onClick={() => setAbierto(abierto === p.id ? null : p.id)}>
            <strong>{mesLargo(p.mes)}</strong><span>{fmtEur(p.nomina_lineas.reduce((s, l) => s + Number(l.total), 0))} · {p.nomina_lineas.length} personas {abierto === p.id ? '▲' : '▼'}</span></div>
          {abierto === p.id && lineas && <table className="tabla"><thead><tr><th>Nombre</th><th className="n">Horas</th><th className="n">Sesiones</th><th className="n">Importe</th><th className="n">Extras / ajustes</th><th className="n">Total</th></tr></thead>
            <tbody>{lineas.map((l) => <tr key={l.id}><td>{l.nombre}</td><td className="n">{fmtNum(l.horas, 2)}</td><td className="n">{fmtNum(l.sesiones, 1)}</td><td className="n">{fmtEur(l.importe)}</td>
              <td className="n"><input type="number" step="0.01" defaultValue={l.extras} onBlur={(e) => Number(e.target.value) !== Number(l.extras) && extras(l, e.target.value)} style={{ width: 100, textAlign: 'right' }} /></td><td className="n">{fmtEur(l.total)}</td></tr>)}</tbody></table>}
        </div>))}
    </div>
  )
}

function SubirNominas() {
  const [mes, setMes] = useState(inicioMes().slice(0, 7))
  const [ficheros, setFicheros] = useState([])
  const [msg, setMsg] = useState(null); const [err, setErr] = useState(null); const [busy, setBusy] = useState(false)
  const { data: trab } = useCarga(() => q(supabase.from('trabajadores').select('id,nombre,apellidos,email').eq('activo', true).order('nombre')), [])
  const { data: docs, recargar } = useCarga(() => q(supabase.from('nominas_docs').select('*').eq('mes', mes + '-01')), [mes])
  const norm = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  function elegir(files) {
    setFicheros([...files].map((f) => {
      const n = norm(f.name)
      const t = (trab || []).find((t) => t.apellidos && n.includes(norm(t.apellidos.split(' ')[0])) && n.includes(norm(t.nombre.split(' ')[0])))
      return { file: f, trabajador_id: t?.id || '' }
    }))
  }
  async function subir(enviar) {
    setErr(null); setMsg(null); setBusy(true)
    let ok = 0, mails = 0; const fallos = []
    for (const f of ficheros) {
      if (!f.trabajador_id) { fallos.push(f.file.name + ' (sin trabajador)'); continue }
      const path = `${f.trabajador_id}/${mes}-${Date.now()}.pdf`
      const { error } = await supabase.storage.from('nominas').upload(path, f.file, { contentType: 'application/pdf' })
      if (error) { fallos.push(f.file.name + ': ' + error.message); continue }
      const [doc] = await q(supabase.from('nominas_docs').insert({ trabajador_id: Number(f.trabajador_id), mes: mes + '-01', archivo: path }).select())
      ok++
      if (enviar) {
        const { data, error: e2 } = await supabase.functions.invoke('enviar-nomina', { body: { doc_id: doc.id } })
        if (e2 || data?.error) fallos.push(f.file.name + ' (email): ' + (data?.error || e2.message)); else mails++
      }
    }
    setMsg(`${ok} nóminas subidas${enviar ? `, ${mails} enviadas por email` : ''}.`)
    if (fallos.length) setErr(fallos.join(' · '))
    setFicheros([]); recargar(); setBusy(false)
  }
  async function reenviar(d) {
    const { data, error } = await supabase.functions.invoke('enviar-nomina', { body: { doc_id: d.id } })
    if (error || data?.error) setErr(data?.error || error.message); else { setMsg('Email enviado'); recargar() }
  }
  const tm = Object.fromEntries((trab || []).map((t) => [t.id, t]))
  return (
    <>
      <div className="card">
        <h3>Subir nóminas en PDF</h3>
        <p className="mut">Elige el mes y selecciona todos los PDF a la vez. Si el nombre del archivo lleva el nombre y apellido de la persona, se asigna solo; si no, elígela tú.</p>
        <div className="fila"><input type="month" value={mes} onChange={(e) => setMes(e.target.value)} style={{ width: 'auto' }} /><input type="file" accept="application/pdf" multiple onChange={(e) => elegir(e.target.files)} style={{ width: 'auto' }} /></div>
        {ficheros.length > 0 && <>
          <table className="tabla" style={{ marginTop: '.8rem' }}><tbody>{ficheros.map((f, i) => <tr key={i}><td>{f.file.name}</td><td>
            <select value={f.trabajador_id} onChange={(e) => setFicheros(ficheros.map((x, j) => (j === i ? { ...x, trabajador_id: e.target.value } : x)))}><option value="">— elegir —</option>{trab?.map((t) => <option key={t.id} value={t.id}>{nombreCompleto(t)}</option>)}</select></td></tr>)}</tbody></table>
          <div className="fila" style={{ marginTop: '.8rem' }}><button className="btn" disabled={busy} onClick={() => subir(true)}>Subir y enviar por email</button><button className="btn sec" disabled={busy} onClick={() => subir(false)}>Solo subir</button></div>
        </>}
        {msg && <div className="okmsg">{msg}</div>}<Error msg={err} />
      </div>
      <div className="card scroll"><h3>Nóminas de {mesLargo(mes + '-01')}</h3>
        {docs?.length === 0 && <p className="mut">Ninguna subida.</p>}
        <table className="tabla"><tbody>{docs?.map((d) => <tr key={d.id}><td>{nombreCompleto(tm[d.trabajador_id])}</td><td className="mut">{tm[d.trabajador_id]?.email || 'sin email'}</td><td>{d.enviado_en ? <span className="chip entregado">enviada</span> : <span className="chip pendiente">no enviada</span>}</td>
          <td><div className="fila"><button className="btn sec peq" onClick={() => abrirPdf(d.archivo)}>Ver</button><button className="btn sec peq" onClick={() => reenviar(d)}>Enviar email</button></div></td></tr>)}</tbody></table>
      </div>
    </>
  )
}

export default function Nominas() {
  const { es } = useApp()
  const [tab, setTab] = useState(es.admin ? 'curso' : 'mias')
  const tabs = es.admin ? [['curso', 'Mes en curso'], ['cerrados', 'Meses cerrados'], ['pdf', 'Subir nóminas'], ['mias', 'Las mías']] : [['mias', 'Mis nóminas']]
  return (
    <>
      <h1>Nóminas</h1>
      {tabs.length > 1 && <div className="tabs">{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</div>}
      {tab === 'curso' && <MesEnCurso />}{tab === 'cerrados' && <Cerrados />}{tab === 'pdf' && <SubirNominas />}{tab === 'mias' && <MisNominas />}
    </>
  )
}
