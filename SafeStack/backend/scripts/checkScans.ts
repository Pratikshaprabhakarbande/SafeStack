import mongoose from 'mongoose';
import Scan from '../src/models/Scan';

async function checkScans() {
  await mongoose.connect('mongodb://localhost:27017/safestack');
  
  const scans = await Scan.find().lean();
  for (const s of scans) {
    console.log({
      id: s._id.toString(),
      projectId: s.projectId?.toString(),
      status: s.status,
      vulnCount: s.vulnerableCount,
      createdAt: s.createdAt,
      startedAt: s.startedAt,
      completedAt: s.completedAt
    });
  }

  await mongoose.disconnect();
}

checkScans().catch(console.error);
