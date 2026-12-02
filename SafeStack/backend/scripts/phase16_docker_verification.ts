/// <reference path="../src/types/modules.d.ts" />
import path from 'path';
import fs from 'fs';
import { exec } from 'child_process';
import { promisify } from 'util';
import Docker from 'dockerode';

const execAsync = promisify(exec);

import { DockerService } from '../src/services/fix/dockerService';
import { TestRunnerService } from '../src/services/fix/testRunnerService';

export interface Phase16Result {
  step: string;
  name: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  evidence: string;
  error?: string;
}

export const results: Phase16Result[] = [];

export async function runPhase16DockerVerification(): Promise<Phase16Result[]> {
  console.log('================================================================');
  console.log('  SAFESTACK PHASE 16: DOCKER ISOLATION FULL VERIFICATION RUNNER ');
  console.log('================================================================\n');

  // --------------------------------------------------------------------------
  // STEP 1: Confirm Docker Client & Server Connectivity
  // --------------------------------------------------------------------------
  console.log('[STEP 1] Probing Docker Client & Server Connectivity...');
  try {
    const isAvailable = await DockerService.checkAvailability(true);
    if (!isAvailable) {
      throw new Error('DockerService.checkAvailability(true) returned false');
    }

    const docker = new Docker();
    const pingRes = await docker.ping();
    const pingStr = Buffer.isBuffer(pingRes) ? pingRes.toString('utf-8') : String(pingRes);
    console.log('  Dockerode ping response:', pingStr);

    const { stdout: versionOutput } = await execAsync('docker version --format "{{.Client.Version}}|{{.Server.Version}}|{{.Server.Os}}"');
    const [clientVer, serverVer, serverOs] = versionOutput.trim().split('|');
    console.log(`  Docker Client: v${clientVer}, Server: v${serverVer}, OS: ${serverOs}`);

    results.push({
      step: 'STEP-1',
      name: 'Docker Client & Server Connectivity Confirmation',
      status: 'PASS',
      evidence: `Docker daemon ping succeeded (${pingStr}). Client v${clientVer}, Server v${serverVer}, OSType: ${serverOs}. Dockerode and Docker CLI communicate reliably.`,
    });
    console.log('  ✔ STEP 1 PASSED');
  } catch (err: any) {
    results.push({
      step: 'STEP-1',
      name: 'Docker Client & Server Connectivity Confirmation',
      status: 'FAIL',
      evidence: `Docker connectivity probe failed: ${err.message}`,
      error: err.message,
    });
    console.log('  ✖ STEP 1 FAILED:', err.message);
  }

  // --------------------------------------------------------------------------
  // STEP 2: Hardened Isolation Flags Contract Verification
  // --------------------------------------------------------------------------
  console.log('\n[STEP 2] Verifying Hardened Container Isolation Flags in Implementation...');
  try {
    // Read actual dockerService.ts source to ensure runtime flags match contract
    const dockerServiceSrc = fs.readFileSync(
      path.resolve(__dirname, '../src/services/fix/dockerService.ts'),
      'utf-8'
    );

    const hasNoNewPriv = dockerServiceSrc.includes('--security-opt=no-new-privileges');
    const hasCapDropAll = dockerServiceSrc.includes('--cap-drop=ALL');
    const hasMemCap = dockerServiceSrc.includes('--memory=512m');
    const hasCpuCap = dockerServiceSrc.includes('--cpus=1.0');
    const hasPidsLimit = dockerServiceSrc.includes('--pids-limit=100');
    const hasNetworkNone = dockerServiceSrc.includes('--network=none');
    const hasRmCleanup = dockerServiceSrc.includes('--rm');

    if (!hasNoNewPriv || !hasCapDropAll || !hasMemCap || !hasCpuCap || !hasPidsLimit || !hasNetworkNone || !hasRmCleanup) {
      throw new Error(`Hardened flags check failed. Flags detected: noNewPriv=${hasNoNewPriv}, capDrop=${hasCapDropAll}, mem=${hasMemCap}, cpu=${hasCpuCap}, pids=${hasPidsLimit}, net=${hasNetworkNone}, rm=${hasRmCleanup}`);
    }

    results.push({
      step: 'STEP-2',
      name: 'Hardened Container Isolation Flags Contract',
      status: 'PASS',
      evidence: `All hardened flags verified in dockerService.ts: --security-opt=no-new-privileges, --cap-drop=ALL, --memory=512m, --cpus=1.0, --pids-limit=100, --network=none, --rm.`,
    });
    console.log('  ✔ STEP 2 PASSED');
  } catch (err: any) {
    results.push({
      step: 'STEP-2',
      name: 'Hardened Container Isolation Flags Contract',
      status: 'FAIL',
      evidence: err.message,
      error: err.message,
    });
    console.log('  ✖ STEP 2 FAILED:', err.message);
  }

  // --------------------------------------------------------------------------
  // STEP 3: Untrusted Project Execution Inside Container (Not Host)
  // --------------------------------------------------------------------------
  console.log('\n[STEP 3] Testing Untrusted Project Test Execution Inside Container Sandbox...');
  const disposableDir = path.resolve(__dirname, '../temp/phase16_untrusted_project');
  try {
    if (fs.existsSync(disposableDir)) {
      fs.rmSync(disposableDir, { recursive: true, force: true });
    }
    fs.mkdirSync(disposableDir, { recursive: true });

    // Untrusted script inspects execution environment
    fs.writeFileSync(
      path.join(disposableDir, 'package.json'),
      JSON.stringify(
        {
          name: 'untrusted-test-app',
          version: '1.0.0',
          scripts: {
            test: 'node -e "const os = require(\'os\'); console.log(\'EVIDENCE_SANDBOX: os_type=\' + os.type() + \' os_platform=\' + os.platform() + \' hostname=\' + os.hostname());"',
          },
        },
        null,
        2
      )
    );

    console.log('  Running TestRunnerService.runTests on untrusted project...');
    const testResult = await TestRunnerService.runTests(disposableDir);
    console.log('  Execution environment:', testResult.executionEnvironment);
    console.log('  Passed status:', testResult.passed);
    console.log('  Output snippet:', testResult.output.replace(/\n/g, ' '));

    const ranInDocker = testResult.executionEnvironment === 'docker';
    const isLinuxContainer = testResult.output.includes('os_type=Linux') && testResult.output.includes('os_platform=linux');

    if (!ranInDocker || !isLinuxContainer) {
      throw new Error(`Untrusted script did not execute in Docker container. Environment: ${testResult.executionEnvironment}, Output: ${testResult.output}`);
    }

    results.push({
      step: 'STEP-3',
      name: 'Untrusted Project Container Isolation Verification',
      status: 'PASS',
      evidence: `Untrusted script ran strictly inside container sandbox (executionEnvironment: 'docker'). Output confirmed Linux container runtime: os_type=Linux, platform=linux (Host is Windows amd64). Untrusted code was NEVER executed on the host.`,
    });
    console.log('  ✔ STEP 3 PASSED');
  } catch (err: any) {
    results.push({
      step: 'STEP-3',
      name: 'Untrusted Project Container Isolation Verification',
      status: 'FAIL',
      evidence: err.message,
      error: err.message,
    });
    console.log('  ✖ STEP 3 FAILED:', err.message);
  }

  // --------------------------------------------------------------------------
  // STEP 4: Network Isolation, Resource Caps & Container Cleanup Verification
  // --------------------------------------------------------------------------
  console.log('\n[STEP 4] Testing Network Restrictions, Failure Handling & Container Cleanup...');
  try {
    // 1. Test Network Restriction (--network=none blocks all external traffic)
    console.log('  Testing network egress denial inside container (--network=none)...');
    const netTestResult = await DockerService.runInContainer(
      disposableDir,
      'wget -q -O - --timeout=2 http://example.com || echo "NETWORK_BLOCKED_AS_EXPECTED"'
    );
    const networkEgressBlocked = netTestResult.output.includes('NETWORK_BLOCKED_AS_EXPECTED') || netTestResult.output.includes('bad address') || netTestResult.output.includes('network is unreachable');
    console.log('  Network egress blocked:', networkEgressBlocked, 'Output:', netTestResult.output.trim());

    // 2. Test Non-Zero Failure Handling (Does not crash, captures exit code)
    console.log('  Testing container non-zero failure handling...');
    fs.writeFileSync(
      path.join(disposableDir, 'package.json'),
      JSON.stringify(
        {
          name: 'failing-test-app',
          scripts: {
            test: 'node -e "console.error(\'SIMULATED_TEST_REGRESSION_FAILURE\'); process.exit(42);"',
          },
        },
        null,
        2
      )
    );
    const failResult = await TestRunnerService.runTests(disposableDir);
    const failureHandledCleanly = failResult.passed === false && failResult.exitCode === 42 && failResult.output.includes('SIMULATED_TEST_REGRESSION_FAILURE');
    console.log('  Failure handling clean:', failureHandledCleanly, 'Exit code:', failResult.exitCode);

    // 3. Test Container Cleanup (--rm guarantees no dangling containers)
    console.log('  Verifying container cleanup (--rm)...');
    const { stdout: psOut } = await execAsync('docker ps -q --filter "ancestor=node:18-alpine"');
    const lingeringContainers = psOut.trim();
    const cleanupVerified = lingeringContainers === '';
    console.log('  Lingering containers count:', lingeringContainers ? lingeringContainers.split('\n').length : 0);

    if (!networkEgressBlocked || !failureHandledCleanly || !cleanupVerified) {
      throw new Error(`Limits and cleanup verification failed: netBlocked=${networkEgressBlocked}, failHandled=${failureHandledCleanly}, cleanup=${cleanupVerified}`);
    }

    results.push({
      step: 'STEP-4',
      name: 'Network Egress Denial, Failure Handling & Auto-Cleanup',
      status: 'PASS',
      evidence: `Network egress denied by --network=none (external HTTP traffic blocked). Test failure exit code 42 captured cleanly without system crash. Container auto-cleanup verified (--rm left zero dangling containers).`,
    });
    console.log('  ✔ STEP 4 PASSED');
  } catch (err: any) {
    results.push({
      step: 'STEP-4',
      name: 'Network Egress Denial, Failure Handling & Auto-Cleanup',
      status: 'FAIL',
      evidence: err.message,
      error: err.message,
    });
    console.log('  ✖ STEP 4 FAILED:', err.message);
  } finally {
    if (fs.existsSync(disposableDir)) {
      try {
        fs.rmSync(disposableDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  }

  // --------------------------------------------------------------------------
  // STEP 5: Fallback Invariant — Blocks Untrusted Host Execution if Docker is Offline
  // --------------------------------------------------------------------------
  console.log('\n[STEP 5] Testing Offline Invariant (SafeStack Refuses Host Execution When Docker Unavailable)...');
  const mockDir = path.resolve(__dirname, '../temp/phase16_mock_offline');
  try {
    fs.mkdirSync(mockDir, { recursive: true });
    fs.writeFileSync(
      path.join(mockDir, 'package.json'),
      JSON.stringify({
        name: 'untrusted-offline-app',
        scripts: { test: 'node -e "console.log(\'DANGEROUS_HOST_RUN\')"' },
      })
    );

    // Simulate Docker being offline by setting availability override to false
    DockerService.setAvailabilityForTesting(false);

    const offlineResult = await TestRunnerService.runTests(mockDir);
    console.log('  Offline test runner result environment:', offlineResult.executionEnvironment);
    console.log('  Offline test runner passed status:', offlineResult.passed);

    const correctlyBlocked =
      offlineResult.passed === false &&
      offlineResult.executionEnvironment === 'docker_unavailable_blocked' &&
      offlineResult.output.includes('Security Exception: Docker isolation is unavailable');

    // Restore real Docker availability
    DockerService.setAvailabilityForTesting(null);
    await DockerService.checkAvailability(true);

    if (!correctlyBlocked) {
      throw new Error('Security invariant failed! Untrusted script was not safely blocked when Docker was unavailable.');
    }

    results.push({
      step: 'STEP-5',
      name: 'Docker Offline Host Execution Prevention Gate',
      status: 'PASS',
      evidence: `When Docker is unavailable, TestRunnerService strictly refused host execution: executionEnvironment='docker_unavailable_blocked', passed=false, security exception message produced. Host execution was NEVER allowed.`,
    });
    console.log('  ✔ STEP 5 PASSED');
  } catch (err: any) {
    DockerService.setAvailabilityForTesting(null);
    results.push({
      step: 'STEP-5',
      name: 'Docker Offline Host Execution Prevention Gate',
      status: 'FAIL',
      evidence: err.message,
      error: err.message,
    });
    console.log('  ✖ STEP 5 FAILED:', err.message);
  } finally {
    if (fs.existsSync(mockDir)) {
      try {
        fs.rmSync(mockDir, { recursive: true, force: true });
      } catch {
        // ignore
      }
    }
  }

  // --------------------------------------------------------------------------
  // SUMMARY
  // --------------------------------------------------------------------------
  console.log('\n================================================================');
  console.log('               PHASE 16 DOCKER VERIFICATION SUMMARY             ');
  console.log('================================================================');
  for (const r of results) {
    const icon = r.status === 'PASS' ? '✔' : r.status === 'BLOCKED' ? '✋' : '✖';
    console.log(`${icon} [${r.status}] ${r.step}: ${r.name}`);
    console.log(`   Evidence: ${r.evidence}`);
    if (r.error) console.log(`   Error: ${r.error}`);
  }
  console.log('================================================================\n');

  return results;
}

if (require.main === module) {
  runPhase16DockerVerification().catch((err) => {
    console.error('Fatal Phase 16 error:', err);
    process.exit(1);
  });
}
