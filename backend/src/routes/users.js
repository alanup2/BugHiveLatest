import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import bcrypt from 'bcryptjs';
import { getOne, getAll, runQuery } from '../db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    if (req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Admin access required' });
    }
    
    const users = await getAll('SELECT id, email, name, role, createdAt FROM users ORDER BY createdAt DESC');
    
    const usersWithProjects = await Promise.all(users.map(async (user) => {
      const userProjects = await getAll(`
        SELECT p.id, p.name 
        FROM projects p
        INNER JOIN project_members pm ON p.id = pm.projectId
        WHERE pm.userId = ?
      `, [user.id]);
      return { ...user, projects: userProjects };
    }));
    
    res.json({ users: usersWithProjects });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { email, password, name, role, projects = [] } = req.body;

    if (!email || !password || !name) {
      return res.status(400).json({ error: 'Email, password, and name required' });
    }

    const existing = await getOne('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      return res.status(400).json({ error: 'Email already exists' });
    }

    const hashedPassword = bcrypt.hashSync(password, 10);
    const id = uuidv4();

    await runQuery('INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)', [
      id, email, hashedPassword, name, role || 'tester'
    ]);

    if (projects.length > 0) {
      for (const projectId of projects) {
        await runQuery('INSERT INTO project_members (projectId, userId) VALUES (?, ?)', [projectId, id]);
      }
    }

    const userProjects = await getAll(`
      SELECT p.id, p.name 
      FROM projects p
      INNER JOIN project_members pm ON p.id = pm.projectId
      WHERE pm.userId = ?
    `, [id]);

    const user = await getOne('SELECT id, email, name, role, createdAt FROM users WHERE id = ?', [id]);
    res.json({ user: { ...user, projects: userProjects } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { email, name, role, password, projects } = req.body;

    const existing = await getOne('SELECT id FROM users WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'User not found' });
    }

    const updates = [];
    const params = [];

    if (email) {
      updates.push('email = ?');
      params.push(email);
    }
    if (name) {
      updates.push('name = ?');
      params.push(name);
    }
    if (role) {
      updates.push('role = ?');
      params.push(role);
    }
    if (password) {
      updates.push('password = ?');
      params.push(bcrypt.hashSync(password, 10));
    }

    if (updates.length > 0) {
      params.push(id);
      await runQuery(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    if (projects !== undefined) {
      await runQuery('DELETE FROM project_members WHERE userId = ?', [id]);
      if (projects.length > 0) {
        for (const projectId of projects) {
          await runQuery('INSERT INTO project_members (projectId, userId) VALUES (?, ?)', [projectId, id]);
        }
      }
    }

    const userProjects = await getAll(`
      SELECT p.id, p.name 
      FROM projects p
      INNER JOIN project_members pm ON p.id = pm.projectId
      WHERE pm.userId = ?
    `, [id]);

    const user = await getOne('SELECT id, email, name, role, createdAt FROM users WHERE id = ?', [id]);
    res.json({ user: { ...user, projects: userProjects } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    if (req.user.id === id) {
      return res.status(400).json({ error: 'Cannot delete your own account' });
    }

    await runQuery('DELETE FROM project_members WHERE userId = ?', [id]);
    await runQuery('DELETE FROM comments WHERE userId = ?', [id]);
    await runQuery('DELETE FROM feedback WHERE userId = ?', [id]);
    await runQuery('DELETE FROM users WHERE id = ?', [id]);
    res.json({ message: 'User deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
