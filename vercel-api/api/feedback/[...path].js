import { v4 as uuidv4 } from 'uuid';
import { getOne, getAll, runQuery } from '../../lib/db.js';
import { authenticate } from '../../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const pathParts = req.url.split('?')[0].replace('/api/feedback', '').split('/').filter(Boolean);

  try {
    const auth = await authenticate(req);
    if (auth.error) {
      return res.status(auth.status).json({ error: auth.error });
    }

    const isStats = pathParts[0] === 'stats';
    const isByUrl = pathParts[0] === 'by-url';
    const feedbackId = !isStats && !isByUrl && pathParts[0] ? pathParts[0] : null;
    const isComments = pathParts[1] === 'comments';

    if (req.method === 'GET' && isStats) {
      let whereClause = '1=1';
      const params = [];
      let paramIndex = 1;

      if (auth.user.role !== 'admin') {
        const userProjectIds = (await getAll(
          'SELECT "projectId" FROM project_members WHERE "userId" = $1',
          [auth.user.id]
        )).map(p => p.projectId);

        if (userProjectIds.length > 0) {
          const placeholders = userProjectIds.map((_, i) => `$${paramIndex + i}`).join(',');
          whereClause += ` AND ("projectId" IN (${placeholders}) OR "userId" = $${paramIndex + userProjectIds.length})`;
          params.push(...userProjectIds, auth.user.id);
          paramIndex += userProjectIds.length + 1;
        }
      }

      const stats = await getOne(`
        SELECT
          COUNT(*) as total,
          SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) as open,
          SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as "inProgress",
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
          SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed
        FROM feedback
        WHERE ${whereClause}
      `, params);

      return res.json({ stats: stats || { total: 0, open: 0, inProgress: 0, completed: 0, closed: 0 } });
    }

    if (req.method === 'GET' && isByUrl) {
      const url = req.query.url;
      const projectId = req.query.projectId;

      if (!url || !projectId) {
        return res.status(400).json({ error: 'URL and projectId required' });
      }

      const feedback = await getAll(`
        SELECT f.*, u.name as "authorName"
        FROM feedback f
        LEFT JOIN users u ON f."userId" = u.id
        WHERE f."pageUrl" LIKE $1 AND f."projectId" = $2
        ORDER BY f."createdAt" DESC
      `, [`%${url}%`, projectId]);

      return res.json({ feedback });
    }

    if (req.method === 'GET' && feedbackId && !isComments) {
      const feedback = await getOne(`
        SELECT f.*,
          u.name as "authorName", u.email as "authorEmail",
          p.name as "projectName", p.url as "projectUrl",
          a.name as "assigneeName", a.email as "assigneeEmail"
        FROM feedback f
        LEFT JOIN users u ON f."userId" = u.id
        LEFT JOIN projects p ON f."projectId" = p.id
        LEFT JOIN users a ON f."assigneeId" = a.id
        WHERE f.id = $1
      `, [feedbackId]);

      if (!feedback) {
        return res.status(404).json({ error: 'Feedback not found' });
      }

      const comments = await getAll(`
        SELECT c.*, u.name as "authorName", u.email as "authorEmail"
        FROM comments c
        LEFT JOIN users u ON c."userId" = u.id
        WHERE c."feedbackId" = $1
        ORDER BY c."createdAt" ASC
      `, [feedbackId]);

      return res.json({ feedback: { ...feedback, comments } });
    }

    if (req.method === 'GET' && feedbackId && isComments) {
      const comments = await getAll(`
        SELECT c.*, u.name as "authorName", u.email as "authorEmail"
        FROM comments c
        LEFT JOIN users u ON c."userId" = u.id
        WHERE c."feedbackId" = $1
        ORDER BY c."createdAt" ASC
      `, [feedbackId]);

      return res.json({ comments });
    }

    if (req.method === 'POST' && feedbackId && isComments) {
      const { content } = req.body;

      if (!content) {
        return res.status(400).json({ error: 'Comment content required' });
      }

      const feedback = await getOne('SELECT id FROM feedback WHERE id = $1', [feedbackId]);
      if (!feedback) {
        return res.status(404).json({ error: 'Feedback not found' });
      }

      const commentId = uuidv4();
      await runQuery(
        'INSERT INTO comments (id, "feedbackId", "userId", content) VALUES ($1, $2, $3, $4)',
        [commentId, feedbackId, auth.user.id, content]
      );

      const comment = await getOne(`
        SELECT c.*, u.name as "authorName", u.email as "authorEmail"
        FROM comments c
        LEFT JOIN users u ON c."userId" = u.id
        WHERE c.id = $1
      `, [commentId]);

      return res.json({ comment });
    }

    if (req.method === 'GET' && !feedbackId) {
      const { status, projectId, search, page = 1, limit = 20 } = req.query;

      let whereClause = '1=1';
      const params = [];
      let paramIndex = 1;

      if (status && status !== 'all') {
        whereClause += ` AND f.status = $${paramIndex++}`;
        params.push(status);
      }

      if (projectId) {
        whereClause += ` AND f."projectId" = $${paramIndex++}`;
        params.push(projectId);
      }

      if (search) {
        whereClause += ` AND (f.title ILIKE $${paramIndex} OR f.description ILIKE $${paramIndex + 1})`;
        params.push(`%${search}%`, `%${search}%`);
        paramIndex += 2;
      }

      if (auth.user.role !== 'admin') {
        const userProjectIds = (await getAll(
          'SELECT "projectId" FROM project_members WHERE "userId" = $1',
          [auth.user.id]
        )).map(p => p.projectId);

        if (userProjectIds.length > 0) {
          const placeholders = userProjectIds.map((_, i) => `$${paramIndex + i}`).join(',');
          whereClause += ` AND (f."projectId" IN (${placeholders}) OR f."userId" = $${paramIndex + userProjectIds.length})`;
          params.push(...userProjectIds, auth.user.id);
          paramIndex += userProjectIds.length + 1;
        }
      }

      const offset = (parseInt(page) - 1) * parseInt(limit);

      const countResult = await getOne(
        `SELECT COUNT(*) as total FROM feedback f WHERE ${whereClause}`,
        params
      );
      const total = parseInt(countResult?.total || 0);

      const feedbackList = await getAll(`
        SELECT f.*,
          u.name as "authorName", u.email as "authorEmail",
          p.name as "projectName",
          a.name as "assigneeName"
        FROM feedback f
        LEFT JOIN users u ON f."userId" = u.id
        LEFT JOIN projects p ON f."projectId" = p.id
        LEFT JOIN users a ON f."assigneeId" = a.id
        WHERE ${whereClause}
        ORDER BY f."createdAt" DESC
        LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
      `, [...params, parseInt(limit), parseInt(offset)]);

      return res.json({
        feedback: feedbackList,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total,
          pages: Math.ceil(total / parseInt(limit))
        }
      });
    }

    if (req.method === 'POST' && !feedbackId) {
      const { projectId, title, description, type, clickX, clickY, pageUrl, screenshotPath, browserInfo, deviceInfo } = req.body;

      if (!projectId) {
        return res.status(400).json({ error: 'Project ID is required' });
      }
      if (!title) {
        return res.status(400).json({ error: 'Title is required' });
      }

      const id = uuidv4();
      const now = new Date().toISOString();

      await runQuery(`
        INSERT INTO feedback (
          id, "projectId", "userId", title, description, type,
          "clickX", "clickY", "pageUrl", "screenshotPath", "browserInfo", "deviceInfo",
          "createdAt", "updatedAt"
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      `, [
        id, projectId, auth.user.id, title, description || '', type || 'bug',
        clickX, clickY, pageUrl, screenshotPath, browserInfo, deviceInfo,
        now, now
      ]);

      const feedback = await getOne(`
        SELECT f.*, u.name as "authorName", p.name as "projectName"
        FROM feedback f
        LEFT JOIN users u ON f."userId" = u.id
        LEFT JOIN projects p ON f."projectId" = p.id
        WHERE f.id = $1
      `, [id]);

      return res.json({ feedback });
    }

    if (req.method === 'PUT' && feedbackId) {
      const { title, description, type, status, assigneeId } = req.body;

      const existing = await getOne('SELECT id FROM feedback WHERE id = $1', [feedbackId]);
      if (!existing) {
        return res.status(404).json({ error: 'Feedback not found' });
      }

      const updates = [];
      const params = [];
      let paramIndex = 1;

      if (title) {
        updates.push(`title = $${paramIndex++}`);
        params.push(title);
      }
      if (description !== undefined) {
        updates.push(`description = $${paramIndex++}`);
        params.push(description);
      }
      if (type) {
        updates.push(`type = $${paramIndex++}`);
        params.push(type);
      }
      if (status) {
        updates.push(`status = $${paramIndex++}`);
        params.push(status);
      }
      if (assigneeId !== undefined) {
        updates.push(`"assigneeId" = $${paramIndex++}`);
        params.push(assigneeId || null);
      }

      if (updates.length > 0) {
        updates.push(`"updatedAt" = $${paramIndex++}`);
        params.push(new Date().toISOString());
        params.push(feedbackId);
        await runQuery(
          `UPDATE feedback SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
          params
        );
      }

      const feedback = await getOne(`
        SELECT f.*, u.name as "authorName", p.name as "projectName"
        FROM feedback f
        LEFT JOIN users u ON f."userId" = u.id
        LEFT JOIN projects p ON f."projectId" = p.id
        WHERE f.id = $1
      `, [feedbackId]);

      return res.json({ feedback });
    }

    if (req.method === 'DELETE' && feedbackId) {
      if (auth.user.role !== 'admin') {
        const feedback = await getOne('SELECT "userId" FROM feedback WHERE id = $1', [feedbackId]);
        if (!feedback || feedback.userId !== auth.user.id) {
          return res.status(403).json({ error: 'Not authorized to delete this feedback' });
        }
      }

      await runQuery('DELETE FROM comments WHERE "feedbackId" = $1', [feedbackId]);
      await runQuery('DELETE FROM feedback WHERE id = $1', [feedbackId]);

      return res.json({ message: 'Feedback deleted successfully' });
    }

    return res.status(404).json({ error: 'Not found' });
  } catch (err) {
    console.error('Feedback error:', err);
    return res.status(500).json({ error: err.message });
  }
}
