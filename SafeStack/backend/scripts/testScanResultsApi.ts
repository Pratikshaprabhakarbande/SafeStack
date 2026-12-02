import axios from 'axios';

async function testApi() {
  try {
    const res = await axios.get('http://localhost:3000/api/v1/scans/6ad37e53fda2fe5d4fc0658c/results');
    console.log('Success!', {
      scan: res.data.data.scan,
      vulnCount: res.data.data.vulnerabilities.length
    });
  } catch (err: any) {
    console.error('Error fetching scan results:', err.response?.data || err.message);
  }
}

testApi();
