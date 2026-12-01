const axios = require('axios');

async function testGitHubImport() {
  console.log('Testing GitHub Import through Vite Proxy...');
  const start = Date.now();
  try {
    const res = await axios.post('http://127.0.0.1:5173/api/v1/projects/github', {
      repoUrl: 'https://github.com/lodash/lodash',
      branch: 'main',
    }, { timeout: 45000 });
    const elapsed = Date.now() - start;
    console.log(`[PASS] GitHub Import succeeded in ${elapsed}ms!`);
    console.log('Project ID:', res.data.data.projectId);
    console.log('Project Name:', res.data.data.name);
    console.log('Package.json found:', res.data.data.hasPackageJson);
    console.log('Default Branch:', res.data.data.defaultBranch);
  } catch (err) {
    console.error('[FAIL] GitHub Import error:', err.response?.data || err.message);
  }
}

testGitHubImport();

