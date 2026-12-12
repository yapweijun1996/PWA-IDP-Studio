// Shared by the test-set builder and the integrity check. A set version is a directory plus its manifest; the manifest lists every file
// with its SHA-256, and `set_hash` is the hash of the sorted "path:sha256" lines, so one number identifies the exact content.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
export const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export const fileHash = async path => sha256(await readFile(path));
export const setHash = files => sha256(files.map(f => `${f.path}:${f.sha256}`).sort().join('\n'));
