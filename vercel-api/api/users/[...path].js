import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { getOne, getAll, runQuery } from '../../lib/db.js';
import { authenticate, requireAdmin } from '../../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const pathParts = req.url.split('?')[0].replace('/api/users', '').split('/').filter(Boolean);
  const userId = pathParts[0] || null;

  try {
    const auth = await authenticate(req);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const adminCheck = requireAdmin(auth.user);
    if (adminCheck) {
      return res.status(adminCheck.status).json({ error: adminCheck.error });
    }

    if (req.method === 'GET' && !userId) {
      const users = await getAll('SELECT id, email, name, role, "createdAt" FROM users ORDER BY "createdAt" DESC');

      const usersWithProjects = await Promise.all(users.map(async (user) => {
        const userProjects = await getAll(`
          SELECT p.id, p.name
          FROM projects p
          INNER JOIN project_members pm ON p.id = pm."projectId"
          WHERE pm."userId" = $1
        `, [user.id]);
        return { ...user, projects: userProjects };
      }));

      return res.json({ users: usersWithProjects });
    }

    if (req.method === 'POST' && !userId) {
      const { email, password, name, role, projects = [] } = req.body;

      if (!email || !password || !name) {
        return res.status(400).json({ error: 'Email, password, and name required' });
      }

      const existing = await getOne('SELECT id FROM users WHERE email = $1', [email]);
      if (existing) {
        return res.status(400).json({ error: 'Email already exists' });
      }

      const hashedPassword = bcrypt.hashSync(password, 10);
      const id = uuidv4();

      await runQuery(
        'INSERT INTO users (id, email, password, name, role) VALUES ($1, $2, $3, $4, $5)',
        [id, email, hashedPassword, name, role || 'tester']
      );

      if (projects.length > 0) {
        for (const projectId of projects) {
          await runQuery(
            'INSERT INTO project_members ("projectId", "userId") VALUES ($1, $2)',
            [projectId, id]
          );
        }
      }

      const userProjects = await getAll(`
        SELECT p.id, p.name
        FROM projects p
        INNER JOIN project_members pm ON p.id = pm."projectId"
        WHERE pm."userId" = $1
      `, [id]);

      const user = await getOne('SELECT id, email, name, role, "createdAt" FROM users WHERE id = $1', [id]);
      return res.json({ user: { ...user, projects: userProjects } });
    }

    if (req.method === 'PUT' && userId) {
      const { email, name, role, password, projects } = req.body;

      const existing = await getOne('SELECT id FROM users WHERE id = $1', [userId]);
      if (!existing) {
        return res.status(404).json({ error: 'User not found' });
      }

      const updates = [];
      const params = [];
      let paramIndex = 1;

      if (email) {
        updates.push(`email = $${paramIndex++}`);
        params.push(email);
      }
      if (name) {
        updates.push(`name = $${paramIndex++}`);
        params.push(name);
      }
      if (role) {
        updates.push(`role = $${paramIndex++}`);
        params.push(role);
      }
      if (password) {
        updates.push(`password = $${paramIndex++}`);
        params.push(bcrypt.hashSync(password, 10));
      }

      if (updates.length > 0) {
        params.push(userId);
        await runQuery(
          `UPDATE users SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
          params
        );
      }

      if (projects !== undefined) {
        await runQuery('DELETE FROM project_members WHERE "userId" = $1', [userId]);
        for (const projectId of projects) {
          await runQuery(
            'INSERT INTO project_members ("projectId", "userId") VALUES ($1, $2)',
            [projectId, userId]
          );
        }
      }

      const userProjects = await getAll(`
        SELECT p.id, p.name
        FROM projects p
        INNER JOIN project_members pm ON p.id = pm."projectId"
        WHERE pm."userId" = $1
      `, [userId]);

      const user = await getOne('SELECT id, email, name, role, "createdAt" FROM users WHERE id = $1', [userId]);
      return res.json({ user: { ...user, projects: userProjects } });
    }

    if (req.method === 'DELETE' && userId) {
      if (auth.user.id === userId) {
        return res.status(400).json({ error: 'Cannot delete your own account' });
      }

      await runQuery('DELETE FROM project_members WHERE "userId" = $1', [userId]);
      await runQuery('DELETE FROM comments WHERE "userId" = $1', [userId]);
      await runQuery('DELETE FROM feedback WHERE "userId" = $1', [userId]);
      await runQuery('DELETE FROM users WHERE id = $1', [userId]);
      return res.json({ message: 'User deleted successfully' });
    }

    return res.status(404).json({ error: 'Not found' });
  } catch (err) {
    console.error('Users error:', err);
    return res.status(500).json({ error: err.message });
  }
}
