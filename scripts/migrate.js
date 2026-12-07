import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import pg from 'pg';

const { Pool } = pg;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : undefined,
  max: 1,
});

if (!process.env.DATABASE_URL) {
  console.error('DATABASE_URL est manquant. Configure .env avant de lancer les migrations.');
  process.exit(1);
}

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS sociality_schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
  for (const name of ['001_initial_schema.sql', '002_social_platform.sql']) {
    const done = await pool.query('SELECT 1 FROM sociality_schema_migrations WHERE name=$1', [name]);
    if (done.rowCount) { console.log(`✓ ${name} déjà appliquée`); continue; }
    const sql = await readFile(path.join(root, 'migrations', name), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO sociality_schema_migrations(name) VALUES($1)', [name]);
      await client.query('COMMIT');
      console.log(`✓ ${name} appliquée`);
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  console.log('Migrations SOCIALITY terminées.');
} catch (error) {
  console.error('Migration échouée :', error.message);
  process.exitCode = 1;
} finally { await pool.end(); }
