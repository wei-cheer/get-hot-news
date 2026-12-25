import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '../../..');
const dataDir = path.join(root, 'data', 'e2e');
fs.rmSync(dataDir, { recursive: true, force: true });
fs.mkdirSync(path.join(root, 'apps', 'web', 'e2e', 'screenshots'), { recursive: true });
console.log(`[e2e] cleaned ${dataDir}`);
