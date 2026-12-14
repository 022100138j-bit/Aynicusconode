# Arquitectura de Ayni Cusco

Ayni Cusco es un directorio de empresas que ofrecen servicios para eventos en Cusco. El visitante entra por el directorio de empresas o por el catálogo y consulta la ficha del servicio en el micrositio del proveedor. El proyecto PHP y su base son el origen histórico de la migración. La aplicación React se ejecuta con su propia base.

## Capas del sistema

```mermaid
flowchart LR
    U["Visitante, cliente,<br/>proveedor o administrador"]
    subgraph Presentacion["Presentación"]
        WEB["React + Vite<br/>Sitio público y paneles"]
    end
    subgraph Aplicacion["Aplicación"]
        API["Node.js + Express<br/>API REST /api"]
        LOGIC["Servicios de dominio<br/>Permisos, estados y reglas"]
    end
    subgraph Persistencia["Persistencia"]
        ORM["Prisma ORM 7<br/>Adaptador MariaDB"]
        DB[("MariaDB<br/>ayni_cusco_v2")]
    end
    U --> WEB
    WEB <-->|"HTTP y JSON"| API
    API --> LOGIC
    LOGIC --> ORM
    ORM <-->|"SQL parametrizado"| DB
    LOGIC -.-> WEATHER["Open-Meteo"]
    LOGIC -.-> AUTH["Google OAuth y SMTP opcionales"]
```

| Carpeta | Responsabilidad |
| --- | --- |
| `frontend/src` | React presenta el catálogo, los micrositios, la cuenta y los paneles de administración y proveedor. |
| `backend/src/server.js` | Lee host y puerto, inicia el proceso HTTP y cierra la conexión a Prisma al detenerse. |
| `backend/src/app.js` y `backend/src/routes` | Configuran Express, montan middleware y asignan métodos y URL a los controladores. |
| `backend/src/controllers` y `backend/src/validators` | Interpretan parámetros, validan entradas, llaman a los servicios y devuelven JSON, el código HTTP o una redirección. |
| `backend/src/services` | Aplica reglas de negocio y coordina consultas, transacciones e integraciones. |
| `backend/src/middlewares` y `backend/src/core.js` | Comparten manejo de errores, límites de solicitudes, autenticación y utilidades para archivos y serialización. |
| `backend/src/config/prisma.js` y `backend/prisma` | Configuran un cliente Prisma, el esquema de relaciones y el historial de migraciones SQL. |

La creación de un servicio pasa por `POST /api/services` en `routes/companies.js`. Los middleware verifican la sesión, el rol de proveedor y los archivos. El controlador `createService` valida la entrada. El servicio comprueba propiedad, categoría y slug y guarda el registro y sus imágenes mediante Prisma. Express responde `201` con `{ "data": { ... } }`. Si la solicitud falla, el middleware devuelve `{ "error": "…" }` y el código correspondiente.

## Requerimientos funcionales

| ID | Requerimiento |
| --- | --- |
| RF-01 | Consultar empresas publicadas y buscar servicios por texto, categoría y distrito de la empresa. |
| RF-02 | Abrir un micrositio y la ficha de un servicio de esa empresa, con su galería y contacto cuando estén disponibles. |
| RF-03 | Registrar una cuenta, iniciar y cerrar sesión y editar su perfil. |
| RF-04 | Enviar una solicitud de proveedor, consultar su estado y permitir que administración la apruebe o rechace. |
| RF-05 | Permitir a cada proveedor crear, consultar, editar, publicar y eliminar sus empresas y servicios según su estado y sus relaciones. |
| RF-06 | Permitir a cada cliente autenticado agregar, consultar y retirar servicios de sus favoritos. |
| RF-07 | Permitir a administración gestionar categorías y subcategorías, supervisar cuentas y moderar empresas y servicios. |

## Requerimientos no funcionales

| ID | Requerimiento | Implementación |
| --- | --- | --- |
| RNF-01 | Acceso con permisos y sesiones revocables | JWT firmado, sesión persistida, cookie HttpOnly para el navegador y validación de rol y propiedad en Express. |
| RNF-02 | Integridad y persistencia | Claves foráneas, restricciones únicas, transacciones, esquema Prisma y migraciones SQL versionadas. Prueba tras reiniciar la API. |
| RNF-03 | Mantenibilidad | Presentación, API y persistencia separadas. Dentro de la API, rutas, controladores, servicios y configuración de Prisma. |
| RNF-04 | Operación reproducible | Variables de entorno con plantilla, instalación con `npm ci`, README y base de integración independiente. |
| RNF-05 | Interfaz adaptable | Componentes de React y reglas CSS para navegar en escritorio y dispositivos móviles. |
| RNF-06 | Interoperabilidad y validación | API JSON, códigos HTTP, validación Zod o de dominio, contrato OpenAPI y colección Postman. |

