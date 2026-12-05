const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { v4: uuidv4 } = require('uuid');
const uploadDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
const ALLOWED_MIME = new Set(['image/jpeg', 'image/png']);
const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png']);
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    cb(null, `${uuidv4()}${ALLOWED_EXT.has(ext) ? ext : '.jpg'}`);
  },
});
const uploadListingPhoto = multer({
  storage, limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!ALLOWED_MIME.has(file.mimetype) || !ALLOWED_EXT.has(ext)) {
      const err = new Error('Use a JPG or PNG up to 10 MB'); err.statusCode = 400; return cb(err);
    }
    cb(null, true);
  },
});
const EVIDENCE_MIME = new Set(['image/jpeg', 'image/png', 'application/pdf']);
const EVIDENCE_EXT = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
const uploadEvidence = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      cb(null, `evidence-${uuidv4()}${EVIDENCE_EXT.has(ext) ? ext : '.jpg'}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!EVIDENCE_MIME.has(file.mimetype) || !EVIDENCE_EXT.has(ext)) {
      const err = new Error('Use a JPG, PNG, or PDF up to 10 MB'); err.statusCode = 400; return cb(err);
    }
    cb(null, true);
  },
});

module.exports = { uploadListingPhoto, uploadEvidence, uploadDir };
