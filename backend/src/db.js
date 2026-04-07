import { createClient } from '@libsql/client';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';

let db = null;

async function initDb() {
  const databaseUrl = process.env.TURSO_DATABASE_URL || 'file:local.db';
  const authToken = process.env.TURSO_AUTH_TOKEN;

  db = createClient({
    url: databaseUrl,
    ...(authToken && { authToken })
  });

  // Create tables
  await db.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT DEFAULT 'tester',
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      url TEXT NOT NULL,
      createdBy TEXT,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS project_members (
      projectId TEXT NOT NULL,
      userId TEXT NOT NULL,
      PRIMARY KEY (projectId, userId)
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS feedback (
      id TEXT PRIMARY KEY,
      projectId TEXT NOT NULL,
      userId TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      type TEXT DEFAULT 'bug',
      status TEXT DEFAULT 'open',
      clickX REAL,
      clickY REAL,
      pageUrl TEXT,
      screenshotPath TEXT,
      browserInfo TEXT,
      deviceInfo TEXT,
      assigneeId TEXT,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP,
      updatedAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      feedbackId TEXT NOT NULL,
      userId TEXT NOT NULL,
      content TEXT NOT NULL,
      createdAt TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Create default admin user
  try {
    const result = await db.execute({
      sql: 'SELECT id FROM users WHERE email = ?',
      args: ['admin@bughive.local']
    });

    if (!result.rows || result.rows.length === 0) {
      const hashedPassword = bcrypt.hashSync('admin123', 10);
      await db.execute({
        sql: 'INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
        args: [uuidv4(), 'admin@bughive.local', hashedPassword, 'Admin User', 'admin']
      });
      console.log('Default admin user created: admin@bughive.local / admin123');
    }
  } catch (err) {
    console.log('Admin user already exists or error checking:', err.message);
  }

  console.log('Database initialized with Turso');
  return db;
}

async function runQuery(sql, params = []) {
  return db.execute({ sql, args: params });
}

async function getOne(sql, params = []) {
  const result = await db.execute({ sql, args: params });
  return result.rows?.[0] || null;
}

async function getAll(sql, params = []) {
  const result = await db.execute({ sql, args: params });
  return result.rows || [];
}

function saveDb() {
  // No-op for Turso (automatically persisted)
}

export { initDb, runQuery, getOne, getAll, saveDb };
