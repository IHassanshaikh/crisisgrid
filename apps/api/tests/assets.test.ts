import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { HAZARDS_JSON, MIGRATIONS, SEEDS } from '../src/generated/assets';

const root = path.resolve(__dirname, '../../..');
const files = (dir: string) =>
  fs
    .readdirSync(path.join(root, dir))
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: fs.readFileSync(path.join(root, dir, name), 'utf8').replace(/\r\n/g, '\n') }));

describe('embedded deployment assets', () => {
  it('match db/ and config/ (run `pnpm --filter api embed` after editing them)', () => {
    expect(MIGRATIONS).toEqual(files('db/migrations'));
    expect(SEEDS).toEqual(files('db/seeds'));
    expect(JSON.parse(HAZARDS_JSON)).toEqual(JSON.parse(fs.readFileSync(path.join(root, 'config/hazards.json'), 'utf8')));
  });
});
