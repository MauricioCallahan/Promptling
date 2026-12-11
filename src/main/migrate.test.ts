import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import assert from 'node:assert/strict';
import path from 'node:path';
import { migrateFromClaudePet, OLD_DIR_NAME, projectDir } from './migrate';

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-migrate-'));
  const appData = path.join(root, 'AppData');
  const config = path.join(root, '.claude');
  const oldData = path.join(appData, OLD_DIR_NAME);
  const userData = path.join(appData, 'Promptling');
  fs.mkdirSync(path.join(oldData, 'chats'), { recursive: true });
  fs.writeFileSync(path.join(oldData, 'chats.json'), '[]');
  const oldProject = projectDir(config, oldData);
  fs.mkdirSync(oldProject, { recursive: true });
  fs.writeFileSync(path.join(oldProject, 's.jsonl'), '{}');
  return { appData, config, oldData, userData, oldProject };
}

test('moves the old data folder and its transcripts to the new names', () => {
  const t = setup();
  const r = migrateFromClaudePet(t.appData, t.userData, t.userData, t.config);
  assert.equal(r.userData, t.userData);
  assert.equal(r.error, undefined);
  assert.equal(fs.readFileSync(path.join(t.userData, 'chats.json'), 'utf8'), '[]');
  assert.ok(!fs.existsSync(t.oldData));
  assert.ok(fs.existsSync(path.join(projectDir(t.config, t.userData), 's.jsonl')));
  assert.ok(!fs.existsSync(t.oldProject));
});

test('never overwrites an existing Promptling folder', () => {
  const t = setup();
  fs.mkdirSync(t.userData);
  fs.writeFileSync(path.join(t.userData, 'chats.json'), '[1]');
  const r = migrateFromClaudePet(t.appData, t.userData, t.userData, t.config);
  assert.deepEqual(r.moved, []);
  assert.equal(fs.readFileSync(path.join(t.userData, 'chats.json'), 'utf8'), '[1]');
  assert.ok(fs.existsSync(t.oldData) && fs.existsSync(t.oldProject));
});

test('leaves everything alone under --user-data-dir', () => {
  const t = setup();
  const custom = path.join(t.appData, 'e2e-profile');
  const r = migrateFromClaudePet(t.appData, custom, t.userData, t.config);
  assert.deepEqual(r, { userData: custom, moved: [] });
  assert.ok(fs.existsSync(t.oldData) && !fs.existsSync(custom));
});

test('does nothing on a fresh install', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'promptling-migrate-'));
  const userData = path.join(root, 'Promptling');
  assert.deepEqual(migrateFromClaudePet(root, userData, userData, path.join(root, '.claude')), { userData, moved: [] });
});

test('keeps using the old folder when it cannot be moved', (t) => {
  const s = setup();
  t.mock.method(fs, 'renameSync', () => { throw new Error('EBUSY'); });
  const r = migrateFromClaudePet(s.appData, s.userData, s.userData, s.config);
  assert.equal(r.userData, s.oldData);
  assert.match(r.error ?? '', /EBUSY/);
});
