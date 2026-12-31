# LIFE OS

Tu sistema operativo personal: diario, salud mental, metas, finanzas, carrera, físico, archivo de vida y analítica, conectados en una sola base de datos.

> "Tu vida es más que tu productividad."

- **Stack:** Next.js 15 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · componentes estilo shadcn/ui · Recharts · React Hook Form + Zod · date-fns · Sonner · Lucide.
- **Backend:** el **mismo proyecto de Supabase** que usa Segundo Cerebro (Auth, Postgres con RLS, Storage).
- **Hosting:** Vercel (carpeta raíz `life-os/`). Segundo Cerebro sigue en GitHub Pages sin cambios.
- **Idioma:** la interfaz está en inglés (textos fijos, fechas y números en formato en-US; dinero en COP). Lo que tú escribes o importaste (categorías, emociones, notas, nombres) se muestra tal cual, sin traducir.

## Puesta en marcha

### 1. Base de datos (una sola vez)
En **Supabase → SQL Editor → New query**, ejecuta en orden:

1. [`supabase/migrations/20261114000100_life_os_schema.sql`](../supabase/migrations/20261114000100_life_os_schema.sql): crea las tablas de LIFE OS con RLS y el bucket privado `life-os`.
2. [`supabase/migrations/20261114000200_import_segundo_cerebro.sql`](../supabase/migrations/20261114000200_import_segundo_cerebro.sql): crea el importador y la copia automática del Atajo.
3. [`supabase/migrations/20261116000100_study_exams.sql`](../supabase/migrations/20261116000100_study_exams.sql): crea la tabla de simulacros de estudio (sección Entrenamiento → Estudio).
4. [`supabase/migrations/20261117000100_recurring_events.sql`](../supabase/migrations/20261117000100_recurring_events.sql): agrega columnas a `calendar_events` para los eventos que se repiten (diario, semanal, mensual, anual o personalizado). Tus eventos actuales quedan sin repetición.
5. [`supabase/migrations/20261120000100_market.sql`](../supabase/migrations/20261120000100_market.sql): crea las tablas de **Market** (mercados, productos y precios) y las funciones que guardan un mercado completo y unen productos repetidos.
6. [`supabase/migrations/20261120000300_market_tax_rollback.sql`](../supabase/migrations/20261120000300_market_tax_rollback.sql): solo si ya habías ejecutado la migración de impuestos de Market (`20261120000200_market_tax.sql`, retirada); la deshace sin borrar mercados ni precios.
7. [`supabase/migrations/20261229000100_fund_severance.sql`](../supabase/migrations/20261229000100_fund_severance.sql): crea las tablas de **Finances → Employee fund** (cortes mensuales con aportes y créditos vigentes) y **Severance** (cesantías, una vez al año).
8. [`supabase/migrations/20261229000200_transaction_dictionary.sql`](../supabase/migrations/20261229000200_transaction_dictionary.sql): crea el diccionario de transacciones (**Finances → Dictionary**). Los movimientos solo cambian al pulsar *Update*.
9. [`supabase/migrations/20261230000100_fund_payments.sql`](../supabase/migrations/20261230000100_fund_payments.sql): agrega a los movimientos la obligación del crédito del fondo que pagan, para asignarles pagos desde **Finances → Day to day**.
10. [`supabase/migrations/20261230000100_expected_transactions.sql`](../supabase/migrations/20261230000100_expected_transactions.sql): crea las expectativas por mes (**Finances → Expectations**), que Overview compara con los movimientos.
11. [`supabase/migrations/20261230000200_dictionary_merge.sql`](../supabase/migrations/20261230000200_dictionary_merge.sql): permite unir en el diccionario dos descripciones ("Cartera+" y "Cartera"). Requiere la 8.

Ninguna modifica ni borra `registros`, `ajustes` ni el bucket `documentos`; la 4 y la 9 solo agregan columnas, la 11 agrega una columna y actualiza funciones del diccionario, y la 5, la 7, la 8 y la 10 solo agregan tablas y funciones nuevas. Se pueden ejecutar más de una vez.

