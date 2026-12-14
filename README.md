# Ayni Cusco React

Ayni Cusco permite encontrar servicios para eventos y contactar a sus empresas proveedoras. Inicio reúne a las empresas del directorio y la sección Servicios ofrece el catálogo empresarial. La identidad visual y el panel de administración forman parte de la versión React. React consume la API de Express. Prisma ORM 7 y el adaptador MariaDB conectan la API con la base de datos relacional.

## Abrir la copia preparada

En esta computadora ya se instaló el proyecto en `C:\xampp\htdocs\ayni-cusco-react` y se importaron los datos legados a `ayni_cusco_v2` en una instancia local separada. La configuración se guarda en `backend\.env`. La aplicación de XAMPP original puede seguir usando su propia instancia en el puerto 3306.

Si MariaDB de React está detenida, abre PowerShell en la carpeta del proyecto y deja esta terminal abierta.

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-local-db.ps1
```

Abre dos terminales más en la misma carpeta.

```powershell
# Terminal 2
npm.cmd run dev:api

# Terminal 3
npm.cmd run dev:web
```

Entra en [Ayni Cusco](http://localhost:5173/). La API escucha en `127.0.0.1:3001` y [su comprobación de estado](http://localhost:5173/api/health) valida la conexión con MariaDB. El frontend pasa las peticiones de API y archivos por el proxy de Vite. La ruta de la carpeta en Apache queda reservada y el frontend se abre desde el puerto de Vite.

Para crear una cuenta de administración, usa una terminal interactiva con MariaDB activa. El comando pide la contraseña con entrada oculta.

```powershell
npm.cmd run admin:create -- tu-correo@dominio.pe "Tu nombre"
```

Inicia sesión con esa cuenta y abre [Administración](http://localhost:5173/admin). Las cuentas importadas conservan sus contraseñas locales y, cuando corresponde, el vínculo previo con Google. El inicio de sesión con Google requiere configurar este cliente OAuth.

## Instalar desde cero

Necesitas Node.js 22.18 o posterior, npm y MariaDB 10.4 o posterior de XAMPP. El conector de Prisma usa MySQL/MariaDB. Para una instalación en otra computadora, copia el código y los archivos públicos y ejecuta en la raíz del proyecto.

```powershell
npm.cmd run setup
Copy-Item .\backend\.env.example .\backend\.env
```

Puedes iniciar la instancia independiente con el script anterior y usar su puerto `13307`. Para instalar en un MariaDB/MySQL ya iniciado, crea una base dedicada en ese servidor y usa su puerto en `DATABASE_URL`.

Por ejemplo, en la consola de MariaDB, crea una base y una cuenta de uso exclusivo. Sustituye la contraseña del ejemplo.

```sql
CREATE DATABASE ayni_cusco_v2 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ayni_v2'@'127.0.0.1' IDENTIFIED BY 'UNA_CONTRASENA_NUEVA';
GRANT ALL PRIVILEGES ON ayni_cusco_v2.* TO 'ayni_v2'@'127.0.0.1';
```

En `backend\.env` configura `DATABASE_URL` con el usuario, la contraseña y el puerto. Codifica los caracteres especiales de la contraseña para incluirlos en una URL. Genera un valor para `JWT_SECRET` con el comando siguiente y pégalo en ese archivo.

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
npm.cmd run db:generate
npm.cmd run db:migrate
```

En una instalación nueva, carga las categorías, subcategorías y ocasiones iniciales. Si vas a importar del sistema anterior, haz la importación **antes** de cargar el catálogo o crear cuentas.

```powershell
npm.cmd run db:seed
npm.cmd run admin:create -- tu-correo@dominio.pe "Tu nombre"
```

`APP_ORIGIN` debe coincidir con la URL que abres en el navegador. Si cambias el puerto de la API, configura `VITE_API_TARGET` en `frontend\.env.local` y reinicia Vite.

Para servir el frontend compilado y la API desde el mismo proceso, define `APP_ORIGIN=http://127.0.0.1:3001` en `backend\.env`, compila y abre ese origen.

```powershell
npm.cmd run build
npm.cmd start
```

## Base de datos y migración

La configuración de Prisma exige un nombre de base de la familia `ayni_cusco_v2`. La migración agrega `roles`, `companies`, `company_images`, `services` y `service_images`. `users.role_id` vincula la cuenta existente con el catálogo de roles. Las tablas de `publications`, categorías, subcategorías, ocasiones, favoritos, comentarios, reportes y clics mantienen su alcance. La aplicación guarda las sesiones nuevas por separado con vencimiento y revocación.

Los servicios históricos se conservan como publicaciones de consulta administrativa en `/admin/publicaciones`. Los servicios de un micrositio pertenecen a su empresa y referencian el mismo catálogo de categorías. La empresa tiene un slug único. Cada servicio tiene un slug único en su empresa. Las claves foráneas protegen las empresas con servicios y las categorías en uso. Las imágenes dependen de su empresa o servicio.

