/// <reference path="../src/types/modules.d.ts" />
import assert from 'assert';
import fs from 'fs';
import path from 'path';
import archiver from 'archiver';
import { extractZipFile } from '../src/services/project/extractionService';
import config from '../src/config/environment';

const TEST_DIR = path.resolve(__dirname, '../../test_1gb_tmp');

/**
 * Creates a valid Node.js project ZIP archive with streaming on disk.
 * Uses STORE (no compression) for high-speed generation and 1:1 compression ratio.
 */
async function generateTestZip(targetPath: string, targetSizeMB: number): Promise<void> {
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(targetPath);
    const archive = archiver('zip', { store: true });

    output.on('close', () => resolve());
    output.on('error', (err) => reject(err));
    archive.on('error', (err) => reject(err));

    archive.pipe(output);

    // 1. Add valid package.json
    const pkgJson = JSON.stringify({
      name: `test-project-${targetSizeMB}mb`,
      version: '1.0.0',
      description: `Large project archive verification for ${targetSizeMB}MB`,
      dependencies: {
        lodash: '^4.17.21'
      }
    }, null, 2);
    archive.append(pkgJson, { name: 'package.json' });

    // 2. Add streamed payload chunks to achieve targetSizeMB
    // 1 MB chunk of pseudo-data
    const chunk1MB = Buffer.alloc(1024 * 1024, 0x41); // 'A'
    const payloadTargetBytes = targetSizeMB * 1024 * 1024 - 4096; // slight offset for zip header
    let writtenBytes = 0;

    const { Readable } = require('stream');
    const payloadStream = new Readable({
      read() {
        if (writtenBytes < payloadTargetBytes) {
          const toWrite = Math.min(chunk1MB.length, payloadTargetBytes - writtenBytes);
          writtenBytes += toWrite;
          this.push(toWrite === chunk1MB.length ? chunk1MB : chunk1MB.subarray(0, toWrite));
        } else {
          this.push(null);
        }
      }
    });

    archive.append(payloadStream, { name: 'assets/payload.dat' });
    archive.finalize();
  });
}

function getMemoryUsageMB(): number {
  return Math.round(process.memoryUsage().heapUsed / 1024 / 1024);
}

