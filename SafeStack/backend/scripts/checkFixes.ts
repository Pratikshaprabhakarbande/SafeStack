import mongoose from 'mongoose';
import Fix from '../src/models/Fix';
import Vulnerability from '../src/models/Vulnerability';

async function checkFixes() {
  await mongoose.connect('mongodb://localhost:27017/safestack');
  
  const fixes = await Fix.find().lean();
  console.log(`--- TOTAL FIXES: ${fixes.length} ---`);
  for (const f of fixes) {
    const v = await Vulnerability.findById(f.vulnerabilityId).lean();
    console.log({
      fixId: f._id.toString(),
      projectId: f.projectId?.toString(),
      vulnId: f.vulnerabilityId?.toString(),
      vulnPackage: v?.packageName,
      vulnScanId: v?.scanId?.toString(),
      status: f.status,
      createdAt: f.createdAt
    });
  }

  await mongoose.disconnect();
}

checkFixes().catch(console.error);
