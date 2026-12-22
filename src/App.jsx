import { useEffect, useState } from 'react'
import { HashRouter, Routes, Route, NavLink, Navigate, useLocation } from 'react-router-dom'
import { supabase } from './supabase'
import { AppCtx, Cargando } from './ui'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import Fichaje from './pages/Fichaje'
import Horarios from './pages/Horarios'
import Anuncios from './pages/Anuncios'
import Programacion from './pages/Programacion'
import Pedidos from './pages/Pedidos'
import Nominas from './pages/Nominas'
import Reservas from './pages/Reservas'
import Puerta from './pages/Puerta'
import Facturacion from './pages/Facturacion'
import GastoPersonal from './pages/GastoPersonal'
import Personal from './pages/Personal'
import Promotores from './pages/Promotores'
import Proveedores from './pages/Proveedores'
import Perfil from './pages/Perfil'
import Avisos from './pages/Avisos'
import Festivos from './pages/Festivos'
import Recuento from './pages/Recuento'
import Ausencias from './pages/Ausencias'

const MENU = [
  { to: '/', label: 'Inicio', i: '🏠', ver: () => true },
  { to: '/fichaje', label: 'Fichaje', i: '⏱️', ver: () => true },
  { to: '/horarios', label: 'Horarios', i: '📅', ver: () => true },
  { to: '/ausencias', label: 'Bajas y ausencias', i: '🩺', ver: (m) => m.rol !== 'externo' || m.acceso_gestoria },
  { to: '/anuncios', label: 'Tablón', i: '📌', ver: () => true },
  { to: '/programacion', label: 'Programación', i: '🎉', ver: () => true },
  { to: '/pedidos', label: 'Pedidos office', i: '📦', ver: (m) => m.rol !== 'externo' },
  { to: '/recuento', label: 'Recuento de stock', i: '📋', ver: (m) => m.rol === 'directora' || m.hace_recuento },
  { to: '/nominas', label: 'Nóminas', i: '💶', ver: (m) => m.rol !== 'externo' },
  { to: '/puerta', label: 'Puerta VIP', i: '🚪', ver: () => true },
  { to: '/reservas', label: 'Reservas VIP', i: '🍾', ver: (m) => m.acceso_vip || ['directora', 'encargado'].includes(m.rol) },
  { sep: 'Dirección', ver: (m) => ['directora', 'encargado'].includes(m.rol) || m.gestion_vip },
  { to: '/facturacion', label: 'Facturación', i: '📊', ver: (m) => m.rol === 'directora' },
  { to: '/gasto-personal', label: '% Gasto personal', i: '📉', ver: (m) => m.rol === 'directora' },
  { to: '/festivos', label: 'Festivos y pluses', i: '🎆', ver: (m) => m.rol === 'directora' || m.edita_fichajes },
  { to: '/personal', label: 'Personal', i: '👥', ver: (m) => ['directora', 'encargado'].includes(m.rol) },
  { to: '/proveedores', label: 'Proveedores', i: '🚚', ver: (m) => ['directora', 'encargado'].includes(m.rol) },
  { to: '/promotores', label: 'Promotores', i: '📣', ver: (m) => m.rol === 'directora' || m.gestion_vip },
  { to: '/avisos', label: 'Avisos', i: '🔔', ver: (m) => m.rol === 'directora' },
]
const BNAV = ['/', '/fichaje', '/horarios', '/pedidos', '/nominas']

