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
      return new Promise((resolve) => {
        res.set(headers);
        res.sendFile(fileOf(area, key), sendOptions, (error) => {
          if (error && !res.headersSent) notFound();
          resolve();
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
