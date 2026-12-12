import { randomBytes, scryptSync } from 'node:crypto';

const password = process.argv[2] || 'demo-admin-password';
const salt = randomBytes(16).toString('hex');
const derived = scryptSync(password, salt, 64).toString('hex');

console.log('# Generated local development secrets (copy into backend/.env; never commit)');
console.log(`SESSION_SECRET=${randomBytes(32).toString('hex')}`);
console.log(`TOKEN_ENCRYPTION_KEY=${randomBytes(32).toString('hex')}`);
console.log(`ADMIN_PASSWORD_HASH=${salt}:${derived}`);
