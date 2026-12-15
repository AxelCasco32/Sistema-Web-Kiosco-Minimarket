// scripts/copiarBase.js
// Copia la base de la nube (Aiven) a la base MySQL de tu PC: crea las tablas
// y copia todos los datos (productos, ventas, usuarios, turnos, etc.).
//
// Uso (desde la carpeta backend):
//   npm run copiar-base                 -> copia si la base local está vacía
//   npm run copiar-base -- --reemplazar -> borra las tablas locales y copia de nuevo
//
// Datos que lee del .env:
//   Destino (tu PC):  DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD
//   Origen (nube):    ORIGEN_DB_HOST, ORIGEN_DB_PORT, ORIGEN_DB_NAME,
//                     ORIGEN_DB_USER, ORIGEN_DB_PASSWORD, ORIGEN_DB_SSL
//
// Por seguridad, solo escribe en una base de tu PC (localhost). La base de la
// nube solo se lee: el script nunca la modifica.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mysql = require('mysql2/promise');

const limpio = (v) => String(v ?? '').trim().replace(/^"(.*)"$/, '$1').trim();
const args = process.argv.slice(2);
const REEMPLAZAR = args.includes('--reemplazar');
const PERMITIR_REMOTO = args.includes('--permitir-destino-remoto');
const LOTE = 500; // filas por INSERT

const destino = {
  host: limpio(process.env.DB_HOST) || 'localhost',
  port: Number(limpio(process.env.DB_PORT)) || 3306,
  database: limpio(process.env.DB_NAME) || 'kiosco_db',
  user: limpio(process.env.DB_USER) || 'root',
  password: limpio(process.env.DB_PASSWORD),
};
const origen = {
  host: limpio(process.env.ORIGEN_DB_HOST),
  port: Number(limpio(process.env.ORIGEN_DB_PORT)) || 3306,
  database: limpio(process.env.ORIGEN_DB_NAME),
  user: limpio(process.env.ORIGEN_DB_USER),
  password: limpio(process.env.ORIGEN_DB_PASSWORD),
  // Aiven exige conexión cifrada: por defecto se usa SSL
  ssl: limpio(process.env.ORIGEN_DB_SSL || 'true') === 'true' ? { rejectUnauthorized: false } : undefined,
};

const describir = (c) => `${c.user}@${c.host}:${c.port}/${c.database}`;
const esLocal = (host) => ['localhost', '127.0.0.1', '::1'].includes(host);

function salir(mensaje) {
  console.error(`\n✖ ${mensaje}\n`);
  process.exit(1);
}

// MySQL 8 (Aiven) usa una intercalación que MariaDB o MySQL 5.7 no conocen
const compatible = (sql) => sql.replace(/utf8mb4_0900_ai_ci/g, 'utf8mb4_unicode_ci');

async function main() {
  const faltan = ['host', 'database', 'user'].filter((k) => !origen[k]);
  if (faltan.length) {
    salir(
      'Faltan los datos de la base de la nube en el .env.\n' +
      '  Agregá ORIGEN_DB_HOST, ORIGEN_DB_PORT, ORIGEN_DB_NAME, ORIGEN_DB_USER y ORIGEN_DB_PASSWORD\n' +
      '  (son los mismos valores que DB_* en el panel de Render).'
    );
  }
  if (!esLocal(destino.host) && !PERMITIR_REMOTO) {
    salir(
      `El destino (${describir(destino)}) no es una base de tu PC.\n` +
      '  Poné en DB_HOST "localhost" y en DB_USER / DB_PASSWORD tu usuario de MySQL local.\n' +
      '  Así el script nunca pisa la base de la nube por error.'
    );
  }
  if (origen.host === destino.host && origen.port === destino.port && origen.database === destino.database) {
    salir('El origen y el destino son la misma base. Revisá DB_* y ORIGEN_DB_* en el .env.');
  }

  console.log(`Origen (solo lectura): ${describir(origen)}${origen.ssl ? ' con SSL' : ''}`);
  console.log(`Destino (tu PC):       ${describir(destino)}\n`);

  let nube;
  let local;
  try {
    nube = await mysql.createConnection({ ...origen, dateStrings: true, connectTimeout: 15000 });
  } catch (e) {
    salir(`No se pudo conectar a la base de la nube: ${e.code || ''} ${e.message}`);
  }
  try {
    const { database, ...sinBase } = destino;
    local = await mysql.createConnection({ ...sinBase, dateStrings: true });
    await local.query(`CREATE DATABASE IF NOT EXISTS \`${database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await local.changeUser({ database });
  } catch (e) {
    await nube.end();
    salir(
      `No se pudo conectar a MySQL de tu PC: ${e.code || ''} ${e.message}\n` +
      '  ¿Está encendido el servicio de MySQL? ¿Son correctos DB_USER y DB_PASSWORD?'
    );
  }

  try {
    const [filasTablas] = await nube.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    const tablas = filasTablas.map((f) => Object.values(f)[0]);
    if (!tablas.length) salir('La base de la nube no tiene tablas.');

    // Si la base local ya tiene datos, no se toca sin --reemplazar
    const [locales] = await local.query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    if (locales.length && !REEMPLAZAR) {
      salir(
        `La base local "${destino.database}" ya tiene ${locales.length} tablas.\n` +
        '  Para borrarlas y traer una copia nueva de la nube: npm run copiar-base -- --reemplazar'
      );
    }

    await local.query('SET FOREIGN_KEY_CHECKS = 0');
    for (const f of locales) {
      await local.query(`DROP TABLE IF EXISTS \`${Object.values(f)[0]}\``);
    }

    const resumen = [];
    for (const tabla of tablas) {
      const [[crear]] = await nube.query(`SHOW CREATE TABLE \`${tabla}\``);
      await local.query(compatible(crear['Create Table']));

      const [filas, campos] = await nube.query(`SELECT * FROM \`${tabla}\``);
      const columnas = campos.map((c) => `\`${c.name}\``).join(', ');
      for (let i = 0; i < filas.length; i += LOTE) {
        const valores = filas.slice(i, i + LOTE).map((fila) => campos.map((c) => fila[c.name]));
        await local.query(`INSERT INTO \`${tabla}\` (${columnas}) VALUES ?`, [valores]);
      }

      const [[{ n }]] = await local.query(`SELECT COUNT(*) AS n FROM \`${tabla}\``);
      resumen.push({ tabla, nube: filas.length, local: Number(n) });
      console.log(`  ${Number(n) === filas.length ? '✔' : '✖'} ${tabla.padEnd(20)} ${filas.length} filas`);
    }
    await local.query('SET FOREIGN_KEY_CHECKS = 1');

    const mal = resumen.filter((r) => r.nube !== r.local);
    if (mal.length) salir(`Hubo diferencias en: ${mal.map((r) => r.tabla).join(', ')}`);
    console.log(`\n✔ Listo: ${tablas.length} tablas copiadas a ${describir(destino)}.`);
    console.log('  Iniciá el backend con "npm run dev": va a usar la base de tu PC.\n');
  } catch (e) {
    salir(`Falló la copia: ${e.code || ''} ${e.message}`);
  } finally {
    await nube.end().catch(() => {});
    await local.end().catch(() => {});
  }
}

main();
