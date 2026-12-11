import fs from 'node:fs';
import path from 'node:path';

// The app was called ClaudePet, and Electron kept its data in %APPDATA%\claudepet (from package.json "name").
// Promptling keeps it in %APPDATA%\Promptling, so the first launch after the rename moves the old folder over.
export const OLD_DIR_NAME = 'claudepet';

// Claude Code keeps a session's transcript under projects\<cwd with every non-alphanumeric as '-'>,
// and the cwd is <userData>\workspace, so the transcripts move too or old chats can't --resume.
export const projectDir = (configDir: string, userData: string) =>
  path.join(configDir, 'projects', path.join(userData, 'workspace').replace(/[^a-zA-Z0-9]/g, '-'));

export type Migration = { userData: string; moved: string[]; error?: string };

// Moves the old data folder to userData, and the old transcripts folder to its new name.
// Only when userData is the default one (not --user-data-dir) and has no data yet, so it never overwrites anything.
// If the folder can't be moved (the old app is still running), it returns the old folder to keep using this time.
export function migrateFromClaudePet(appData: string, userData: string, defaultUserData: string, claudeConfigDir: string): Migration {
  const oldData = path.join(appData, OLD_DIR_NAME);
  const result: Migration = { userData, moved: [] };
  if (path.resolve(userData) !== path.resolve(defaultUserData)) return result;
  if (fs.existsSync(oldData) && !fs.existsSync(userData)) {
    try {
      fs.renameSync(oldData, userData);
      result.moved.push(oldData);
    } catch (err) {
      return { userData: oldData, moved: [], error: `could not move ${oldData}: ${(err as Error).message}` };
    }
  }
  const oldProject = projectDir(claudeConfigDir, oldData);
  const newProject = projectDir(claudeConfigDir, userData);
  if (result.moved.length && fs.existsSync(oldProject) && !fs.existsSync(newProject)) {
    try {
      fs.renameSync(oldProject, newProject);
      result.moved.push(oldProject);
    } catch (err) {
      result.error = `could not move ${oldProject}: ${(err as Error).message}`;
    }
  }
  return result;
}