## Reglas del negocio

- Una cuenta activa tiene un rol. Cada cliente puede mantener una sola solicitud pendiente. Aprobarla actualiza su rol y registra el administrador, la fecha y el resultado en una transacción.
- Cada servicio pertenece a una empresa y a una categoría de servicio. El proveedor puede gestionar sus propios registros. Administración puede moderar el estado. La empresa conserva un slug único y cada servicio distingue su slug dentro de su propia empresa.
- Un servicio es público cuando él y su empresa están publicados, la categoría está activa y el propietario está habilitado. La ficha comprueba que el servicio pertenece a la empresa indicada en la URL.
- Un favorito empresarial pertenece al usuario de la sesión. La clave compuesta impide duplicados aunque se repita la solicitud.
- Las categorías y subcategorías en uso conservan sus referencias. Administración puede ocultarlas. Para eliminar una empresa primero se retiran sus servicios.
- La galería de un servicio depende de ese servicio. El catálogo muestra una portada cuando está disponible. El contacto se toma de la empresa.

## Modelo entidad–relación

```mermaid
erDiagram
    ROLE ||--o{ USER : asigna
    USER ||--o{ COMPANY : posee
    COMPANY ||--o{ COMPANY_IMAGE : contiene
    COMPANY ||--o{ SERVICE : ofrece
    CATEGORY ||--o{ SERVICE : clasifica
    CATEGORY ||--o{ SUBCATEGORY : agrupa
    SERVICE ||--o{ SERVICE_IMAGE : contiene
    USER ||--o{ SERVICE_FAVORITE : guarda
    SERVICE ||--o{ SERVICE_FAVORITE : recibe
    USER ||--o{ PROVIDER_REQUEST : solicita
    USER o|--o{ PROVIDER_REQUEST : revisa
    USER ||--o{ AUTH_SESSION : inicia
    USER ||--o{ PASSWORD_RESET : recupera

    ROLE {
        int id PK
        string code UK
    }
    USER {
        bigint id PK
        int role_id FK
        string email UK
        string state
    }
    COMPANY {
        bigint id PK
        bigint owner_id FK
        string name
        string slug UK
        string district
        string state
    }
    COMPANY_IMAGE {
        bigint id PK
        bigint company_id FK
        string url
        int sort_order
    }
    SERVICE {
        bigint id PK
        bigint company_id FK
        int category_id FK
        string title
        string slug
        decimal price
        string state
    }
    SERVICE_IMAGE {
        bigint id PK
        bigint service_id FK
        string url
        int sort_order
    }
    CATEGORY {
        int id PK
        string kind
        string slug
        boolean active
    }
    SUBCATEGORY {
        int id PK
        int category_id FK
        string slug
        boolean active
    }
    SERVICE_FAVORITE {
        bigint user_id PK, FK
        bigint service_id PK, FK
        datetime created_at
    }
    PROVIDER_REQUEST {
        bigint id PK
        bigint user_id FK
        bigint pending_user_id UK
        bigint decided_by_id FK
        string state
    }
    AUTH_SESSION {
        bigint id PK
        bigint user_id FK
        string token_hash UK
        datetime expires_at
    }
    PASSWORD_RESET {
        bigint id PK
        bigint user_id FK
        string token_hash UK
        datetime expires_at
    }
```

Las relaciones principales son de uno a muchos. `ServiceFavorite` resuelve la relación muchos a muchos entre usuarios y servicios. `ProviderRequest.decided_by_id` puede quedar vacío hasta que un administrador revise la solicitud. `Service` se vincula directamente con `Category`. `Subcategory` mantiene su propia gestión y las referencias de publicaciones históricas.

