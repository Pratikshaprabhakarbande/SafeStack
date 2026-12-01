import mongoose from 'mongoose';
import Scan from '../src/models/Scan';
import Vulnerability from '../src/models/Vulnerability';

async function checkScanVulns() {
  await mongoose.connect('mongodb://localhost:27017/safestack');
  
  const scans = await Scan.find().sort({ createdAt: -1 }).lean();
  for (const s of scans) {
    const vulnsCount = await Vulnerability.countDocuments({ scanId: s._id });
    console.log(`Scan ${s._id} status=${s.status} vulnerableCount=${s.vulnerableCount} actualVulnDocs=${vulnsCount} completedAt=${s.completedAt}`);
  }

  await mongoose.disconnect();
}

checkScanVulns().catch(console.error);
