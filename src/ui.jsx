import { useEffect, useState, useCallback, createContext, useContext } from 'react'

export const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)

export function useCarga(fn, deps = []) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [cargando, setCargando] = useState(true)
  const recargar = useCallback(async () => {
    setCargando(true); setError(null)
    try { setData(await fn()) } catch (e) { setError(e.message) }
    setCargando(false)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  useEffect(() => { recargar() }, [recargar])
  return { data, error, cargando, recargar, setData }
}

export function Modal({ titulo, onClose, children }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [onClose])
  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal">
        <div className="fila entre"><h2>{titulo}</h2><button className="btn sec peq" onClick={onClose}>Cerrar</button></div>
        {children}
      </div>
    </div>
  )
}

export function Error({ msg }) { return msg ? <div className="error">{msg}</div> : null }
export function Cargando() { return <div className="vacio">Cargando…</div> }
export function Vacio({ children }) { return <div className="vacio">{children}</div> }

export function Kpi({ label, value, sub }) {
  return <div className="card kpi"><div className="l">{label}</div><div className="v">{value}</div>{sub && <div className="s">{sub}</div>}</div>
}

export function Campo({ label, children }) { return <div><label>{label}</label>{children}</div> }

// pequeño formulario controlado
export function useForm(inicial) {
  const [v, setV] = useState(inicial)
  const set = (k) => (e) => setV((o) => ({ ...o, [k]: e?.target ? (e.target.type === 'checkbox' ? e.target.checked : e.target.value) : e }))
  return [v, set, setV]
}
