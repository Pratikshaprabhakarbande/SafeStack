const fs = require('fs');
const path = require('path');
const axios = require('axios');
const FormData = require('form-data');
const archiver = require('archiver');

async function testErrorHandling() {
  const base = 'http://127.0.0.1:5173/api/v1/projects/upload';

  // 1. No file uploaded
  try {
    const emptyForm = new FormData();
    emptyForm.append('dummy', 'not-a-file');
    await axios.post(base, emptyForm, { headers: emptyForm.getHeaders() });
    console.log('[FAIL] Expected empty form to fail');
  } catch (err) {
    console.log('[PASS] Empty form rejected with:', err.response?.status, err.response?.data?.error);
  }

  // 2. Non-ZIP file uploaded
  const txtPath = path.resolve(__dirname, 'test-not-zip.txt');
  fs.writeFileSync(txtPath, 'Hello world');
  try {
    const txtForm = new FormData();
    txtForm.append('project', fs.createReadStream(txtPath));
    await axios.post(base, txtForm, { headers: txtForm.getHeaders() });
    console.log('[FAIL] Expected non-zip to fail');
  } catch (err) {
    console.log('[PASS] Non-zip rejected with:', err.response?.status, err.response?.data?.error);
  } finally {
    if (fs.existsSync(txtPath)) fs.unlinkSync(txtPath);
  }

  // 3. ZIP without package.json
  const noPkgZip = path.resolve(__dirname, 'test-no-pkg.zip');
  await new Promise((resolve) => {
    const out = fs.createWriteStream(noPkgZip);
    const arc = archiver('zip');
    out.on('close', resolve);
    arc.pipe(out);
    arc.append('just some text', { name: 'readme.txt' });
    arc.finalize();
  });

  try {
    const noPkgForm = new FormData();
    noPkgForm.append('project', fs.createReadStream(noPkgZip));
    await axios.post(base, noPkgForm, { headers: noPkgForm.getHeaders() });
    console.log('[FAIL] Expected no-package.json zip to fail');
  } catch (err) {
    console.log('[PASS] No-package.json rejected with:', err.response?.status, err.response?.data?.error);
  } finally {
    if (fs.existsSync(noPkgZip)) fs.unlinkSync(noPkgZip);
  }
}

testErrorHandling();