### Respaldar los datos anteriores

Usa una cuenta con permiso de lectura, con MariaDB original iniciado. Escribe el respaldo en la carpeta nueva. Conserva ese archivo junto a una copia de las imágenes subidas si necesitas recuperar la instalación anterior.

```powershell
New-Item -ItemType Directory -Force .\.local\respaldos
& 'C:\xampp\mysql\bin\mysqldump.exe' --host=127.0.0.1 --port=3306 --user=USUARIO_LECTURA --password --single-transaction --skip-lock-tables --default-character-set=utf8mb4 --result-file=".local\respaldos\ayni_cusco_final.sql" ayni_cusco_final
```

### Importar en otra instalación

Aplica las migraciones a una base de destino vacía. Conecta la importación a una copia de `ayni_cusco_final` o a una cuenta de solo lectura. La importación usa una transacción de lectura en el origen y una transacción de escritura en el destino. Se conservan los IDs, las relaciones y las fechas de eventos con hora de Cusco. Inicia sesión de nuevo para generar una sesión en React.

```powershell
$env:LEGACY_DATABASE_URL='mysql://USUARIO_LECTURA:CONTRASENA@127.0.0.1:3306/ayni_cusco_final'
npm.cmd run db:import
Remove-Item Env:LEGACY_DATABASE_URL
```

Copia las imágenes de `uploads` anteriores a `backend\uploads` para que las publicaciones importadas sigan mostrando sus fotos. El proyecto preparado en esta computadora ya incluye esas imágenes. Protege el archivo de respaldo y `backend\.env` como datos locales.

## Roles y micrositios

| Rol | Acceso |
| --- | --- |
| Visitante | Consulta servicios, empresas y micrositios públicos. |
| CLIENT · Usuario | Añade favoritos, gestiona su perfil y puede solicitar permiso de proveedor desde Mi cuenta. |
| PROVIDER · Organizador | Gestiona sus propias empresas, servicios, imágenes y datos de contacto. |
| ADMIN · Administrador | Revisa solicitudes de proveedor, administra cuentas y categorías de servicios, y modera empresas y servicios. |

Desde **Mi panel → Empresas**, un proveedor crea la empresa, añade su logo, portada, descripción y contacto, y administra su catálogo. Cuando la empresa está publicada, sus servicios publicados aparecen en **Servicios** y su página se abre en `/micrositios/<slug>`. El micrositio público muestra su galería y únicamente los servicios publicados de categorías activas. Suspender la empresa o al propietario retira el micrositio de la vista pública.

## Solicitudes de proveedor y catálogo general

1. Una cuenta de **Usuario** puede abrir **Mi cuenta → Solicitud de proveedor** y enviarla. Si elige **Solicitar acceso de organizador** al registrarse, la solicitud se crea junto con la cuenta de usuario.
2. La cuenta sigue como cliente mientras la solicitud está **Pendiente**. La API bloquea el acceso a las operaciones de empresa y servicio.
3. En **Administración → Solicitudes de proveedor**, un administrador puede aprobar o rechazar una solicitud pendiente. Al aprobarla, la cuenta obtiene el rol de proveedor. La decisión guarda fecha, administrador y motivo cuando se indica.
4. En **Mi cuenta**, la persona puede consultar su estado y actualizarlo. Si se rechaza, puede volver a solicitar de inmediato. Cada decisión queda en el historial y cada usuario puede tener como máximo una solicitud pendiente.
5. Con permiso de proveedor, la persona puede entrar en **Mi panel → Empresas**, publicar su empresa y añadir servicios. Los proveedores que ya estaban registrados conservan su rol y sus empresas.

**Servicios** consulta los servicios publicados de empresas publicadas con categoría activa y proveedor habilitado. La búsqueda incluye nombre de la empresa, título, descripción y categoría. El distrito corresponde a la ubicación que la empresa registró. La ficha se abre en `/micrositios/<empresa>/servicios/<servicio>` y muestra la galería y el contacto por WhatsApp. Cada tarjeta del micrositio muestra una sola portada. La galería de la empresa sigue disponible en su página.

El corazón **Me gusta** marca y desmarca el servicio empresarial para la cuenta que inició sesión. El inicio de sesión conserva el enlace de regreso. La tercera migración añade `service_favorites` y guarda como máximo una marca por usuario y servicio. Los favoritos históricos se conservan en la cuenta y se identifican como históricos cuando corresponda.

Los proveedores crean y modifican sus servicios desde **Mi panel → Empresas**. Las publicaciones de servicios anteriores están disponibles para consulta histórica desde administración. La agenda pública se retiró de la aplicación. Sus registros históricos se conservan en la base de datos.

Si actualizas otra instalación, ejecuta estas instrucciones desde la raíz del proyecto. Las migraciones de solicitudes y Me gusta añaden tablas relacionadas y conservan los registros existentes.

