const fs = require('fs');
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');
const archiver = require('archiver');

async function createTestZip(zipPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => resolve());
    archive.on('error', err => reject(err));

    archive.pipe(output);

    const pkg = {
      name: 'real-acceptance-test-app',
      version: '1.0.0',
      dependencies: {
        minimist: '1.2.0'
      }
    };
    const pkgLock = {
      name: 'real-acceptance-test-app',
      version: '1.0.0',
      lockfileVersion: 2,
      requires: true,
      packages: {
        '': {
          name: 'real-acceptance-test-app',
          version: '1.0.0',
          dependencies: { minimist: '1.2.0' }
        },
        'node_modules/minimist': {
          version: '1.2.0',
          resolved: 'https://registry.npmjs.org/minimist/-/minimist-1.2.0.tgz',
          integrity: 'sha512-7WQKHGkeWvzhmzp9AnW4a/9YV+W2Yh+9Qp7B2W44w40q5bFw/L92s4zXGZ4B39Vq1oK76d29gL2k96tW+A=='
        }
      },
      dependencies: {
        minimist: {
          version: '1.2.0',
          resolved: 'https://registry.npmjs.org/minimist/-/minimist-1.2.0.tgz',
          integrity: 'sha512-7WQKHGkeWvzhmzp9AnW4a/9YV+W2Yh+9Qp7B2W44w40q5bFw/L92s4zXGZ4B39Vq1oK76d29gL2k96tW+A=='
        }
      }
    };

    archive.append(JSON.stringify(pkg, null, 2), { name: 'package.json' });
    archive.append(JSON.stringify(pkgLock, null, 2), { name: 'package-lock.json' });
    archive.finalize();
  });
}

async function run() {
  const zipPath = path.resolve(__dirname, 'test-upload-sample.zip');
  console.log('1. Creating test ZIP:', zipPath);
  await createTestZip(zipPath);

  console.log('2. Testing upload through Vite Proxy: http://127.0.0.1:5173/api/v1/projects/upload');
  const form = new FormData();
  form.append('project', fs.createReadStream(zipPath));

  try {
    const res = await axios.post('http://127.0.0.1:5173/api/v1/projects/upload', form, {
      headers: form.getHeaders(),
      timeout: 15000,
    });
    console.log('[SUCCESS] Status:', res.status);
    console.log('[RESPONSE DATA]:', JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error('[FAILED] Status:', err.response?.status);
    console.error('[ERROR DATA]:', err.response?.data || err.message);
  } finally {
    if (fs.existsSync(zipPath)) fs.unlinkSync(zipPath);
  }
}

run();
