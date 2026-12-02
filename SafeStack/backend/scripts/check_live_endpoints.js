const http = require('http');

function check(url, name) {
  return new Promise((resolve) => {
    http.get(url, (res) => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        console.log(`[OK] ${name} (${url}) -> HTTP ${res.statusCode}`);
        resolve(true);
      });
    }).on('error', (err) => {
      console.log(`[FAIL] ${name} (${url}) -> ${err.message}`);
      resolve(false);
    });
  });
}

async function run() {
  await check('http://127.0.0.1:3002/health', 'Backend Root Health');
  await check('http://127.0.0.1:3002/api/v1/health', 'Backend API v1 Health');
  await check('http://127.0.0.1:5173/', 'Frontend UI');
  await check('http://127.0.0.1:5173/api/v1/health', 'Frontend Vite Proxy to Backend');
}

run();

