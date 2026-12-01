const fs = require('fs');
const file = 'C:/CybersecurityProject/SafeStack/backend/src/services/project/githubService.ts';
let content = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

const target = `      // Configure simpleGit with non-interactive prompt and execution timeout
      const git: SimpleGit = simpleGit({
        timeout: { block: 45000 },
        env: {
          ...process.env,
          GIT_TERMINAL_PROMPT: '0',
          GIT_ASKPASS: 'echo',
        },
      });`;

const replacement = `      // Configure simpleGit with non-interactive prompt and execution timeout
      process.env.GIT_TERMINAL_PROMPT = '0';
      process.env.GIT_ASKPASS = 'echo';
      const git: SimpleGit = simpleGit({
        timeout: { block: 45000 },
      });`;

if (!content.includes(target)) {
  console.error('Target not found in githubService.ts');
  process.exit(1);
}

content = content.replace(target, replacement);
fs.writeFileSync(file, content, 'utf8');
console.log('Successfully fixed simpleGit options in githubService.ts');

