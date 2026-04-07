import express from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getOne, getAll, runQuery } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

router.get('/', authenticateToken, async (req, res) => {
  try {
    const { status, projectId, search, page = 1, limit = 20 } = req.query;
    
    let whereClause = '1=1';
    const params = [];

    if (status && status !== 'all') {
      whereClause += ' AND f.status = ?';
      params.push(status);
    }

    if (projectId) {
      whereClause += ' AND f.projectId = ?';
      params.push(projectId);
    }

    if (search) {
      whereClause += ' AND (f.title LIKE ? OR f.description LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    if (req.user.role !== 'admin') {
      const userProjectIds = (await getAll(
        'SELECT projectId FROM project_members WHERE userId = ?',
        [req.user.id]
      )).map(p => p.projectId);
      
      if (userProjectIds.length > 0) {
        const placeholders = userProjectIds.map(() => '?').join(',');
        whereClause += ` AND (f.projectId IN (${placeholders}) OR f.userId = ?)`;
        params.push(...userProjectIds, req.user.id);
      }
    }

    const offset = (page - 1) * limit;
    
    const countResult = await getOne(`SELECT COUNT(*) as total FROM feedback f WHERE ${whereClause}`, params);
    const total = countResult ? countResult.total : 0;

    const feedback = await getAll(`
      SELECT f.*, 
        u.name as authorName, u.email as authorEmail,
        p.name as projectName,
        a.name as assigneeName
      FROM feedback f
      LEFT JOIN users u ON f.userId = u.id
      LEFT JOIN projects p ON f.projectId = p.id
      LEFT JOIN users a ON f.assigneeId = a.id
      WHERE ${whereClause}
      ORDER BY f.createdAt DESC
      LIMIT ? OFFSET ?
    `, [...params, parseInt(limit), parseInt(offset)]);

    res.json({
      feedback,
      pagination: {
        page: parseInt(page),
        limit: parseInt(limit),
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/stats', authenticateToken, async (req, res) => {
  try {
    let whereClause = '1=1';
    const params = [];

    if (req.user.role !== 'admin') {
      const userProjectIds = (await getAll(
        'SELECT projectId FROM project_members WHERE userId = ?',
        [req.user.id]
      )).map(p => p.projectId);
      
      if (userProjectIds.length > 0) {
        const placeholders = userProjectIds.map(() => '?').join(',');
        whereClause += ` AND (projectId IN (${placeholders}) OR userId = ?)`;
        params.push(...userProjectIds, req.user.id);
      }
    }

    const stats = await getOne(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'open' THEN 1 ELSE 0 END) as open,
        SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as inProgress,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
        SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed
      FROM feedback
      WHERE ${whereClause}
    `, params);

    res.json({ stats: stats || { total: 0, open: 0, inProgress: 0, completed: 0, closed: 0 } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/by-url', authenticateToken, async (req, res) => {
  try {
    console.log('[by-url] Request received for url:', req.query.url, 'projectId:', req.query.projectId);
    const { url, projectId } = req.query;
    
    if (!url || !projectId) {
      return res.status(400).json({ error: 'URL and projectId required' });
    }

    const feedback = await getAll(`
      SELECT f.*, u.name as authorName
      FROM feedback f
      LEFT JOIN users u ON f.userId = u.id
      WHERE f.pageUrl LIKE ? AND f.projectId = ?
      ORDER BY f.createdAt DESC
    `, [`%${url}%`, projectId]);

    console.log('[by-url] Found feedback:', feedback.length);
    res.json({ feedback });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const feedback = await getOne(`
      SELECT f.*, 
        u.name as authorName, u.email as authorEmail,
        p.name as projectName, p.url as projectUrl,
        a.name as assigneeName, a.email as assigneeEmail
      FROM feedback f
      LEFT JOIN users u ON f.userId = u.id
      LEFT JOIN projects p ON f.projectId = p.id
      LEFT JOIN users a ON f.assigneeId = a.id
      WHERE f.id = ?
    `, [id]);

    if (!feedback) {
      return res.status(404).json({ error: 'Feedback not found' });
    }

    const comments = await getAll(`
      SELECT c.*, u.name as authorName, u.email as authorEmail
      FROM comments c
      LEFT JOIN users u ON c.userId = u.id
      WHERE c.feedbackId = ?
      ORDER BY c.createdAt ASC
    `, [id]);

    res.json({ feedback: { ...feedback, comments } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/', authenticateToken, async (req, res) => {
  try {
    const { projectId, title, description, type, clickX, clickY, pageUrl, screenshotPath, browserInfo, deviceInfo } = req.body;

    console.log('[Feedback] POST received - projectId:', projectId, 'title:', title);
    console.log('[Feedback] Full body:', JSON.stringify(req.body).substring(0, 500));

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
        id, projectId, userId, title, description, type,
        clickX, clickY, pageUrl, screenshotPath, browserInfo, deviceInfo,
        createdAt, updatedAt
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `, [
      id, projectId, req.user.id, title, description || '', type || 'bug',
      clickX, clickY, pageUrl, screenshotPath, browserInfo, deviceInfo,
      now, now
    ]);

    const feedback = await getOne(`
      SELECT f.*, u.name as authorName, p.name as projectName
      FROM feedback f
      LEFT JOIN users u ON f.userId = u.id
      LEFT JOIN projects p ON f.projectId = p.id
      WHERE f.id = ?
    `, [id]);

    res.json({ feedback });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.put('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { title, description, type, status, assigneeId } = req.body;

    const existing = await getOne('SELECT id FROM feedback WHERE id = ?', [id]);
    if (!existing) {
      return res.status(404).json({ error: 'Feedback not found' });
    }

    const updates = [];
    const params = [];

    if (title) {
      updates.push('title = ?');
      params.push(title);
    }
    if (description !== undefined) {
      updates.push('description = ?');
      params.push(description);
    }
    if (type) {
      updates.push('type = ?');
      params.push(type);
    }
    if (status) {
      updates.push('status = ?');
      params.push(status);
    }
    if (assigneeId !== undefined) {
      updates.push('assigneeId = ?');
      params.push(assigneeId || null);
    }

    if (updates.length > 0) {
      updates.push('updatedAt = ?');
      params.push(new Date().toISOString());
      params.push(id);
      await runQuery(`UPDATE feedback SET ${updates.join(', ')} WHERE id = ?`, params);
    }

    const feedback = await getOne(`
      SELECT f.*, u.name as authorName, p.name as projectName
      FROM feedback f
      LEFT JOIN users u ON f.userId = u.id
      LEFT JOIN projects p ON f.projectId = p.id
      WHERE f.id = ?
    `, [id]);

    res.json({ feedback });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    if (req.user.role !== 'admin') {
      const feedback = await getOne('SELECT userId FROM feedback WHERE id = ?', [id]);
      if (!feedback || feedback.userId !== req.user.id) {
        return res.status(403).json({ error: 'Not authorized to delete this feedback' });
      }
    }

    await runQuery('DELETE FROM comments WHERE feedbackId = ?', [id]);
    await runQuery('DELETE FROM feedback WHERE id = ?', [id]);

    res.json({ message: 'Feedback deleted successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:id/comments', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;

    const comments = await getAll(`
      SELECT c.*, u.name as authorName, u.email as authorEmail
      FROM comments c
      LEFT JOIN users u ON c.userId = u.id
      WHERE c.feedbackId = ?
      ORDER BY c.createdAt ASC
    `, [id]);

    res.json({ comments });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/:id/comments', authenticateToken, async (req, res) => {
  try {
    const { id } = req.params;
    const { content } = req.body;

    if (!content) {
      return res.status(400).json({ error: 'Comment content required' });
    }

    const feedback = await getOne('SELECT id FROM feedback WHERE id = ?', [id]);
    if (!feedback) {
      return res.status(404).json({ error: 'Feedback not found' });
    }

    const commentId = uuidv4();
    await runQuery('INSERT INTO comments (id, feedbackId, userId, content) VALUES (?, ?, ?, ?)', [
      commentId, id, req.user.id, content
    ]);

    const comment = await getOne(`
      SELECT c.*, u.name as authorName, u.email as authorEmail
      FROM comments c
      LEFT JOIN users u ON c.userId = u.id
      WHERE c.id = ?
    `, [commentId]);

    res.json({ comment });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
