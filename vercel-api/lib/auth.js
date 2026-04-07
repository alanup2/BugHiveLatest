import jwt from 'jsonwebtoken';
import { getOne } from './db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'bughive-secret-key-change-in-production';

export function generateToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export async function authenticate(req) {
  const authHeader = req.headers['authorization'] || req.headers.get?.('authorization');
  const token = authHeader && authHeader.split(' ')[1];

  if (!token) {
    return { error: 'Authentication required', status: 401 };
  }

  try {
    const decoded = verifyToken(token);
    const user = await getOne(
      'SELECT id, email, name, role FROM users WHERE id = $1',
      [decoded.userId]
    );

    if (!user) {
      return { error: 'User not found', status: 401 };
    }

    return { user };
  } catch (error) {
    return { error: 'Invalid or expired token', status: 403 };
  }
}

export function requireAdmin(user) {
  if (user.role !== 'admin') {
    return { error: 'Admin access required', status: 403 };
  }
  return null;
}
