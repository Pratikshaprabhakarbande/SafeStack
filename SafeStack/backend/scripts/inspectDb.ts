import mongoose from 'mongoose';
import Project from '../src/models/Project';
import Scan from '../src/models/Scan';
import Vulnerability from '../src/models/Vulnerability';
import Fix from '../src/models/Fix';

async function inspect() {
  await mongoose.connect('mongodb://localhost:27017/safestack');
  console.log('Connected to MongoDB');

  const projects = await Project.find().lean();
  console.log(`\n--- PROJECTS (${projects.length}) ---`);
  for (const p of projects) {
    const scans: any[] = await Scan.find({ projectId: p._id }).lean();
    console.log({
      id: p._id.toString(),
      name: p.name,
      type: p.type,
      githubOwner: p.githubOwner,
      githubRepo: p.githubRepo,
      githubRepoUrl: p.githubRepoUrl,
      createdAt: p.createdAt,
      scanCount: scans.length,
      scans: scans.map(s => ({
        id: s._id.toString(),
        status: s.status,
        vulnCount: s.vulnerableCount,
        critical: s.criticalCount,
        high: s.highCount,
        med: s.mediumCount,
        low: s.lowCount,
        completedAt: s.completedAt,
        errorMessage: s.errorMessage
      }))
    });
  }

  const allVulns = await Vulnerability.countDocuments();
  console.log(`\n--- VULNERABILITIES TOTAL: ${allVulns} ---`);

  const allScans = await Scan.find().lean();
  console.log(`\n--- SCANS TOTAL: ${allScans.length} ---`);

  const allFixes = await Fix.countDocuments();
  console.log(`\n--- FIXES TOTAL: ${allFixes} ---`);

  await mongoose.disconnect();
}

inspect().catch(err => {
  console.error(err);
  process.exit(1);
});
