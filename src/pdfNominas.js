// Lectura de los PDF de la gestoría (en el navegador, sin enviar nada fuera)
let _pdfjs
async function pdfjs() {
  if (!_pdfjs) {
    _pdfjs = await import('pdfjs-dist')
    const w = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
    _pdfjs.GlobalWorkerOptions.workerSrc = w.default
  }
  return _pdfjs
}

export const normalizar = (s) => (s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-zñ ]/g, ' ').replace(/\s+/g, ' ').trim()
const num = (s) => Number(s.replace(/\./g, '').replace(',', '.'))

// Devuelve por página una lista de filas [{y, items:[{x, xe, s}]}] ordenadas de arriba abajo
export async function leerPaginas(buf) {
  const lib = await pdfjs()
  const doc = await lib.getDocument({ data: buf.slice(0) }).promise
  const paginas = []
  for (let p = 1; p <= doc.numPages; p++) {
    const pg = await doc.getPage(p)
    const tc = await pg.getTextContent()
    const filas = []
    for (const it of tc.items) {
      const s = it.str.trim(); if (!s) continue
      const x = it.transform[4], y = it.transform[5]
      let f = filas.find((r) => Math.abs(r.y - y) < 2.5)
      if (!f) { f = { y, items: [] }; filas.push(f) }
      f.items.push({ x, xe: x + it.width, s })
    }
    filas.sort((a, b) => b.y - a.y); filas.forEach((f) => f.items.sort((a, b) => a.x - b.x))
    paginas.push(filas)
  }
  return paginas
}
const texto = (f) => f.items.map((i) => i.s).join(' ')

// ---- Resumen de nómina contable y de costes (A3 / gestoría) ----
const FILAS = { devengos: 'TOTAL DEVENGOS', liquido: 'TOTAL LÍQUIDO', ss_empresa: 'COSTE S.S. EMPR.', acc_empresa: 'COSTE ACC. EMPR.', total_coste_ss: 'TOTAL COSTE S.S' }
export function leerResumen(paginas) {
  const empleados = []; let total = null; let mesTxt = ''
  for (const filas of paginas) {
    const fEmp = filas.find((f) => f.items[0]?.s.startsWith('Empleado')); if (!fEmp) continue
    const proc = filas.find((f) => f.items[0]?.s.startsWith('Proceso')); if (proc) mesTxt = texto(proc).replace('Proceso', '').trim()
    const cols = fEmp.items.filter((i) => /^\d{5}$/.test(i.s)).map((i) => ({ codigo: i.s, c: (i.x + i.xe) / 2 }))
    const valores = (f) => {
      const out = cols.map(() => 0); let resto = null
      f.items.filter((i) => /^-?[\d.]+,\d\d$/.test(i.s)).forEach((i) => {
        const ce = (i.x + i.xe) / 2
        let best = -1, d = 1e9; cols.forEach((c, k) => { const dd = Math.abs(c.c - ce); if (dd < d) { d = dd; best = k } })
        if (d < 35) out[best] = num(i.s); else resto = num(i.s)
      })
      return { out, resto }
    }
    const fila = (lbl) => filas.find((f) => texto(f).startsWith(lbl))
    const celda = (lbl) => { const f = fila(lbl); if (!f) return cols.map(() => ''); return cols.map((c) => f.items.filter((i) => Math.abs((i.x + i.xe) / 2 - c.c) < 35 && i.s !== lbl.split(' ')[0]).map((i) => i.s).join(' ')) }
    const n1 = celda('Nombre'), a1 = celda('Primer apelli'), a2 = celda('Segundo apell')
    const r = {}; const tot = {}
    for (const [k, lbl] of Object.entries(FILAS)) { const f = fila(lbl); const v = f ? valores(f) : { out: cols.map(() => 0), resto: 0 }; r[k] = v.out; tot[k] = v.resto }
    const fTot = filas.find((f) => /^TOTAL -?[\d.]+,\d\d/.test(texto(f))); const vt = fTot ? valores(fTot) : { out: cols.map(() => 0), resto: 0 }
    r.coste_total = vt.out; tot.coste_total = vt.resto
    cols.forEach((c, k) => empleados.push({ codigo: c.codigo, nombre: [n1[k], a1[k], a2[k]].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(),
      devengos: r.devengos[k], liquido: r.liquido[k], ss_empresa: r.ss_empresa[k], acc_empresa: r.acc_empresa[k], total_coste_ss: r.total_coste_ss[k], coste_total: r.coste_total[k] }))
    total = tot // la última página lleva el TOTAL EMPRESA
  }
  return { mesTxt, empleados, total }
}

// ---- PDF con varias nóminas: una o más páginas por trabajador ----
export function nominasPorPagina(paginas) {
  // Busca la línea siguiente a "TRABAJADOR (nombre)" → "APELLIDOS, NOMBRE   DNI ..."
  return paginas.map((filas) => {
    const i = filas.findIndex((f) => /TRABAJADOR/i.test(texto(f)))
    if (i < 0 || !filas[i + 1]) return null
    const t = texto(filas[i + 1])
    const m = t.match(/^(.+?),\s*([^0-9]+?)\s+([0-9XYZ][0-9]{7}[A-Z])/i)
    return m ? { apellidos: m[1].trim(), nombre: m[2].trim(), dni: m[3] } : { apellidos: t.split(',')[0] || t, nombre: (t.split(',')[1] || '').replace(/[0-9].*$/, '').trim(), dni: '' }
  })
}

export async function separarPaginas(buf, grupos) {
  const { PDFDocument } = await import('pdf-lib')
  const src = await PDFDocument.load(buf.slice(0))
  const out = []
  for (const g of grupos) {
    const d = await PDFDocument.create()
    const pags = await d.copyPages(src, g.paginas)
    pags.forEach((p) => d.addPage(p))
    out.push(new Blob([await d.save()], { type: 'application/pdf' }))
  }
  return out
}

// Busca el trabajador de la app que corresponde a un nombre de la gestoría
export function buscarTrabajador(trab, nombreCompletoGestoria) {
  const g = normalizar(nombreCompletoGestoria).split(' ').filter((w) => w.length > 2)
  let best = null, score = 0
  for (const t of trab) {
    const w = normalizar(`${t.nombre} ${t.apellidos || ''}`).split(' ').filter((x) => x.length > 2)
    const s = w.filter((x) => g.includes(x)).length
    if (s > score || (s === score && s > 0 && t.activo && !best?.activo)) { best = t; score = s }
  }
  return score >= 2 || (score === 1 && g.length <= 2) ? best : null
}