```powershell
npm.cmd run db:generate
npm.cmd run db:migrate
```

Reinicia la API después de aplicar la actualización. La suite de integración cubre aprobación, rechazo, permisos, catálogo empresarial, galerías, favoritos y persistencia al reiniciar.

## API e integraciones

- [Arquitectura y modelo entidad–relación](docs/arquitectura.md). Incluye los requerimientos, las reglas del negocio y la matriz REST de los recursos principales.
- [Contrato OpenAPI 3.1](docs/openapi.json). Se puede importar en Postman o abrir con un visor OpenAPI compatible.
- [Colección Postman](docs/ayni-cusco.postman_collection.json). Incluye un recorrido comprobado con Newman para crear, leer, editar y eliminar empresas y servicios.

- Las rutas `/api/auth` y `/api/me` cubren cuentas, perfil y favoritos. Las solicitudes usan `/api/me/provider-request` y `/api/admin/provider-requests`. La API firma y verifica JWT de 12 horas con sesiones revocables. El navegador usa una cookie HttpOnly. Un cliente REST puede solicitar el token con `POST /api/auth/login?bearer=1` y enviarlo en `Authorization: Bearer <token>`.
- `/api/publications` y `/api/categories` sirven el catálogo actual. `/api/occasions` mantiene el catálogo de ocasiones legadas. `/api/admin` requiere una cuenta administradora.
- `/api/companies` y `/api/services` incluyen consulta pública y gestión según el rol. `/api/microsites/:empresa/services/:servicio` valida la relación de la ficha pública. `/api/me/service-favorites` guarda Me gusta para la sesión actual. Usa `?view=public` para forzar el directorio público en una sesión de gestión. `/api/microsites/:slug` devuelve los datos públicos de una empresa.
- Configura `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `GOOGLE_REDIRECT_URI` para Google OAuth. Registra exactamente `http://localhost:5173/api/auth/google/callback` en el cliente local de Google si usas el origen predeterminado.
- Configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM` para el correo de recuperación. La aplicación muestra el estado de disponibilidad mientras falte configurar una integración.
- El clima usa Open-Meteo para Cusco. La ubicación del micrositio abre Google Maps y el contacto abre WhatsApp.

## Pruebas

La suite de integración usa una base dedicada `ayni_cusco_v2_test`. En una instalación nueva, créala con una cuenta que solo acceda a ella. Aplica la migración y el catálogo con su URL en `DATABASE_URL`, luego asigna esa URL a `TEST_DATABASE_URL` y ejecuta la suite.

```powershell
$env:DATABASE_URL='mysql://USUARIO_TEST:CONTRASENA@127.0.0.1:13307/ayni_cusco_v2_test'
npm.cmd run db:migrate
npm.cmd run db:seed
$env:TEST_DATABASE_URL=$env:DATABASE_URL
npm.cmd run test:integration
Remove-Item Env:DATABASE_URL
Remove-Item Env:TEST_DATABASE_URL
```

La API usa Nodemon con `npm.cmd run dev:api`. Configura `APP_ORIGIN` con el origen del frontend para admitir solicitudes de ese origen.

La suite arranca la API localmente, utiliza archivos e identidades de prueba, reinicia el servidor y comprueba la persistencia. Cubre sesiones, permisos, propiedad, estados, relaciones, publicación y favoritos. Para probar OAuth y correo de extremo a extremo, usa credenciales de prueba en la instalación y verifica el inicio de sesión con Google y la recepción y uso del enlace de recuperación.

## Comparación visual

La lámina [Comparación de Inicio y Administración](docs/comparacion-ayni-cusco.png) muestra el PHP original y la versión React a 1440 × 1000 y 390 × 844. Se usó una copia local de la base legada para abrir el original con los mismos datos de partida. También se revisaron listados, fichas, registro, ingreso, navegación móvil del administrador, categorías y editor.

El panel conserva la barra lateral de 245 px en escritorio y el encabezado de 74 px en escritorio y 65 px en celular. La sección de empresas añade un acceso para los roles que la administran. El servicio legado con ID 4 referencia dos PNG ausentes tanto en la carpeta como en el RAR original. La página muestra una portada de respaldo y conserva los registros. Las capas externas del mapa del editor PHP quedaron pendientes de comparación.

## Estructura

| Ruta | Contenido |
| --- | --- |
| `frontend/src/public` | Sitio público, cuentas y micrositios React. |
| `frontend/src/admin` | Paneles de administración y proveedor, y formularios de publicación. |
| `frontend/public/legacy` | CSS, tipografía e imágenes reutilizados del proyecto original. |
| `backend/src` | Servidor Express, autenticación y rutas REST. |
| `backend/prisma` | Esquema, migración y catálogo inicial. |
| `backend/scripts` | Importación y alta de administradores. |
| `backend/tests` | Prueba de integración con MariaDB. |
