const fs = require('fs');
const path = require('path');
const archiver = require('archiver');

const scratchDir = path.resolve('C:/Users/Pratiksha/.gemini/antigravity-ide/brain/5e0c8bcb-89b7-4c4d-b372-9e90753ce8aa/scratch');
if (!fs.existsSync(scratchDir)) fs.mkdirSync(scratchDir, { recursive: true });

function createZip(filename, pkgJson, pkgLockJson) {
  return new Promise((resolve, reject) => {
    const zipPath = path.join(scratchDir, filename);
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });

    output.on('close', () => {
      console.log('Created ' + filename + ' (' + archive.pointer() + ' bytes)');
      resolve(zipPath);
    });
    archive.on('error', err => reject(err));

    archive.pipe(output);
    archive.append(JSON.stringify(pkgJson, null, 2), { name: 'package.json' });
    archive.append(JSON.stringify(pkgLockJson, null, 2), { name: 'package-lock.json' });
    archive.finalize();
  });
}

const pkgLockMinimist = {
  name: 'disposable-vuln-app',
  version: '1.0.0',
  lockfileVersion: 2,
  requires: true,
  packages: {
    '': {
      name: 'disposable-vuln-app',
      version: '1.0.0',
      dependencies: {
        minimist: '1.2.0'
      }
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

async function main() {
  await createZip('disposable-vuln-app.zip', {
    name: 'disposable-vuln-app',
    version: '1.0.0',
    scripts: {
      test: 'echo tests-passed'
    },
    dependencies: {
      minimist: '1.2.0'
    }
  }, pkgLockMinimist);

  await createZip('disposable-fail-test-app.zip', {
    name: 'disposable-fail-test-app',
    version: '1.0.0',
    scripts: {
      test: 'echo tests-failed && exit 1'
    },
    dependencies: {
      minimist: '1.2.0'
    }
  }, pkgLockMinimist);

  fs.writeFileSync(path.join(scratchDir, 'disposable-corrupt.zip'), 'THIS IS NOT A VALID ZIP ARCHIVE CONTENT');
  console.log('Created disposable-corrupt.zip');
}

main().catch(console.error);
