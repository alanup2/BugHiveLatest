import { Pool } from 'pg';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

let pool = null;

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.POSTGRES_URL || process.env.DATABASE_URL,
      ssl: { rejectUnauthorized: false },
      max: 1,
    });
  }
  return pool;
}

export async function query(text, params = []) {
  const client = await getPool().connect();
  try {
    const result = await client.query(text, params);
    return result;
  } finally {
    client.release();
  }
}

export async function getOne(sql, params = []) {
  const result = await query(sql, params);
  return result.rows[0] || null;
}

export async function getAll(sql, params = []) {
  const result = await query(sql, params);
  return result.rows;
}

export async function runQuery(sql, params = []) {
  return await query(sql, params);
}

export async function initDb() {
  await query(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT DEFAULT 'tester',
      "createdAt" TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      "createdBy" TEXT,
      "createdAt" TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS project_members (
      "projectId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      PRIMARY KEY ("projectId", "userId")
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      "projectId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT DEFAULT 'bug',
      status TEXT DEFAULT 'open',
      "clickX" REAL,
      "clickY" REAL,
      "pageUrl" TEXT,
      "screenshotPath" TEXT,
      "browserInfo" TEXT,
      "deviceInfo" TEXT,
      "assigneeId" TEXT,
      "createdAt" TIMESTAMPTZ DEFAULT NOW(),
      "updatedAt" TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  await query(`
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      "feedbackId" TEXT NOT NULL,
      "userId" TEXT NOT NULL,
      content TEXT NOT NULL,
      "createdAt" TIMESTAMPTZ DEFAULT NOW()
    )
  `);

  const adminExists = await getOne("SELECT id FROM users WHERE email = $1", ['admin@bughive.local']);

  if (!adminExists) {
    const hashedPassword = bcrypt.hashSync('admin123', 10);
    await runQuery(
      'INSERT INTO users (id, email, password, name, role) VALUES ($1, $2, $3, $4, $5)',
      [uuidv4(), 'admin@bughive.local', hashedPassword, 'Admin User', 'admin']
    );

    const adminUser = await getOne("SELECT id FROM users WHERE role = 'admin'");
    if (adminUser) {
      const projectId = uuidv4();
      await runQuery(
        'INSERT INTO projects (id, name, url, "createdBy") VALUES ($1, $2, $3, $4)',
        [projectId, 'Demo Website', 'https://example.com', adminUser.id]
      );
      await runQuery(
        'INSERT INTO project_members ("projectId", "userId") VALUES ($1, $2)',
        [projectId, adminUser.id]
      );
    }
  }
}
