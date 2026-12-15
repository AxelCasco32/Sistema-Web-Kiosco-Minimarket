Kiosco Web — Sistema de Punto de Venta (POS)

Proyecto de Metodologías Ágiles. Trabajamos con Scrum y el tablero está en Trello.

Stack
Frontend: React + Js
Backend: Node.js + Express
Base de datos: MySQL
ORM: Sequelize
Auth: JWT + bcrypt
Cómo está el repo

Las carpetas ya están armadas siguiendo una arquitectura por capas (ver abajo). Los archivos .js/.jsx de src/ están vacíos, solo tienen un comentario arriba explicando qué va en cada uno. Eso lo programamos nosotros, repartiendo los archivos según las historias de usuario del backlog.

Estructura
```
kiosco-web/
├── backend/
│   ├── src/
│   │   ├── config/db.js
│   │   ├── models/          (Usuario, Producto, Cliente, TurnoCaja, Venta, DetalleVenta, index)
│   │   ├── controllers/     (usuarios, productos, clientes, turnos, ventas)
│   │   ├── routes/          (usuarios, productos, clientes, turnos, ventas)
│   │   ├── middlewares/     (auth, errorHandler)
│   │   └── utils/           (calcularVuelto, formatearFecha)
│   ├── .env.example
│   ├── package.json
│   └── server.js
│
├── frontend/
│   ├── src/
│   │   ├── assets/
│   │   ├── components/      (BotonDenominacion, CarritoItem, BuscarClienteModal)
│   │   ├── pages/            (Login, Pos, AdminDashboard, CierreCaja)
│   │   ├── services/api.js
│   │   ├── hooks/useAuth.js
│   │   ├── context/AuthContext.jsx
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
├── database/
│   └── schema.sql
│
└── docs/
    ├── backlog_kiosco.xlsx
    └── kiosco_erd_corregido.png
```

Instalar las herramientas (Windows / PowerShell)

Si no tenés nada instalado, corré esto en PowerShell (abrirla como administrador). Usa winget, que ya viene con Windows 10/11.

Git (para clonar y trabajar con el repo):

powershell
winget install --id Git.Git -e --source winget

Node.js (versión LTS, trae npm incluido):

powershell
winget install OpenJS.NodeJS.LTS

MySQL Server:

powershell
winget install Oracle.MySQL


powershell
winget install Oracle.MySQLWorkbench

VS Code (por si a alguien le falta):

powershell
winget install Microsoft.VisualStudioCode

Después de instalar, cerrá y volvé a abrir PowerShell y chequeá que quedó todo bien:

powershell
git --version
node -v
npm -v
mysql --version

Si mysql no lo reconoce, es porque no quedó agregado al PATH — buscá "MySQL Server" en el instalador y fijate que la casilla del path esté tildada, o agregalo a mano desde Variables de Entorno de Windows.

Levantar el proyecto
Clonar el repo y crear la base:
powershell
   git clone <url-del-repo>
   cd kiosco-web
   mysql -u root -p -e "CREATE DATABASE kiosco_db;"
   mysql -u root -p kiosco_db < database/schema.sql

Si ya tenías la base creada de antes, corré una vez la migración del arqueo de caja:
powershell
   mysql -u root -p kiosco_db < database/migrations/001_arqueo_caja_y_transferencia.sql
Backend:
powershell
   cd backend
   copy .env.example .env
   npm install
   npm run dev

(npm install te instala Express, Sequelize, mysql2, dotenv, cors, bcryptjs, jsonwebtoken y morgan)

Frontend, en otra terminal:
powershell
   cd frontend
   npm install
   npm run dev

(te instala React, React Router, Axios y Vite)

Recuperar la contraseña del Admin

- Desde el panel de Admin, en "Recuperación", generá tu código de recuperación (se muestra una sola vez) y guardalo en un lugar seguro.
- Si olvidás la contraseña: en el login, "¿Olvidaste tu contraseña?" → usuario + código + contraseña nueva. El código sirve una sola vez; después generá otro.
- Los cajeros le piden al Admin que les cambie la clave desde la gestión de usuarios.
- Último recurso (con acceso al .env): desde backend, node scripts/resetAdmin.js <usuario> <nuevaClave>

El backend aplica solo las migraciones que falten en la base al arrancar (src/config/migraciones.js).

Base de datos local con los datos de la nube

Para trabajar en tu PC con una copia de la base publicada (productos, ventas, usuarios, turnos, auditoría), sin tocar la de Aiven:

1. Tener MySQL instalado y encendido en tu PC (ver arriba). No hace falta crear la base: el script la crea.
2. En backend/.env, DB_* tiene que apuntar a tu PC:
   DB_HOST=localhost, DB_PORT=3306, DB_NAME=kiosco_db, DB_USER=root, DB_PASSWORD=<tu clave de MySQL> y DB_SSL vacío.
3. En el mismo .env completar ORIGEN_DB_HOST, ORIGEN_DB_PORT, ORIGEN_DB_NAME, ORIGEN_DB_USER y ORIGEN_DB_PASSWORD con los datos de Aiven (los mismos DB_* del panel de Render) y ORIGEN_DB_SSL=true.
4. Desde backend:
powershell
   npm run copiar-base

Crea las 8 tablas y copia todas las filas; al final muestra cuántas filas copió de cada tabla. Para traer una copia nueva más adelante (borra la local y vuelve a copiar):
powershell
   npm run copiar-base -- --reemplazar

5. npm run dev: el backend usa la base de tu PC. Se entra con los mismos usuarios y contraseñas que en la versión publicada.

Por seguridad el script solo escribe en una base de localhost y nunca modifica la de la nube. Para ver las tablas, en MySQL Workbench conectate a localhost y abrí kiosco_db.

Publicar en internet (Render + Vercel)

La base está en Aiven (MySQL, con DB_SSL=true). El backend se publica en Render y el frontend en Vercel, los dos conectados a este repositorio de GitHub (cada push a main se vuelve a publicar solo).

1. Backend en Render: New > Blueprint > elegir este repositorio (usa render.yaml). Completar las variables: DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD y DB_SSL=true (los datos de Aiven), BREVO_API_KEY y SMTP_FROM para enviar emails, y FRONTEND_URL (se completa en el paso 3). Al terminar, probar https://<tu-servicio>.onrender.com/api/health
2. Frontend en Vercel: Add New > Project > importar este repositorio, Root Directory = frontend (Vite se detecta solo). Agregar la variable VITE_API_URL = https://<tu-servicio>.onrender.com/api y publicar.
3. Volver a Render y poner en FRONTEND_URL la dirección que dio Vercel (por ejemplo https://kiosquito.vercel.app), sin barra al final. Guardar: el backend se reinicia solo.

El plan gratuito de Render "duerme" el backend tras 15 minutos sin uso: el primer pedido después tarda unos segundos en responder.

Reglas del repo
El .env no se sube (ya está en .gitignore) — cada uno crea el suyo copiando .env.example y pone ahí su usuario/contraseña de MySQL.
Un modelo por tabla, un controller y una ruta por recurso. Nada de meter todo en un archivo.
Las ramas se llaman feature/nombre-de-la-HU (ej: feature/HU1.1-scanner-carrito). Se mergea a develop, y de ahí a main. 
