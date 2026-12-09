const path = require('path');
const { createFolderStorage } = require('./folders');

const AREAS = new Set(['public', 'private']);
// Keys are file names we made (a UUID and an extension), never a path.
const plainName = (key) => typeof key === 'string' && /^[\w.-]+$/.test(key) && !key.includes('..');

function checked(backend) {
  const check = (area) => {
    if (!AREAS.has(area)) throw new Error(`Unknown storage area ${area}`);
  };
  return {
    async save(area, key, buffer, contentType) {
      check(area);
      if (!plainName(key)) throw Object.assign(new Error('Invalid file name'), { status: 400 });
      return backend.save(area, key, buffer, contentType);
    },
    async send(res, area, key, options) {
      check(area);
      if (!plainName(key)) return options.notFound();
      return backend.send(res, area, key, options);
    },
    async remove(area, key) {
      check(area);
      if (plainName(key)) await backend.remove(area, key);
    },
  };
}

function createStorage(env = process.env) {
  const kind = env.STORAGE || 'folders';
  if (kind === 's3') return checked(require('./s3').s3FromSettings(env));
  if (kind !== 'folders') throw new Error('STORAGE must be "folders" or "s3"');
  const root = path.join(__dirname, '..', '..');
  return checked(createFolderStorage({
    publicDir: path.resolve(env.UPLOAD_DIR || path.join(root, 'uploads')),
    privateDir: path.resolve(env.PRIVATE_UPLOAD_DIR || path.join(root, 'private-uploads')),
  }));
}

module.exports = createStorage();
module.exports.createStorage = createStorage;
module.exports.checked = checked;