### 2. Vercel
1. [vercel.com/signup](https://vercel.com/signup) → plan **Hobby** → **Continue with GitHub**.
2. **Add New… → Project → Import** `daivvdiz.github.io`.
3. **Root Directory → Edit → `life-os`**. Framework: Next.js (automático).
4. **Environment Variables** (los mismos valores de `js/config.js`):
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
5. **Deploy**.
6. En Supabase → **Authentication → URL Configuration**, agrega la URL de Vercel en *Site URL* y en *Redirect URLs*.

Nunca pongas la clave `service_role` en Vercel ni en el código: LIFE OS no la necesita.

### 3. Traer tus datos
Entra con el mismo correo y contraseña de Segundo Cerebro → **Ajustes → Importar desde Segundo Cerebro**. Verás una vista previa por categoría antes de copiar.

| Segundo Cerebro | LIFE OS |
| --- | --- |
| `apartamento` + total en `ajustes` | Pasivo "Apartamento" + cada pago como gasto (Vivienda) enlazado |
| `trabajo` con salario | Carrera · cargos y salarios |
| `trabajo` sin salario | Logros del día |
| `skills` | Skills + historial de niveles |
| `fitness` / `gimnasio` (kg) | Entrenamiento de fuerza del día + ejercicio con peso, series y reps |
| `fitness` (tiempo) | Entrenamiento con duración |
| Otras categorías | "Sin clasificar", para decidir después |
| Bucket `documentos` | Se queda donde está; se ve y se usa en Life archive → Documents → Local Documents |

Cada copia guarda `legacy_registro_id`: repetir la importación no duplica nada. Lo que registres después con el **Atajo de iOS** se copia solo (trigger en `registros`); si la copia falla, el registro original se guarda igual.

Si no quieres traer lo pendiente, **Discard now** (junto a *Import now*) lo marca como descartado: el aviso de Overview desaparece y el importador lo salta. Los originales no se borran de Segundo Cerebro.

### 4. Nubes externas (opcional)
Google Drive y OneDrive se ven en **Life archive → Documents**. LIFE OS lee la lista en vivo y **no guarda nada de las nubes en Supabase**: ni archivos, ni nombres, ni permisos. El permiso queda cifrado en una cookie de tu navegador, así que se conecta una vez por dispositivo. El acceso a los archivos es de solo lectura; en Google Drive, además, solo a nombres y carpetas, no al contenido.

**Quién hace qué:** estos pasos los hace **una sola vez quien administra la app**. Identifican a LIFE OS ante Google y Microsoft; no enlazan ninguna cuenta. Después, cada persona pulsa **Connect**, inicia sesión en su propia cuenta y listo. Las conexiones de una persona no las puede usar otra.

En los pasos, `https://TU-APP` es la dirección de LIFE OS en Vercel. Conecta siempre desde esa dirección: Google y Microsoft rechazan las demás.

**Clave de cifrado:** en Vercel → **Settings → Environment Variables**, crea `CLOUD_COOKIE_SECRET` con un texto aleatorio de 32 caracteres o más (por ejemplo, de tu gestor de contraseñas). Si la cambias, hay que volver a conectar.

**Google** (la misma conexión sirve para Drive, Calendar y Gmail):
1. En [console.cloud.google.com](https://console.cloud.google.com), crea un proyecto nuevo.
2. **APIs & Services → Library**: activa **Google Drive API**, **Google Calendar API** y **Gmail API**.
3. **Google Auth Platform → Get started**: en *Audience* elige **External**. No elijas *Personal*: solo serviría para tu cuenta y [no se puede cambiar después](https://support.google.com/cloud/answer/15549945). Completa *Branding*, declara en *Data Access* los permisos `drive.metadata.readonly`, `calendar.readonly`, `calendar.events` y `gmail.readonly`, y luego, en *Audience*, pulsa **Publish app**. En modo *Testing* cada conexión caduca a los 7 días.
4. **Clients → Create client → Web application**. En *Authorized redirect URIs* agrega `https://TU-APP/api/cloud/google/callback`.
5. Copia los valores a Vercel como `GOOGLE_CLIENT_ID` y `GOOGLE_CLIENT_SECRET`.

**OneDrive** (cuentas personales, de trabajo o de estudio):
1. En [entra.microsoft.com](https://entra.microsoft.com) → **App registrations → New registration**. Microsoft exige tener un directorio; si no tienes uno, se crea al abrir una cuenta de Azure, que puede pedir tarjeta.
2. En *Supported account types* elige **Any Entra ID Tenant + Personal Microsoft accounts**. En *Redirect URI* elige **Web** y escribe `https://TU-APP/api/cloud/microsoft/callback`.
3. Copia *Application (client) ID* a Vercel como `MICROSOFT_CLIENT_ID`.
4. **Certificates & secrets → New client secret**: copia el *Value* como `MICROSOFT_CLIENT_SECRET`. Tiene fecha de vencimiento; cuando venza, crea otro.

Después de agregar las variables, haz **Redeploy** en Vercel.

**Google Calendar y Gmail** se conectan en **Settings → Google** (Calendar también desde su propia página):
- Calendar muestra los calendarios que tengas marcados en Google Calendar, leídos al abrir la página. Lo que creas, editas o borras en LIFE OS se copia a tu calendario principal de Google. Los eventos anteriores a la conexión se copian cuando los editas.
- Los eventos que nacieron en Google se editan o borran desde LIFE OS uno por uno. Las series completas, los de varios días y los que tienen otros invitados se cambian en Google.
- Si cambias o borras en Google la copia de un evento de LIFE OS, el calendario muestra lo que diga Google. El registro en Supabase no cambia, así que Overview y Analytics siguen usando el original.
- Gmail solo queda conectado, con permiso de lectura. Aún no se lee ningún correo.

**Para abrirla a más personas:** mientras Google no verifique la app, al conectar aparece un aviso de "app no verificada" y hay un tope de **100 personas en total**, que no se puede reiniciar. Para pasar de ahí, Google pide [verificar los permisos](https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification): página de inicio y política de privacidad en un dominio propio, un video de uso y, por los permisos de Drive y Gmail, una evaluación de seguridad externa cada 12 meses que paga el dueño de la app. En Microsoft, una cuenta de trabajo o estudio puede necesitar el permiso de su administrador. Además, hoy el registro de usuarios nuevos está cerrado en Supabase.

**Desconectar** quita el permiso de ese navegador. Para retirarlo del todo: [cuenta de Google](https://myaccount.google.com/permissions) o [cuenta de Microsoft](https://account.live.com/consent/Manage).

**TeraBox** todavía no se puede conectar: su Open Platform entrega las claves solo después de aprobar una solicitud.

## Desarrollo local
```bash
cd life-os
cp .env.example .env.local   # y completa los valores
npm install
npm run dev                  # http://localhost:3000
npm run typecheck && npm run build
```

## Estructura
```
app/(app)/<módulo>/     Páginas protegidas (sidebar + sesión verificada en servidor)
app/login               Inicio de sesión (registro público cerrado)
app/api/export          Exportación JSON de todos tus datos
components/ui           Primitivas de interfaz (botón, tarjeta, diálogo, confirmación…)
components/<módulo>     Componentes por módulo
lib/<módulo>            Consultas, Server Actions y esquemas Zod
lib/cloud               Conexión con Google y Microsoft (sin guardar nada en Supabase)
lib/google              Google Calendar (lectura, copia de eventos) y Gmail
lib/supabase            Clientes de Supabase (servidor, middleware)
middleware.ts           Redirige a /login si no hay sesión
```

## Estado por fases
- [x] Fase 0: respaldo JSON en Segundo Cerebro
- [x] Fase 1: base, diseño, login, sidebar, esquema completo con RLS, Resumen, Ajustes, importador
- [x] Fase 2: calendario (mes, semana, día, filtros), eventos y entrada diaria (ánimo, energía, estrés, sueño, diario, gratitud, recuerdo, logros, etiquetas, conexiones, adjuntos)
- [x] Fase 3a: salud mental (tendencias, calendario de ánimo, sueño, distribución, promedios, relaciones exploratorias, emociones y factores de estrés, diario emocional, estrategias)
- [x] Fase 3b: archivo de vida (línea de tiempo con búsqueda, galería, categorías, capítulos, un día como hoy, balance de vida histórico y los Documentos de siempre)
- [x] Fase 4: metas (hitos, estados, avance, vínculos con diario, logros y eventos) y hábitos (frecuencias, registro semanal, cumplimiento sin rachas)
- [x] Fase 5a: finanzas (movimientos, categorías, presupuesto mensual, metas de ahorro, activos, deudas con el apartamento importado, patrimonio neto)
- [x] Market: mercados de la canasta familiar (productos, cantidad, precio unitario) y tabla de precios promedio, último precio y cambio por producto
- [x] Finances por frecuencia: menú desplegable con el día a día, el fondo de empleados (mensual) y las cesantías (anual), con aviso cuando toca actualizar
- [x] Diccionario de transacciones: guarda descripción, categoría y medio de pago de lo que se repite, completa los movimientos nuevos y actualiza los anteriores con *Update*
- [x] Expectativas: ingresos, gastos y ahorro esperados por mes y año, comparados con lo real en Overview
- [ ] Fiduciaria (cuota del apartamento) dentro de Finances
- [x] Fase 5b: carrera (cargos y evolución salarial, aplicaciones con entrevistas, skills con historial de nivel, proyectos de portafolio, aprendizaje)
- [x] Fase 6: entrenamiento físico y de estudio (simulacros con puntaje, nivel, preguntas, correctas, incorrectas y tiempo; entrenamientos con ejercicios, progresión por ejercicio, medidas corporales, nutrición opcional, frecuencia, volumen, tipos de actividad y sueño)
- [x] Fase 7: analítica de vida (bienestar, físico, hábitos, metas, finanzas, carrera y actividad por periodo; comparaciones entre periodos y correlaciones exploratorias)
- [x] Interfaz traducida al inglés (solo textos fijos)
- [x] Eventos que se repiten en el calendario (solo este, este y los siguientes, o todos)
- [x] Archivo de vida por carpetas: Local Documents, Google Drive y OneDrive en Documents; Life Memories y TeraBox en Gallery
- [x] Google Calendar en ambos sentidos y conexión de Gmail
- [ ] Funciones con correos de Gmail
- [ ] TeraBox: falta que TeraBox apruebe el acceso
- [ ] Fase 8: pulido, accesibilidad, seguridad, CSV, pruebas, eliminación de cuenta

Los módulos de fases futuras muestran una página que lo indica, sin controles falsos.
