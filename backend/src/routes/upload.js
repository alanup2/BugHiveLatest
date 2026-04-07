import express from 'express';
import multer from 'multer';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { fileURLToPath } from 'url';
import fs from 'fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.join(__dirname, '..', '..', 'uploads');

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.png';
    cb(null, `${uuidv4()}${ext}`);
  }
});

const upload = multer({ 
  storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files allowed'));
    }
  }
});

const router = express.Router();

router.post('/screenshot', (req, res) => {
  const contentType = req.headers['content-type'] || '';

  if (contentType.includes('application/json')) {
    const { image, filename } = req.body || {};

    if (!image) {
      return res.status(400).json({ error: 'No image provided' });
    }

    const matches = image.match(/^data:image\/(\w+);base64,(.+)$/);
    if (!matches) {
      return res.status(400).json({ error: 'Invalid image format. Expected base64 data URL.' });
    }

    const ext = matches[1] === 'jpeg' ? 'jpg' : matches[1];
    const base64Data = matches[2];
    const buffer = Buffer.from(base64Data, 'base64');

    if (buffer.length > 10 * 1024 * 1024) {
      return res.status(400).json({ error: 'Image too large (max 10MB)' });
    }

    const savedFilename = `${uuidv4()}.${ext}`;
    const filePath = path.join(uploadDir, savedFilename);

    try {
      fs.writeFileSync(filePath, buffer);
    } catch (err) {
      console.error('File write error:', err.message);
      return res.status(500).json({ error: 'Failed to save image' });
    }

    const screenshotPath = `/uploads/${savedFilename}`;
    return res.json({ path: screenshotPath, filename: savedFilename });
  }

  upload.single('screenshot')(req, res, (err) => {
    if (err) {
      return res.status(400).json({ error: err.message });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'No file uploaded' });
    }
    const screenshotPath = `/uploads/${req.file.filename}`;
    res.json({ path: screenshotPath, filename: req.file.filename });
  });
});

export default router;