```mermaid
erDiagram
    USER ||--o{ PUBLICATION : registro
    CATEGORY ||--o{ PUBLICATION : clasifica
    SUBCATEGORY o|--o{ PUBLICATION : detalla
    PUBLICATION ||--o{ PUBLICATION_IMAGE : contiene
    PUBLICATION ||--o{ PUBLICATION_OCCASION : registra
    OCCASION ||--o{ PUBLICATION_OCCASION : corresponde
    PUBLICATION ||--o{ FAVORITE : recibe
    USER ||--o{ FAVORITE : guarda
    PUBLICATION ||--o{ COMMENT : recibe
    USER ||--o{ COMMENT : escribe
    PUBLICATION ||--o{ REPORT : recibe
    USER ||--o{ REPORT : envia
    PUBLICATION ||--o{ INTERACTION : registra
    USER o|--o{ INTERACTION : realiza

    PUBLICATION {
        bigint id PK
        bigint user_id FK
        int category_id FK
        int subcategory_id FK
        string kind FK
    }
    PUBLICATION_IMAGE {
        bigint id PK
        bigint publication_id FK
    }
    OCCASION {
        int id PK
        string name UK
    }
    PUBLICATION_OCCASION {
        bigint publication_id PK, FK
        int occasion_id PK, FK
    }
    FAVORITE {
        bigint user_id PK, FK
        bigint publication_id PK, FK
    }
    COMMENT {
        bigint id PK
        bigint publication_id FK
        bigint user_id FK
    }
    REPORT {
        bigint id PK
        bigint publication_id FK
        bigint user_id FK
    }
    INTERACTION {
        bigint id PK
        bigint publication_id FK
        bigint user_id FK
    }
```

En el archivo [schema.prisma](../backend/prisma/schema.prisma) están los atributos completos, las claves compuestas y las reglas de borrado. El [historial de migraciones](../backend/prisma/migrations) conserva la creación del esquema, las solicitudes de proveedor, los favoritos empresariales y los datos de ubicación. El catálogo público consulta empresas y servicios actuales. Las publicaciones de la agenda y los favoritos históricos se mantienen en los modelos legados.

## Contrato REST y verificación

| Recurso | Método | URL bajo `/api` | Operación |
| --- | --- | --- | --- |
| Empresas | GET | `/companies`, `/companies/{id}` | Listar o consultar según ámbito y permisos. |
| Empresas | POST | `/companies` | Crear una empresa del proveedor. |
| Empresas | PUT | `/companies/{id}` | Editar datos propios o moderar su estado. |
| Empresas | DELETE | `/companies/{id}` | Retirar una empresa propia sin servicios vinculados. |
| Servicios | GET | `/services`, `/services/{id}` | Listar o consultar según ámbito y permisos. |
| Servicios | POST | `/services` | Crear un servicio en una empresa propia. |
| Servicios | PUT | `/services/{id}` | Editar datos propios o moderar su estado. |
| Servicios | DELETE | `/services/{id}` | Retirar un servicio propio. |
| Catálogo | GET | `/publications`, `/categories` | Buscar servicios publicados y consultar categorías activas. |
| Micrositios | GET | `/microsites/{slug}`, `/microsites/{companySlug}/services/{serviceSlug}` | Consultar una empresa o un servicio público dentro de ella. |
| Favoritos | GET, PUT, DELETE | `/me/service-favorites`, `/me/service-favorites/{id}` | Consultar, marcar y retirar favoritos empresariales. |
| Solicitudes | GET, POST, PATCH | `/me/provider-request`, `/admin/provider-requests`, `/admin/provider-requests/{id}` | Enviar y consultar solicitudes, o decidirlas desde administración. |
| Categorías y subcategorías | GET, POST, PATCH, DELETE | `/admin/categories`, `/admin/subcategories` y sus elementos | Gestionar la taxonomía de servicios. |

Consulta todos los métodos y respuestas en el [contrato OpenAPI](openapi.json). Importa la [colección Postman](ayni-cusco.postman_collection.json) y ejecuta el recorrido con una cuenta de proveedor aprobada de la base de pruebas. Configura `baseUrl`, `providerEmail` y `providerPassword` en un entorno local. La colección crea sus propios registros temporales y los elimina al finalizar el recorrido.

La [guía de instalación y pruebas](../README.md) incluye el comando para ejecutar la suite con MariaDB. La prueba de persistencia reinicia el proceso Express y consulta el micrositio y su catálogo con los mismos datos que se guardaron antes del reinicio.


### Evidencia en MariaDB de pruebas

| Verificación | Resultado |
| --- | --- |
| Prisma `migrate status` | Cinco migraciones registradas. Esquema actualizado. |
| Integración con `node:test` | Seis pruebas aprobadas. Incluye CRUD, propiedad, permisos, favoritos y persistencia al reiniciar. |
| Colección ejecutada con Newman 6.2.3 | Veinte solicitudes y treinta y una comprobaciones aprobadas. Incluye `201` al crear, `200` al leer y editar, `204` al eliminar, `404` para fichas ajenas o retiradas y `409` para una empresa con servicios. |
| Compilación del frontend | `npm.cmd run build` completado. |
