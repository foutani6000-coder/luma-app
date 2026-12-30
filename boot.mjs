import AdmZip from 'adm-zip';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
if (!fs.existsSync('server/index.js')) new AdmZip('luma-bundle.zip').extractAllTo('.', true);
const p = spawn(process.execPath, ['server/index.js'], { stdio: 'inherit', env: process.env });
p.on('exit', c => process.exit(c ?? 0));
