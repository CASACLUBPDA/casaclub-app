import { supabase } from './supabase'

export const ZONAS_PEDIDO = ['Barra 1', 'Barra 2', 'VIP', 'Barra VIP terraza', 'Barra terraza', "Barra Tiffany's"]
// Categorías (zonas) y las posiciones que hay dentro de cada una
export const CATEGORIAS = {
  Seguridad: ['Jefe de seguridad', 'Vigilante de seguridad', 'Controlador de accesos', 'Auxiliar de seguridad'],
  Limpieza: ['Limpieza interna', 'Limpieza externa'],
  Office: ['Jefe de office', 'Office', 'Lavavasos'],
  'Barra 1': ['Jefe de barra', 'Camarero'],
  'Barra 2': ['Jefe de barra', 'Camarero'],
  "Barra Tiffany's": ['Jefe de barra', 'Camarero'],
  'Barra terraza': ['Jefe de barra', 'Camarero'],
  VIP: ['VIP manager', 'Hostess', 'Jefe de barra', 'Camarero'],
  'Barra VIP terraza': ['Jefe de barra', 'Camarero', 'Hostess'],
  Taquilla: ['Taquilla'],
  Guardarropa: ['Guardarropa'],
  Dirección: ['Directora', 'Subdirector/a'],
  'Relaciones públicas': ['Relaciones públicas interno'],
  Frankfurt: ['Cocina'],
  DJ: ['DJ sala principal', "DJ sala Tiffany's"],
}
export const POSICIONES = Object.entries(CATEGORIAS).map(([g, p]) => ({ g, p }))
// Posición habitual a partir del puesto de la ficha
export function posicionDe(t) {
  const x = (t?.puesto || '').toLowerCase()
  if (/subdirect/.test(x)) return 'Subdirector/a'
  if (/director/.test(x)) return 'Directora'
  if (/relaciones|rrpp/.test(x)) return 'Relaciones públicas interno'
  if (/cociner|frankfurt/.test(x)) return 'Cocina'
  if (/dj sala principal/.test(x)) return 'DJ sala principal'
  if (/dj.*tiffany/.test(x)) return "DJ sala Tiffany's"
  if (/vip manager/.test(x)) return 'VIP manager'
  if (/host/.test(x)) return 'Hostess'
  if (/jefe de puerta|jefe de seguridad/.test(x)) return 'Jefe de seguridad'
  if (/vigilante/.test(x)) return 'Vigilante de seguridad'
  if (/control/.test(x)) return 'Controlador de accesos'
  if (/auxiliar|puerta vip/.test(x)) return 'Auxiliar de seguridad'
  if (/limpieza/.test(x)) return t?.rol === 'externo' ? 'Limpieza externa' : 'Limpieza interna'
  if (/taquill/.test(x)) return 'Taquilla'
  if (/guardarrop/.test(x)) return 'Guardarropa'
  if (/jef[ea] (de )?barra/.test(x)) return 'Jefe de barra'
  if (/jefe office|jefe de office/.test(x)) return 'Jefe de office'
  if (/lavavasos|lava vasos/.test(x)) return 'Lavavasos'
  if (/office|bodeg/.test(x)) return 'Office'
  if (/camarer|cambrer/.test(x)) return 'Camarero'
  return ''
}
// Seguridad interna (nómina) o externa (factura)
export const esSeguridad = (pos) => /seguridad|vigilante|controlador/i.test(pos || '')
export const etiquetaPosicion = (pos, t) => (pos ? pos + (esSeguridad(pos) ? (t?.rol === 'externo' ? ' · externa' : ' · interna') : '') : '')

