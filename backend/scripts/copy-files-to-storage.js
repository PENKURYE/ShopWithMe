// Copies the files already in the upload folders into the S3 bucket, once, when moving to STORAGE="s3".
// Run from backend/ with the S3 settings in .env: npm run copy-files. Safe to run again: files already there are skipped.
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { HeadObjectCommand, PutObjectCommand, S3Client } = require('@aws-sdk/client-s3');
const { S3_SETTINGS } = require('../src/storage/s3');

const TYPES = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf' };

async function copyFolder(client, bucket, area, folder, counts) {
  if (!fs.existsSync(folder)) return;
  for (const name of fs.readdirSync(folder)) {
    const file = path.join(folder, name);
    if (!fs.statSync(file).isFile()) continue;
    const Key = `${area}/${name}`;
    try {
      await client.send(new HeadObjectCommand({ Bucket: bucket, Key }));
      counts.skipped += 1;
      continue;
    } catch (error) {
      if (error?.$metadata?.httpStatusCode !== 404) throw error;
    }
    const ContentType = TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream';
    await client.send(new PutObjectCommand({ Bucket: bucket, Key, Body: fs.readFileSync(file), ContentType }));
    counts.copied += 1;
  }
}

async function main(env = process.env) {
  const absent = S3_SETTINGS.filter((name) => !env[name]);
  if (absent.length) throw new Error(`Set ${absent.join(', ')} first`);
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION || 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  const root = path.join(__dirname, '..');
  const counts = { copied: 0, skipped: 0 };
  await copyFolder(client, env.S3_BUCKET, 'public', path.resolve(env.UPLOAD_DIR || path.join(root, 'uploads')), counts);
  await copyFolder(client, env.S3_BUCKET, 'private', path.resolve(env.PRIVATE_UPLOAD_DIR || path.join(root, 'private-uploads')), counts);
  console.log(`Copied ${counts.copied} files, skipped ${counts.skipped} that were already there.`);
}

if (require.main === module) {
  main().catch((error) => { console.error('Copy failed:', error.message); process.exit(1); });
}

module.exports = { copyFolder };
