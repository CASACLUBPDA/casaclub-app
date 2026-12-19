import { Link } from 'react-router-dom'
import { supabase } from '../supabase'
import { useApp, useCarga, Kpi } from '../ui'
import FicharBoton from './FicharBoton'
import { fmtFecha, fmtEur, hoyISO, inicioMes, finMes, q, importeLinea, isoDate } from '../lib'

export default function Inicio() {
  const { me, es } = useApp()
  const hoy = hoyISO()
  const en7 = isoDate(new Date(Date.now() + 7 * 864e5))
  const { data } = useCarga(async () => {
    const [turnos, anuncios, eventos] = await Promise.all([
      q(supabase.from('horarios').select('*').eq('trabajador_id', me.id).gte('fecha', hoy).lte('fecha', en7).order('fecha')),
      q(supabase.from('anuncios').select('*').order('fijado', { ascending: false }).order('created_at', { ascending: false }).limit(3)),
      q(supabase.from('eventos').select('*').gte('fecha', hoy).order('fecha').limit(4)),
    ])
    let extra = null
    if (es.gestor) {
      const [dentro, pedidos] = await Promise.all([
        q(supabase.from('fichajes').select('id', { count: 'exact' }).is('salida', null)),
        q(supabase.from('pedidos').select('id').eq('estado', 'pendiente')),
      ])
      extra = { dentro: dentro.length, pedidos: pedidos.length }
      if (es.admin) {
        const cl = await q(supabase.from('cierres').select('pax, cierre_lineas(total,sistema)').gte('fecha', inicioMes()).lte('fecha', finMes()))
        extra.fact = cl.reduce((s, c) => s + c.cierre_lineas.reduce((a, l) => a + importeLinea(l), 0), 0)
        extra.pax = cl.reduce((s, c) => s + (c.pax || 0), 0)
        extra.noches = cl.length
      }
    }
    return { turnos, anuncios, eventos, extra }
  }, [me.id])

  return (
    <>
      <h1>Hola, {me.nombre.split(' ')[0]} 👋</h1>
      {data?.extra && (
        <div className="grid g4">
          <Kpi label="Fichados ahora" value={data.extra.dentro} />
          <Kpi label="Pedidos pendientes" value={data.extra.pedidos} sub={<Link to="/pedidos">Ver pedidos</Link>} />
          {es.admin && <Kpi label="Facturación del mes" value={fmtEur(data.extra.fact)} sub={`${data.extra.noches} aperturas`} />}
          {es.admin && <Kpi label="Pax del mes" value={data.extra.pax.toLocaleString('es-ES')} />}
        </div>
      )}
      <div className="grid g2">
        <div>
          <FicharBoton />
          <div className="card">
            <h3>Mis próximos turnos</h3>
            {!data ? '…' : data.turnos.length === 0 ? <p className="mut">No tienes turnos en los próximos 7 días.</p> :
              data.turnos.map((t) => <div key={t.id} className="fila entre" style={{ padding: '.35rem 0', borderBottom: '1px solid var(--linea)' }}>
                <strong>{fmtFecha(t.fecha)}</strong><span>{t.hora_inicio?.slice(0, 5)}–{t.hora_fin?.slice(0, 5)} · {t.zona}</span></div>)}
            <p><Link to="/horarios">Ver todos los horarios →</Link></p>
          </div>
        </div>
        <div>
          <div className="card">
            <h3>Tablón</h3>
            {data?.anuncios.map((a) => <div key={a.id} className={'card anuncio' + (a.fijado ? ' fijado' : '')}><strong>{a.titulo}</strong><p style={{ whiteSpace: 'pre-wrap', margin: '.3rem 0' }}>{a.cuerpo}</p><span className="mut">{fmtFecha(a.created_at)}</span></div>)}
            <Link to="/anuncios">Ver tablón →</Link>
          </div>
          <div className="card">
            <h3>Próximas fiestas</h3>
            {data?.eventos.length === 0 && <p className="mut">Nada programado todavía.</p>}
            {data?.eventos.map((e) => <div key={e.id} className="fila entre" style={{ padding: '.35rem 0' }}><strong>{e.nombre}</strong><span className="mut">{fmtFecha(e.fecha)} {e.hora_apertura?.slice(0, 5)}</span></div>)}
            <Link to="/programacion">Ver programación →</Link>
          </div>
        </div>
      </div>
    </>
  )
}
