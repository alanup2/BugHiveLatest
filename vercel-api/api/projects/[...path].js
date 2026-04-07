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

  const pathParts = req.url.split('?')[0].replace('/api/projects', '').split('/').filter(Boolean);
  const projectId = pathParts[0] || null;

  try {
    const auth = await authenticate(req);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    if (req.method === 'GET' && !projectId) {
      const allProjects = await getAll('SELECT * FROM projects ORDER BY "createdAt" DESC');

      let projects;
      if (auth.user.role === 'admin') {
        projects = allProjects;
      } else {
        const userProjectIds = (await getAll(
          'SELECT "projectId" FROM project_members WHERE "userId" = $1',
          [auth.user.id]
        )).map(p => p.projectId);

        const myProjects = (await getAll(
          'SELECT id FROM projects WHERE "createdBy" = $1',
          [auth.user.id]
        )).map(p => p.id);

        const allowedIds = [...new Set([...userProjectIds, ...myProjects])];
        projects = allProjects.filter(p => allowedIds.includes(p.id));
      }

      const projectsWithMembers = await Promise.all(projects.map(async (project) => {
        const feedbackCount = (await getOne(
          'SELECT COUNT(*) as count FROM feedback WHERE "projectId" = $1',
          [project.id]
        ))?.count || 0;

        const memberCount = (await getOne(
          'SELECT COUNT(*) as count FROM project_members WHERE "projectId" = $1',
          [project.id]
        ))?.count || 0;

        const members = await getAll(`
          SELECT u.id, u.name, u.email, u.role
          FROM users u
          INNER JOIN project_members pm ON u.id = pm."userId"
          WHERE pm."projectId" = $1
        `, [project.id]);

        return { ...project, feedbackCount: parseInt(feedbackCount), memberCount: parseInt(memberCount), members };
      }));

      return res.json({ projects: projectsWithMembers });
    }

    if (req.method === 'POST' && !projectId) {
      const adminCheck = requireAdmin(auth.user);
      if (adminCheck) {
        return res.status(adminCheck.status).json({ error: adminCheck.error });
      }

      const { name, url, members = [] } = req.body;

      if (!name || !url) {
        return res.status(400).json({ error: 'Name and URL required' });
      }

      const id = uuidv4();

      await runQuery(
        'INSERT INTO projects (id, name, url, "createdBy") VALUES ($1, $2, $3, $4)',
        [id, name, url, auth.user.id]
      );

      if (members.length > 0) {
        for (const userId of members) {
          await runQuery(
            'INSERT INTO project_members ("projectId", "userId") VALUES ($1, $2)',
            [id, userId]
          );
        }
      }

      const project = await getOne('SELECT * FROM projects WHERE id = $1', [id]);
      return res.json({ project });
    }

    if (req.method === 'PUT' && projectId) {
      const adminCheck = requireAdmin(auth.user);
      if (adminCheck) {
        return res.status(adminCheck.status).json({ error: adminCheck.error });
      }

      const { name, url, members } = req.body;

      const existing = await getOne('SELECT id FROM projects WHERE id = $1', [projectId]);
      if (!existing) {
        return res.status(404).json({ error: 'Project not found' });
      }

      const updates = [];
      const params = [];
      let paramIndex = 1;

      if (name) {
        updates.push(`name = $${paramIndex++}`);
        params.push(name);
      }
      if (url) {
        updates.push(`url = $${paramIndex++}`);
        params.push(url);
      }

      if (updates.length > 0) {
        params.push(projectId);
        await runQuery(`UPDATE projects SET ${updates.join(', ')} WHERE id = $${paramIndex}`, params);
      }

      if (members !== undefined) {
        await runQuery('DELETE FROM project_members WHERE "projectId" = $1', [projectId]);
        for (const userId of members) {
          await runQuery(
            'INSERT INTO project_members ("projectId", "userId") VALUES ($1, $2)',
            [projectId, userId]
          );
        }
      }

      const project = await getOne('SELECT * FROM projects WHERE id = $1', [projectId]);
      return res.json({ project });
    }

    if (req.method === 'DELETE' && projectId) {
      const adminCheck = requireAdmin(auth.user);
      if (adminCheck) {
        return res.status(adminCheck.status).json({ error: adminCheck.error });
      }

      await runQuery('DELETE FROM feedback WHERE "projectId" = $1', [projectId]);
      await runQuery('DELETE FROM project_members WHERE "projectId" = $1', [projectId]);
      await runQuery('DELETE FROM projects WHERE id = $1', [projectId]);

      return res.json({ message: 'Project deleted successfully' });
    }

    return res.status(404).json({ error: 'Not found' });
  } catch (err) {
    console.error('Projects error:', err);
    return res.status(500).json({ error: err.message });
  }
}
