# Casa Club · App del equipo

App interna de Casa Club (Platja d'Aro): fichaje, horarios, facturación por punto de venta, % de gasto de personal, nóminas (contador mensual, cierre y PDFs), pedidos al office por barra, tablón, programación, reservas VIP con mapa y promotores.

- **Web**: React + Vite, publicada gratis en GitHub Pages (se publica sola al subir cambios a `main`).
- **Datos y usuarios**: Supabase (proyecto `casa-club`). Los permisos están en la base de datos (RLS): la directora ve todo; el personal solo lo suyo.
- `supabase/migrations`: estructura de la base de datos. `supabase/functions`: crear accesos y enviar nóminas por email.

Para trabajar en local: `npm install` y `npm run dev`.
