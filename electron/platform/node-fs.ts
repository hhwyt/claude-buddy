// The real FileSystem (node:fs). Files ClaudeBuddy writes are 0600 in 0700 folders (Z-01); writes go to a temp file
// first and are renamed into place, so a reader (the guard, claude-buddy, the App) never sees half a file.
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { FileSystem } from '../core/types';

const mkdir = (dir: string) => fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
const atomic = (file: string, data: string | Uint8Array, mode: number) => {
  mkdir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`;
  fs.writeFileSync(tmp, data, { mode });
  fs.chmodSync(tmp, mode);
  fs.renameSync(tmp, file);
};

export const nodeFs: FileSystem = {
  readText: file => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } },
  writeText: (file, text, mode = 0o600) => atomic(file, text, mode),
  appendText: (file, text) => { mkdir(path.dirname(file)); fs.appendFileSync(file, text, { mode: 0o600 }); },
  readBytes: file => { try { return new Uint8Array(fs.readFileSync(file)); } catch { return null; } },
  writeBytes: (file, data, mode = 0o600) => atomic(file, data, mode),
  exists: file => fs.existsSync(file),
  remove: target => { fs.rmSync(target, { recursive: true, force: true }); },
  mkdirp: mkdir,
  list: dir => { try { return fs.readdirSync(dir); } catch { return []; } },
  readLink: file => { try { return fs.readlinkSync(file); } catch { return null; } },
  symlink: (target, file) => {
    mkdir(path.dirname(file));
    fs.symlinkSync(target, file, process.platform === 'win32' ? 'junction' : 'dir');
  },
};