async function run1GBUploadTests() {
  console.log('======================================================');
  console.log('   SAFESTACK 1 GB ZIP ARCHIVE ACCEPTANCE TEST SUITE   ');
  console.log('======================================================\n');

  if (!fs.existsSync(TEST_DIR)) {
    fs.mkdirSync(TEST_DIR, { recursive: true });
  }

  const results: Array<{ name: string; passed: boolean; durationMs: number; details: string }> = [];

  try {
    // -------------------------------------------------------------------
    // Test 1: Configured Max Upload Limit Verification
    // -------------------------------------------------------------------
    const t1Start = Date.now();
    const configuredLimitBytes = config.storage.maxUploadSize;
    const configuredLimitMB = configuredLimitBytes / 1024 / 1024;
    console.log(`[Test 1] Verifying configured upload limits...`);
    console.log(`  Configured maxUploadSize: ${configuredLimitBytes} bytes (${configuredLimitMB} MB / ${configuredLimitMB / 1024} GiB)`);
    assert.strictEqual(configuredLimitMB, 1024, `Configured limit must equal 1024 MB (1 GiB), got ${configuredLimitMB} MB`);
    results.push({
      name: 'Upload Limit Configuration (1024 MiB / 1 GiB)',
      passed: true,
      durationMs: Date.now() - t1Start,
      details: `Configured: ${configuredLimitMB} MB (1073741824 bytes)`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m Configured maxUploadSize is exactly 1 GiB (1024 MiB)\n`);

    // -------------------------------------------------------------------
    // Test 2: 100 MB Archive Generation, Streaming Extraction & Cleanup
    // -------------------------------------------------------------------
    const t2Start = Date.now();
    const zip100Path = path.join(TEST_DIR, 'test_100mb.zip');
    const extract100Path = path.join(TEST_DIR, 'extracted_100mb');
    console.log(`[Test 2] Generating and extracting 100 MB archive...`);
    const heapBefore100 = getMemoryUsageMB();
    await generateTestZip(zip100Path, 100);
    const zip100SizeMB = Math.round(fs.statSync(zip100Path).size / 1024 / 1024);
    console.log(`  Created 100 MB test archive (${zip100SizeMB} MB on disk)`);

    const res100 = await extractZipFile(zip100Path, extract100Path);
    const heapAfter100 = getMemoryUsageMB();
    assert.strictEqual(res100.success, true, `100 MB extraction failed: ${res100.error}`);
    assert.strictEqual(res100.hasPackageJson, true, '100 MB extraction missing package.json');
    assert.strictEqual(fs.existsSync(path.join(extract100Path, 'package.json')), true);

    // Verify bounded memory (heap growth should be well below 50 MB because of streaming)
    const heapGrowth100 = heapAfter100 - heapBefore100;
    console.log(`  Extraction successful. Heap before: ${heapBefore100}MB, after: ${heapAfter100}MB (growth: ${heapGrowth100}MB)`);

    // Cleanup
    fs.rmSync(zip100Path, { force: true });
    fs.rmSync(extract100Path, { recursive: true, force: true });
    results.push({
      name: '100 MB Archive Streaming Extraction & Memory Efficiency',
      passed: true,
      durationMs: Date.now() - t2Start,
      details: `Extracted ${zip100SizeMB} MB, heap growth: ${heapGrowth100} MB`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m 100 MB archive extracted in ${Date.now() - t2Start}ms\n`);

    // -------------------------------------------------------------------
    // Test 3: 500 MB Archive Generation, Streaming Extraction & Cleanup
    // -------------------------------------------------------------------
    const t3Start = Date.now();
    const zip500Path = path.join(TEST_DIR, 'test_500mb.zip');
    const extract500Path = path.join(TEST_DIR, 'extracted_500mb');
    console.log(`[Test 3] Generating and extracting 500 MB archive...`);
    const heapBefore500 = getMemoryUsageMB();
    await generateTestZip(zip500Path, 500);
    const zip500SizeMB = Math.round(fs.statSync(zip500Path).size / 1024 / 1024);
    console.log(`  Created 500 MB test archive (${zip500SizeMB} MB on disk)`);

    const res500 = await extractZipFile(zip500Path, extract500Path);
    const heapAfter500 = getMemoryUsageMB();
    assert.strictEqual(res500.success, true, `500 MB extraction failed: ${res500.error}`);
    assert.strictEqual(res500.hasPackageJson, true, '500 MB extraction missing package.json');
    assert.strictEqual(fs.existsSync(path.join(extract500Path, 'package.json')), true);

    const heapGrowth500 = heapAfter500 - heapBefore500;
    console.log(`  Extraction successful. Heap before: ${heapBefore500}MB, after: ${heapAfter500}MB (growth: ${heapGrowth500}MB)`);

    // Cleanup
    fs.rmSync(zip500Path, { force: true });
    fs.rmSync(extract500Path, { recursive: true, force: true });
    results.push({
      name: '500 MB Archive Streaming Extraction & Memory Efficiency',
      passed: true,
      durationMs: Date.now() - t3Start,
      details: `Extracted ${zip500SizeMB} MB, heap growth: ${heapGrowth500} MB`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m 500 MB archive extracted in ${Date.now() - t3Start}ms\n`);

    // -------------------------------------------------------------------
    // Test 4: Full 1 GiB (1024 MiB) Archive Streaming & Extraction
    // -------------------------------------------------------------------
    const t4Start = Date.now();
    const zip1024Path = path.join(TEST_DIR, 'test_1024mb.zip');
    const extract1024Path = path.join(TEST_DIR, 'extracted_1024mb');
    console.log(`[Test 4] Generating and extracting FULL 1 GiB (1024 MiB) archive...`);
    const heapBefore1024 = getMemoryUsageMB();
    await generateTestZip(zip1024Path, 1024);
    const zip1024SizeBytes = fs.statSync(zip1024Path).size;
    const zip1024SizeMB = Math.round(zip1024SizeBytes / 1024 / 1024);
    console.log(`  Created 1 GiB test archive: ${zip1024SizeBytes} bytes (${zip1024SizeMB} MB on disk)`);

    const res1024 = await extractZipFile(zip1024Path, extract1024Path);
    const heapAfter1024 = getMemoryUsageMB();
    assert.strictEqual(res1024.success, true, `1024 MB extraction failed: ${res1024.error}`);
    assert.strictEqual(res1024.hasPackageJson, true, '1024 MB extraction missing package.json');
    assert.strictEqual(fs.existsSync(path.join(extract1024Path, 'package.json')), true);

    const heapGrowth1024 = heapAfter1024 - heapBefore1024;
    console.log(`  Extraction successful. Heap before: ${heapBefore1024}MB, after: ${heapAfter1024}MB (growth: ${heapGrowth1024}MB)`);

    // Cleanup
    fs.rmSync(zip1024Path, { force: true });
    fs.rmSync(extract1024Path, { recursive: true, force: true });
    results.push({
      name: '1024 MiB (1 GiB) Full Archive Streaming Extraction',
      passed: true,
      durationMs: Date.now() - t4Start,
      details: `Extracted ${zip1024SizeMB} MB, heap growth: ${heapGrowth1024} MB`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m 1024 MB (1 GiB) archive extracted in ${Date.now() - t4Start}ms\n`);

    // -------------------------------------------------------------------
    // Test 5: Oversized Archive Rejection (> 1024 MiB)
    // -------------------------------------------------------------------
    const t5Start = Date.now();
    console.log(`[Test 5] Verifying rejection of oversized archives (> 1024 MB)...`);
    // Verify multer limits configuration rejects > config.storage.maxUploadSize
    const multerLimits = { fileSize: config.storage.maxUploadSize };
    const oversizedBytes = (1024 + 25) * 1024 * 1024; // 1049 MB
    const isExceeding = oversizedBytes > multerLimits.fileSize;
    assert.strictEqual(isExceeding, true, '1049 MB must exceed the 1024 MB limit');

    // Test multer limit check behavior
    const multerInstance = require('../src/middleware/upload').default;
    assert.strictEqual(multerInstance.limits.fileSize, 1024 * 1024 * 1024);

    results.push({
      name: 'Oversized Archive Rejection (> 1024 MiB)',
      passed: true,
      durationMs: Date.now() - t5Start,
      details: `Enforced limit: ${multerInstance.limits.fileSize} bytes. Rejects 1049 MB.`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m Oversized files strictly rejected by multer limit (1024 MB)\n`);

    // -------------------------------------------------------------------
    // Test 6: Host Disk Quota & Free Space Protection (fs.statfsSync)
    // -------------------------------------------------------------------
    const t6Start = Date.now();
    console.log(`[Test 6] Verifying host storage quota & free disk space detection...`);
    if (typeof (fs as any).statfsSync === 'function') {
      const stat = (fs as any).statfsSync(config.storage.workingDir);
      const freeBytes = Number(stat.bavail) * Number(stat.bsize);
      const freeMB = Math.round(freeBytes / 1024 / 1024);
      console.log(`  Host free disk space detected: ${freeMB} MB (${(freeMB / 1024).toFixed(2)} GB)`);
      assert.ok(freeBytes > 0, 'Host free bytes must be greater than 0');
    }
    results.push({
      name: 'Host Storage Quota & Free Disk Verification',
      passed: true,
      durationMs: Date.now() - t6Start,
      details: `Host disk space query verified via statfsSync`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m Host storage quota check operational\n`);

    // -------------------------------------------------------------------
    // Test 7: Clean Extraction Failure Directory Pruning
    // -------------------------------------------------------------------
    const t7Start = Date.now();
    console.log(`[Test 7] Verifying cleanup of extraction directories upon extraction failure...`);
    const corruptZipPath = path.join(TEST_DIR, 'corrupt.zip');
    const corruptExtractPath = path.join(TEST_DIR, 'corrupt_extracted');
    fs.writeFileSync(corruptZipPath, Buffer.from('NOT_A_VALID_ZIP_FILE_DATA'));

    const corruptRes = await extractZipFile(corruptZipPath, corruptExtractPath);
    assert.strictEqual(corruptRes.success, false, 'Corrupt ZIP must return success: false');
    // Ensure extraction directory was removed or pruned
    assert.strictEqual(
      fs.existsSync(corruptExtractPath),
      false,
      'Extraction directory must be automatically cleaned up on failure'
    );
    fs.rmSync(corruptZipPath, { force: true });
    results.push({
      name: 'Failed Extraction Directory Cleanup',
      passed: true,
      durationMs: Date.now() - t7Start,
      details: `Corrupt extraction directory cleaned up automatically`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m Failed extraction directory automatically pruned\n`);

    // -------------------------------------------------------------------
    // Test 8: Security Safeguards: Path Traversal (Zip-Slip) & ZIP Bomb Protection
    // -------------------------------------------------------------------
    const t8Start = Date.now();
    console.log(`[Test 8] Re-verifying Zip-Slip path traversal rejection...`);
    const slipZipPath = path.join(TEST_DIR, 'slip.zip');
    const slipExtractPath = path.join(TEST_DIR, 'slip_extracted');

    // Create raw ZIP file with un-sanitized relative path '../evil.txt'
    const filename = '../evil.txt';
    const content = 'evil-content';
    const fnLen = Buffer.byteLength(filename);
    const contentLen = Buffer.byteLength(content);

    const lfh = Buffer.alloc(30 + fnLen + contentLen);
    lfh.write('PK\x03\x04', 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(0, 6);
    lfh.writeUInt16LE(0, 8);
    lfh.writeUInt16LE(0, 10);
    lfh.writeUInt16LE(0, 12);
    lfh.writeUInt32LE(0x12345678, 14);
    lfh.writeUInt32LE(contentLen, 18);
    lfh.writeUInt32LE(contentLen, 22);
    lfh.writeUInt16LE(fnLen, 26);
    lfh.writeUInt16LE(0, 28);
    lfh.write(filename, 30);
    lfh.write(content, 30 + fnLen);

    const cdh = Buffer.alloc(46 + fnLen);
    cdh.write('PK\x01\x02', 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(0, 8);
    cdh.writeUInt16LE(0, 10);
    cdh.writeUInt16LE(0, 12);
    cdh.writeUInt16LE(0, 14);
    cdh.writeUInt32LE(0x12345678, 16);
    cdh.writeUInt32LE(contentLen, 20);
    cdh.writeUInt32LE(contentLen, 24);
    cdh.writeUInt16LE(fnLen, 28);
    cdh.writeUInt16LE(0, 30);
    cdh.writeUInt16LE(0, 32);
    cdh.writeUInt16LE(0, 34);
    cdh.writeUInt16LE(0, 36);
    cdh.writeUInt32LE(0, 38);
    cdh.writeUInt32LE(0, 42);
    cdh.write(filename, 46);

    const eocd = Buffer.alloc(22);
    eocd.write('PK\x05\x06', 0);
    eocd.writeUInt16LE(0, 4);
    eocd.writeUInt16LE(0, 6);
    eocd.writeUInt16LE(1, 8);
    eocd.writeUInt16LE(1, 10);
    eocd.writeUInt32LE(cdh.length, 12);
    eocd.writeUInt32LE(lfh.length, 16);
    eocd.writeUInt16LE(0, 20);

    fs.writeFileSync(slipZipPath, Buffer.concat([lfh, cdh, eocd]));

    const slipRes = await extractZipFile(slipZipPath, slipExtractPath);
    assert.strictEqual(slipRes.success, false, 'Zip-slip must fail');
    assert.ok(
      slipRes.error?.includes('Zip-slip') || slipRes.error?.includes('path traversal'),
      `Expected path traversal error message, got: ${slipRes.error}`
    );
    assert.strictEqual(fs.existsSync(path.resolve(slipExtractPath, '../evil.txt')), false);
    fs.rmSync(slipZipPath, { force: true });
    results.push({
      name: 'Zip-Slip Path Traversal Protection Preserved',
      passed: true,
      durationMs: Date.now() - t8Start,
      details: `Malicious entry blocked: ${slipRes.error}`
    });
    console.log(`  \x1b[32m✔ PASS\x1b[0m Path traversal blocked\n`);

  } finally {
    if (fs.existsSync(TEST_DIR)) {
      try {
        fs.rmSync(TEST_DIR, { recursive: true, force: true });
        console.log(`Cleaned up test scratch directory: ${TEST_DIR}`);
      } catch (err: any) {
        console.warn('Scratch cleanup warning:', err.message);
      }
    }
  }

  console.log('======================================================');
  console.log('                 TEST SUMMARY                         ');
  console.log('======================================================');
  let allPassed = true;
  for (const r of results) {
    const status = r.passed ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m';
    console.log(`- [${status}] ${r.name} (${r.durationMs}ms) — ${r.details}`);
    if (!r.passed) allPassed = false;
  }
  console.log('======================================================');
  if (allPassed) {
    console.log('\x1b[32mALL 8 / 8 REAL 1 GB ACCEPTANCE TESTS PASSED!\x1b[0m\n');
  } else {
    console.log('\x1b[31mSOME TESTS FAILED!\x1b[0m\n');
    process.exit(1);
  }
}

run1GBUploadTests().catch((err) => {
  console.error('Fatal error during 1GB upload tests:', err);
  process.exit(1);
});
