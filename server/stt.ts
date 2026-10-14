import { execFile } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

const BIN = process.env.WHISPER_BIN ?? 'whisper-cli';
const MODEL = process.env.WHISPER_MODEL ?? join(homedir(), 'ptype/models/ggml-base.en.bin');

/** Transcribe a WAV buffer to text with whisper.cpp (CPU; Metal is broken here). */
export async function transcribe(wav: Buffer): Promise<string> {
  const path = join(tmpdir(), `ptype-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`);
  writeFileSync(path, wav);
  try {
    writeFileSync(join(tmpdir(), 'ptype-last.wav'), wav);
  } catch {
    /* ignore */
  }
  try {
    const { stdout } = await run(BIN, ['-ng', '-m', MODEL, '-f', path, '-nt', '-np'], {
      maxBuffer: 8 * 1024 * 1024,
      timeout: 120_000,
    });
    // Strip any [timestamp]/[BLANK_AUDIO] noise whisper.cpp emits.
    const text = stdout
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    console.log(`[stt] ${wav.length} bytes hdr=${wav.subarray(0, 44).toString('hex')} -> "${text}"`);
    return text;
  } finally {
    try {
      unlinkSync(path);
    } catch {
      /* ignore */
    }
  }
}
