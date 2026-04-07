import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getOne, getAll, runQuery } from '../db.js';
import { authenticateToken, requireAdmin } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    let allProjects = await getAll(`SELECT p.* FROM projects p ORDER BY p.createdAt DESC`);
    
    let projects;
    if (req.user.role === 'admin') {
      projects = allProjects;
    } else {
      const userProjectIds = (await getAll(
        'SELECT projectId FROM project_members WHERE userId = ?',
        [req.user.id]
      )).map(p => p.projectId);
      
      const myProjects = (await getAll(
        'SELECT id FROM projects WHERE createdBy = ?',
        [req.user.id]
      )).map(p => p.id);
      
      const allowedIds = [...new Set([...userProjectIds, ...myProjects])];
      projects = allProjects.filter(p => allowedIds.includes(p.id));
    }

    const projectsWithMembers = await Promise.all(projects.map(async (project) => {
      const feedbackCount = (await getOne(
        'SELECT COUNT(*) as count FROM feedback WHERE projectId = ?',
        [project.id]
      ))?.count || 0;
      
      const memberCount = (await getOne(
        'SELECT COUNT(*) as count FROM project_members WHERE projectId = ?',
        [project.id]
      ))?.count || 0;
      
      const members = await getAll(`
        SELECT u.id, u.name, u.email, u.role 
        FROM users u
        INNER JOIN project_members pm ON u.id = pm.userId
        WHERE pm.projectId = ?
      `, [project.id]);
      
      return { ...project, feedbackCount, memberCount, members };
    }));

    res.json({ projects: projectsWithMembers });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { name, url, members = [] } = req.body;

    if (!name || !url) {
      return res.status(400).json({ error: 'Name and URL required' });
    }

    const id = uuidv4();
    
    await runQuery('INSERT INTO projects (id, name, url, createdBy) VALUES (?, ?, ?, ?)', [
      id, name, url, req.user.id
    ]);

    if (members.length > 0) {
      for (const userId of members) {
        await runQuery('INSERT INTO project_members (projectId, userId) VALUES (?, ?)', [id, userId]);
      }
    }

    const project = await getOne('SELECT * FROM projects WHERE id = ?', [id]);
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { name, url, members } = req.body;

    const existing = await getOne('SELECT id FROM projects WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Project not found' });
    }

    const updates = [];
    const params = [];

    if (name) {
      updates.push('name = ?');
      params.push(name);
    }
    if (url) {
      updates.push('url = ?');
      params.push(url);
    }

    if (updates.length > 0) {
      params.push(id);
      await runQuery(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    if (members !== undefined) {
      await runQuery('DELETE FROM project_members WHERE projectId = ?', [id]);
      
      if (members.length > 0) {
        for (const userId of members) {
          await runQuery('INSERT INTO project_members (projectId, userId) VALUES (?, ?)', [id, userId]);
        }
      }
    }

    const project = await getOne('SELECT * FROM projects WHERE id = ?', [id]);
    res.json({ project });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticateToken, requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;

    await runQuery('DELETE FROM feedback WHERE projectId = ?', [id]);
    await runQuery('DELETE FROM project_members WHERE projectId = ?', [id]);
    await runQuery('DELETE FROM projects WHERE id = ?', [id]);

    res.json({ message: 'Project deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function createDefaultProject() {
  const projects = await getAll('SELECT id FROM projects');
  if (projects.length === 0) {
    const adminUser = await getOne("SELECT id FROM users WHERE role = 'admin'");
    
    if (adminUser) {
      const id = uuidv4();
      await runQuery('INSERT INTO projects (id, name, url, createdBy) VALUES (?, ?, ?, ?)', [
        id, 'Demo Website', 'https://example.com', adminUser.id
      ]);
      await runQuery('INSERT INTO project_members (projectId, userId) VALUES (?, ?)', [id, adminUser.id]);
      console.log('Default project created: Demo Website');
    }
  }
}

export default router;
export { createDefaultProject };
