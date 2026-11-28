// Runs the Python agent service or its tests with the project's virtual environment,
// on Windows, macOS and Linux.
//
//   node scripts/agents.mjs dev     -> uvicorn with reload on http://127.0.0.1:8000
//   node scripts/agents.mjs test    -> pytest
//
// (Calling ".venv/Scripts/python.exe" straight from package.json does not work on Windows:
// cmd.exe silently ignores a relative path written with forward slashes and exits 0.)
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const venv = path.join(root, 'services', 'agents', '.venv');
const python = process.platform === 'win32' ? path.join(venv, 'Scripts', 'python.exe') : path.join(venv, 'bin', 'python');

if (!fs.existsSync(python)) {
  console.error(`Python environment not found at ${venv}.
Create it first:
  python -m venv services/agents/.venv
  ${process.platform === 'win32' ? 'services\\agents\\.venv\\Scripts\\pip' : 'services/agents/.venv/bin/pip'} install -r services/agents/requirements.txt`);
  process.exit(1);
}

const [mode = 'dev', ...extra] = process.argv.slice(2);
const args =
  mode === 'test'
    ? ['-m', 'pytest', '-c', 'services/agents/pytest.ini', 'services/agents/tests', ...extra]
    : ['-m', 'uvicorn', 'app.main:app', '--app-dir', 'services/agents', '--host', '127.0.0.1', '--port', process.env.AGENTS_PORT || '8000', '--reload', '--reload-dir', 'services/agents/app', ...extra];

const child = spawn(python, args, { cwd: root, stdio: 'inherit' });
child.on('exit', (code, signal) => process.exit(signal ? 1 : (code ?? 1)));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
