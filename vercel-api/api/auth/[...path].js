import bcrypt from 'bcryptjs';
import { getOne } from '../../lib/db.js';
import { generateToken, authenticate } from '../../lib/auth.js';

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }

  const path = req.url.split('?')[0].replace('/api/auth', '');

  try {
    if (path === '/login' && req.method === 'POST') {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password required' });
      }

      const user = await getOne('SELECT * FROM users WHERE email = $1', [email]);

      if (!user || !bcrypt.compareSync(password, user.password)) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const token = generateToken(user.id);

      return res.json({
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role
        }
      });
    }

    if (path === '/logout' && req.method === 'POST') {
      return res.json({ message: 'Logged out successfully' });
    }

    if (path === '/me' && req.method === 'GET') {
      const auth = await authenticate(req);
      if (auth.error) {
        return res.status(auth.status).json({ error: auth.error });
      }
      return res.json({ user: auth.user });
    }

    return res.status(404).json({ error: 'Not found' });
  } catch (err) {
    console.error('Auth error:', err);
    return res.status(500).json({ error: err.message });
  }
}
