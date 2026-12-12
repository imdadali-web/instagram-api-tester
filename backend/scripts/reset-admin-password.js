import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { randomBytes, scryptSync } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ENV_PATH = path.resolve(__dirname, '..', '.env');
const MIN_PASSWORD_LENGTH = 8;

/**
 * Hashes a password using the exact scrypt format expected by adminAuthService.js.
 */
export function hashPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
  }
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

/**
 * Replaces or inserts only ADMIN_PASSWORD_HASH in an env file string,
 * preserving line endings and all other variables (including SESSION_SECRET and TOKEN_ENCRYPTION_KEY).
 */
export function replaceAdminPasswordHash(envContent, newHash) {
  const eol = envContent.includes('\r\n') ? '\r\n' : '\n';
  const lines = envContent.split(/\r?\n/);
  let replaced = false;

  const updatedLines = lines.map((line) => {
    if (/^\s*ADMIN_PASSWORD_HASH\s*=/.test(line)) {
      replaced = true;
      return `ADMIN_PASSWORD_HASH=${newHash}`;
    }
    return line;
  });

  if (!replaced) {
    if (updatedLines.length > 0 && updatedLines[updatedLines.length - 1] === '') {
      updatedLines.splice(updatedLines.length - 1, 0, `ADMIN_PASSWORD_HASH=${newHash}`);
    } else {
      updatedLines.push(`ADMIN_PASSWORD_HASH=${newHash}`);
    }
  }

  return updatedLines.join(eol);
}

function promptHiddenLine(question) {
  if (!process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    return new Promise((resolve) => {
      rl.question(question, (answer) => {
        rl.close();
        resolve(answer);
      });
    });
  }

  return new Promise((resolve, reject) => {
    process.stdout.write(question);
    const stdin = process.stdin;
    const wasRaw = stdin.isRaw;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');

    let value = '';
    const cleanup = () => {
      stdin.removeListener('data', onData);
      stdin.setRawMode(Boolean(wasRaw));
      stdin.pause();
    };

    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          process.stdout.write('\n');
          cleanup();
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          process.stdout.write('\n');
          cleanup();
          reject(new Error('Password reset cancelled by user.'));
          return;
        }
        if (ch === '\u007f' || ch === '\b') {
          value = value.slice(0, -1);
        } else {
          value += ch;
        }
      }
    };

    stdin.on('data', onData);
  });
}

async function main() {
  if (!fs.existsSync(DEFAULT_ENV_PATH)) {
    console.error('Error: backend/.env was not found. Copy backend/.env.example to backend/.env first.');
    process.exit(1);
  }

  const password = await promptHiddenLine('Enter new admin password (min 8 chars, hidden): ');
  if (password.length < MIN_PASSWORD_LENGTH) {
    console.error(`Error: Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
    process.exit(1);
  }

  const confirm = await promptHiddenLine('Confirm new admin password (hidden): ');
  if (password !== confirm) {
    console.error('Error: Passwords do not match. No changes were made.');
    process.exit(1);
  }

  const newHash = hashPassword(password);
  const currentContent = fs.readFileSync(DEFAULT_ENV_PATH, 'utf8');
  const nextContent = replaceAdminPasswordHash(currentContent, newHash);
  fs.writeFileSync(DEFAULT_ENV_PATH, nextContent, 'utf8');

  console.log('Success: Updated ADMIN_PASSWORD_HASH in backend/.env.');
  console.log('Preserved SESSION_SECRET, TOKEN_ENCRYPTION_KEY, and all other settings unchanged.');
  console.log('Restart the backend server for the new password to take effect.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err?.message || 'Password reset failed.');
    process.exit(1);
  });
}