function Layout({ me, children }) {
  const [abierto, setAbierto] = useState(false)
  const loc = useLocation()
  useEffect(() => setAbierto(false), [loc.pathname])
  const items = MENU.filter((x) => x.ver(me))
  const links = (cls) => items.map((x, i) => x.sep
    ? <div key={i} className="sep">{x.sep}</div>
    : <NavLink key={x.to} to={x.to} end className={({ isActive }) => (isActive ? 'activo ' : '') + (cls || '')}><span>{x.i}</span>{x.label}</NavLink>)
  return (
    <>
      <div className="topbar">
        <img src="./logo.svg" alt="Casa Club" />
        <button className="btn sec peq" style={{ color: '#fff', borderColor: '#fff' }} onClick={() => setAbierto(true)}>Menú</button>
      </div>
      {abierto && (
        <div className="menu-movil">
          <div className="fila entre"><strong style={{ color: '#fff' }}>{me.nombre}</strong><button className="btn sec peq" style={{ color: '#fff', borderColor: '#fff' }} onClick={() => setAbierto(false)}>Cerrar</button></div>
          {links()}
          <NavLink to="/perfil">👤 Mi perfil</NavLink>
          <a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut() }}>🚪 Salir</a>
        </div>
      )}
      <div className="layout">
        <nav className="side">
          <img src="./logo.svg" alt="Casa Club" />
          {links()}
          <div className="sep">Cuenta</div>
          <NavLink to="/perfil">👤 {me.nombre}</NavLink>
          <a href="#" onClick={(e) => { e.preventDefault(); supabase.auth.signOut() }}>🚪 Salir</a>
        </nav>
        <main className="main">{children}</main>
      </div>
      <nav className="bnav">
        {items.filter((x) => BNAV.includes(x.to)).map((x) => (
          <NavLink key={x.to} to={x.to} end className={({ isActive }) => (isActive ? 'activo' : '')}><span className="i">{x.i}</span>{x.label.split(' ')[0]}</NavLink>
        ))}
      </nav>
    </>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)
  const [me, setMe] = useState(undefined)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  const cargarMe = async () => {
    await supabase.rpc('vincular_cuenta')
    const { data } = await supabase.from('trabajadores').select('*').eq('user_id', session.user.id).maybeSingle()
    setMe(data || null)
  }
  useEffect(() => { if (session) cargarMe(); else setMe(undefined) // eslint-disable-next-line
  }, [session?.user?.id])

  if (session === undefined) return <Cargando />
  if (!session) return <Login />
  if (me === undefined) return <Cargando />
  if (me === null) return (
    <div className="login card">
      <img src="./logo.svg" alt="Casa Club" style={{ width: 200, display: 'block', margin: '0 auto 1rem' }} />
      <h2>Cuenta sin vincular</h2>
      <p>Has entrado como <strong>{session.user.email}</strong>, pero ese email no está en la lista de personal de Casa Club (o tu ficha está desactivada).</p>
      <p className="mut">Pide a dirección que añada este email a tu ficha y vuelve a entrar.</p>
      <button className="btn" onClick={() => supabase.auth.signOut()}>Salir</button>
    </div>
  )
  const es = { admin: me.rol === 'directora', gestoria: !!me.acceso_gestoria, gestor: ['directora', 'encargado'].includes(me.rol), vip: me.acceso_vip || ['directora', 'encargado'].includes(me.rol), vipManager: me.rol === 'directora' || !!me.gestion_vip, editaFichajes: !!me.edita_fichajes }
  return (
    <AppCtx.Provider value={{ me, es, recargarMe: cargarMe }}>
      <HashRouter>
        <Layout me={me}>
          <Routes>
            <Route path="/" element={<Inicio />} />
            <Route path="/fichaje" element={<Fichaje />} />
            <Route path="/horarios" element={<Horarios />} />
            {(me.rol !== 'externo' || es.gestoria) && <Route path="/ausencias" element={<Ausencias />} />}
            <Route path="/anuncios" element={<Anuncios />} />
            <Route path="/programacion" element={<Programacion />} />
            {me.rol !== 'externo' && <Route path="/pedidos" element={<Pedidos />} />}
            {me.rol !== 'externo' && <Route path="/nominas" element={<Nominas />} />}
            <Route path="/puerta" element={<Puerta />} />
            {es.vip && <Route path="/reservas" element={<Reservas />} />}
            {es.admin && <Route path="/facturacion" element={<Facturacion />} />}
            {es.admin && <Route path="/gasto-personal" element={<GastoPersonal />} />}
            {es.gestor && <Route path="/personal" element={<Personal />} />}
            {es.gestor && <Route path="/proveedores" element={<Proveedores />} />}
            {es.vipManager && <Route path="/promotores" element={<Promotores />} />}
            {es.admin && <Route path="/avisos" element={<Avisos />} />}
            {(es.admin || es.editaFichajes) && <Route path="/festivos" element={<Festivos />} />}
            {(es.admin || me.hace_recuento) && <Route path="/recuento" element={<Recuento />} />}
            <Route path="/perfil" element={<Perfil />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </Layout>
      </HashRouter>
    </AppCtx.Provider>
  )
}
