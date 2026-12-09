const fs = require('fs');
const path = require('path');
const multer = require('multer');

const uploadDirectory = path.join(__dirname, '..', '..', 'uploads');
fs.mkdirSync(uploadDirectory, { recursive: true });
// Never served as a folder; controllers check who asks for a file.
const privateUploadDirectory = path.join(__dirname, '..', '..', 'private-uploads');

const imageUpload = (files, types, message) => multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files },
  fileFilter: (req, file, callback) => {
    if (!types.includes(file.mimetype)) {
      const error = new Error(message);
      error.status = 400;
      return callback(error);
    }
    callback(null, true);
  },
});

const pictures = ['image/jpeg', 'image/png', 'image/webp'];
const upload = imageUpload(10, [...pictures, 'image/gif'], 'Only JPEG, PNG, WebP, and GIF images are supported');
const khqrUpload = imageUpload(1, pictures, 'Only JPEG, PNG and WebP pictures are supported');

module.exports = { upload, khqrUpload, uploadDirectory, privateUploadDirectory };