export const ZONAS = [...Object.keys(CATEGORIAS), 'Shisha']
export const PUNTOS_VENTA = ['Taquilla', 'Barra 1', 'Barra 2', 'Barra terraza', "Barra Tiffany's", 'VIP', 'Barra VIP terraza', 'Frankfurts', 'Shisha', 'Guardarropa', 'Online']
export const ROLES = { directora: 'Dirección: acceso total', encargado: 'Encargado/a: personal, horarios, pedidos, proveedores, VIP', trabajador: 'Trabajador/a: lo suyo + horarios de todos', externo: 'Externo: fichaje y horarios' }
export const TIPOS_AUSENCIA = { baja_medica: 'Baja médica', justificante_medico: 'Justificante médico', ausencia: 'Solicitud de ausencia' }
export const TIPO_PAGO = { hora: 'Por hora', sesion: 'Por sesión', mensual: 'Mensual fijo' }

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 })
export const fmtEur = (n) => eur.format(Number(n) || 0)
export const fmtNum = (n, d = 2) => (Number(n) || 0).toLocaleString('es-ES', { maximumFractionDigits: d })
export const fmtPct = (n) => (isFinite(n) ? (n * 100).toLocaleString('es-ES', { maximumFractionDigits: 1 }) + ' %' : '—')
export const fmtFecha = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) =>
  d ? new Date(typeof d === 'string' && d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString('es-ES', opts) : ''
export const fmtHora = (d) => (d ? new Date(d).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }) : '')
export const hoyISO = () => isoDate(new Date())
export function isoDate(d) {
  const z = new Date(d); z.setMinutes(z.getMinutes() - z.getTimezoneOffset()); return z.toISOString().slice(0, 10)
}
export const inicioMes = (d = new Date()) => isoDate(new Date(d.getFullYear(), d.getMonth(), 1))
export const finMes = (d = new Date()) => isoDate(new Date(d.getFullYear(), d.getMonth() + 1, 0))
export function lunesDe(d) { const x = new Date(d); const day = (x.getDay() + 6) % 7; x.setDate(x.getDate() - day); return isoDate(x) }
export function horasEntre(a, b) { if (!a || !b) return 0; return (new Date(b) - new Date(a)) / 3600000 }
export const nombreCompleto = (t) => (t ? [t.nombre, t.apellidos].filter(Boolean).join(' ') : '')
export const mesLargo = (iso) => { const t = fmtFecha(iso, { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1) }

// importe de una línea de cierre: si no se apuntó efectivo/visas, usamos lo que marca el sistema
export const importeLinea = (l) => (Number(l.total) > 0 ? Number(l.total) : Number(l.sistema) || 0)

// coste de un fichaje según la tarifa del trabajador
export function costeFichaje(f, t) {
  if (!t) return 0
  if (t.tipo_pago === 'hora') return horasEntre(f.entrada, f.salida) * Number(t.precio)
  if (t.tipo_pago === 'sesion') return Number(f.sesiones || 1) * Number(t.precio)
  return 0
}

// Noche a la que pertenece un turno (hasta las 10:00 cuenta la noche anterior), en hora de Madrid
export function nocheDe(ts) {
  const d = new Date(new Date(ts).getTime() - 10 * 3600e3)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(d)
}

// Plus de festivo de un fichaje. fest = { dias: {fecha: festivo}, tarifas: {'fecha|trabajador': tarifa} }
export function plusFestivo(f, t, fest) {
  if (!t || !f) return 0
  if (f.plus_manual !== null && f.plus_manual !== undefined) return Number(f.plus_manual)
  if (!f.salida || !fest) return 0
  const fecha = nocheDe(f.entrada), dia = fest.dias[fecha]
  if (!dia) return 0
  const r = fest.tarifas[fecha + '|' + t.id] || dia
  if (r.tipo === 'fijo') return Number(r.valor)
  return Math.round((Number(r.valor) - 1) * costeFichaje(f, t) * 100) / 100
}

export async function cargarFestivos() {
  const [d, ta] = await Promise.all([supabase.from('festivos').select('*'), supabase.from('festivo_tarifas').select('*')])
  return { dias: Object.fromEntries((d.data || []).map((x) => [x.fecha, x])), tarifas: Object.fromEntries((ta.data || []).map((x) => [x.fecha + '|' + x.trabajador_id, x])) }
}

export const fmtTarifa = (r) => (!r ? 'Normal' : r.tipo === 'fijo' ? '+' + Number(r.valor).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }) : Number(r.valor) === 1 ? 'Normal' : '×' + Number(r.valor).toLocaleString('es-ES'))

// Horario de un turno: si no tiene hora de salida, es "hasta fin de sesión"
export const horaTurno = (h, corto = false) => `${h?.hora_inicio?.slice(0, 5) || '?'}–${h?.hora_fin ? h.hora_fin.slice(0, 5) : (corto ? 'fin' : 'fin de sesión')}`

export async function q(promise) {
  const { data, error } = await promise
  if (error) { console.error(error); throw new Error(traducirError(error.message)) }
  return data
}
export function traducirError(m) {
  if (/Invalid login credentials/i.test(m)) return 'Email o contraseña incorrectos'
  if (/Email not confirmed/i.test(m)) return 'Tienes que confirmar tu email (revisa tu correo)'
  if (/row-level security/i.test(m)) return 'No tienes permiso para hacer esto'
  if (/rate limit/i.test(m)) return 'Demasiados intentos, espera unos minutos'
  return m
}
export { supabase }

export const cap = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)
