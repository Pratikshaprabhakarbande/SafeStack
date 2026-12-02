import mongoose from 'mongoose';
import { migrateDuplicateProjects } from '../src/utils/migrateDuplicates';
import Project from '../src/models/Project';
import Scan from '../src/models/Scan';

async function check() {
  await mongoose.connect('mongodb://localhost:27017/safestack');
  console.log('Connected to MongoDB');

  const report = await migrateDuplicateProjects();
  console.log('Migration report:', JSON.stringify(report, null, 2));

  const activeProjects = await Project.find({ isArchived: { $ne: true } }).lean();
  console.log(`\n--- ACTIVE CANONICAL PROJECTS (${activeProjects.length}) ---`);
  for (const p of activeProjects) {
    const scans = await Scan.find({ projectId: p._id }).sort({ createdAt: -1 }).lean();
    console.log({
      id: p._id.toString(),
      name: p.name,
      type: p.type,
      projectKey: p.projectKey,
      githubRepoId: p.githubRepoId,
      scansCount: scans.length,
      latestScan: scans[0]
        ? {
            id: scans[0]._id.toString(),
            status: scans[0].status,
            vulnerableCount: scans[0].vulnerableCount,
            fixableCount: scans[0].fixableCount,
          }
        : null,
    });
  }

  const allProjects = await Project.countDocuments();
  const archivedProjects = await Project.countDocuments({ isArchived: true });
  const allScans = await Scan.countDocuments();
  console.log(`\nTotal Projects: ${allProjects} (Active: ${activeProjects.length}, Archived: ${archivedProjects})`);
  console.log(`Total Scans preserved: ${allScans}`);

  await mongoose.disconnect();
}

check().catch(console.error);
