const multer = require('multer');

const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);
const supportUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, callback) => {
    if (!allowedTypes.has(file.mimetype)) {
      const error = new Error('Only JPEG, PNG, WebP, and PDF attachments are supported');
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

module.exports = supportUpload;
