const fs = require('fs');
const path = require('path');

// Files in two folders on this server. The folders must be on a disk that survives a restart and a new deploy.
function createFolderStorage({ publicDir, privateDir }) {
  const folders = { public: publicDir, private: privateDir };
  const fileOf = (area, key) => path.join(folders[area], key);

  return {
    async save(area, key, buffer) {
      await fs.promises.mkdir(folders[area], { recursive: true });
      await fs.promises.writeFile(fileOf(area, key), buffer, { flag: 'wx' });
    },
    send(res, area, key, { headers = {}, sendOptions = {}, notFound }) {
      return new Promise((resolve, reject) => {
        res.set(headers);
        res.sendFile(fileOf(area, key), sendOptions, (error) => {
          // A visitor who left, or a reply already under way, needs nothing more.
          if (!error || res.headersSent || error.code === 'ECONNABORTED') return resolve();
          // Missing (404). Anything else, such as a folder the server may not read, is an error the log must show.
          if (error.status === 404 || error.statusCode === 404 || error.code === 'ENOENT') {
            notFound();
            return resolve();
          }
          return reject(error);
        });
      });
    },
    async remove(area, key) {
      await fs.promises.unlink(fileOf(area, key)).catch((error) => {
        if (error.code !== 'ENOENT') throw error;
      });
    },
  };
}

module.exports = { createFolderStorage };
