const { pipeline } = require('stream/promises');
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');

// Files in one private bucket of an S3-compatible service (Cloudflare R2, DigitalOcean Spaces, Backblaze B2, Amazon S3).
// Nothing in the bucket is public: the API sends every file, after the same checks as with folders.
const keyOf = (area, key) => `${area}/${key}`;
// Only a missing file. A missing bucket (NoSuchBucket, also 404) is a setting error and must show up as one.
const missing = (error) => error?.name === 'NoSuchKey' || error?.name === 'NotFound';
// A network error such as ECONNRESET has a code but no syscall, which the app's error handler would answer as 400 with
// its message. The service failing is the server's problem: 500, "Internal server error".
const serverError = (error) => { throw Object.assign(error, { status: 500 }); };

function createS3Storage({ client, bucket }) {
  return {
    async save(area, key, buffer, contentType) {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: keyOf(area, key), Body: buffer, ContentType: contentType })).catch(serverError);
    },
    async send(res, area, key, { headers = {}, sendOptions = {}, notFound }) {
      let object;
      try {
        object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: keyOf(area, key) }));
      } catch (error) {
        if (missing(error)) return notFound();
        return serverError(error);
      }
      if (object.ContentType) res.set('Content-Type', object.ContentType);
      if (object.ContentLength != null) res.set('Content-Length', String(object.ContentLength));
      if (sendOptions.maxAge) res.set('Cache-Control', `public, max-age=${Math.round(parseMaxAge(sendOptions.maxAge) / 1000)}`);
      res.set(headers);
      await pipeline(object.Body, res);
    },
    async remove(area, key) {
      // S3 answers success for a key that isn't there.
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: keyOf(area, key) })).catch(serverError);
    },
  };
}

const DAY = 24 * 60 * 60 * 1000;
// Only the forms this app uses: milliseconds, or '1d'.
const parseMaxAge = (value) => (typeof value === 'number' ? value : Number.parseInt(value, 10) * DAY);

const S3_SETTINGS = ['S3_ENDPOINT', 'S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'];

function s3FromSettings(env) {
  const absent = S3_SETTINGS.filter((name) => !env[name]);
  if (absent.length) throw new Error(`STORAGE="s3" needs ${absent.join(', ')}`);
  const client = new S3Client({
    endpoint: env.S3_ENDPOINT,
    region: env.S3_REGION || 'auto',
    forcePathStyle: true,
    credentials: { accessKeyId: env.S3_ACCESS_KEY_ID, secretAccessKey: env.S3_SECRET_ACCESS_KEY },
  });
  return createS3Storage({ client, bucket: env.S3_BUCKET });
}

module.exports = { createS3Storage, s3FromSettings, S3_SETTINGS };
