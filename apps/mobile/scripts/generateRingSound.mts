import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

const OUTPUT_PATH = join(import.meta.dirname, "..", "assets", "sounds", "ring.wav");

const SAMPLE_RATE = 44_100;
const BYTES_PER_SAMPLE = 2;
const HEADER_BYTES = 44;
const PCM_FORMAT = 1;
const MONO = 1;
const FULL_SCALE = 32_767;

const RING_INTERVAL_SECONDS = 2.4;
const NOTE_SECONDS = 0.9;
const ATTACK_SECONDS = 0.02;
const PEAK_GAIN = 0.45;
const FLOOR_GAIN = 0.0001;

const NOTES = [
  { frequency: 659.25, offset: 0 },
  { frequency: 987.77, offset: 0.16 },
] as const;

const envelope = (elapsed: number) => {
  if (elapsed < 0 || elapsed >= NOTE_SECONDS) return 0;
  if (elapsed < ATTACK_SECONDS) return (PEAK_GAIN * elapsed) / ATTACK_SECONDS;

  const decay = (elapsed - ATTACK_SECONDS) / (NOTE_SECONDS - ATTACK_SECONDS);

  return PEAK_GAIN * (FLOOR_GAIN / PEAK_GAIN) ** decay;
};

const sampleAt = (seconds: number) =>
  NOTES.reduce((sum, { frequency, offset }) => {
    const elapsed = seconds - offset;

    return sum + envelope(elapsed) * Math.sin(2 * Math.PI * frequency * elapsed);
  }, 0);

const sampleCount = Math.round(SAMPLE_RATE * RING_INTERVAL_SECONDS);
const dataBytes = sampleCount * BYTES_PER_SAMPLE;
const wav = Buffer.alloc(HEADER_BYTES + dataBytes);

wav.write("RIFF", 0, "ascii");
wav.writeUInt32LE(HEADER_BYTES - 8 + dataBytes, 4);
wav.write("WAVE", 8, "ascii");
wav.write("fmt ", 12, "ascii");
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(PCM_FORMAT, 20);
wav.writeUInt16LE(MONO, 22);
wav.writeUInt32LE(SAMPLE_RATE, 24);
wav.writeUInt32LE(SAMPLE_RATE * MONO * BYTES_PER_SAMPLE, 28);
wav.writeUInt16LE(MONO * BYTES_PER_SAMPLE, 32);
wav.writeUInt16LE(BYTES_PER_SAMPLE * 8, 34);
wav.write("data", 36, "ascii");
wav.writeUInt32LE(dataBytes, 40);

Array.from({ length: sampleCount }, (_, index) => sampleAt(index / SAMPLE_RATE)).forEach(
  (sample, index) => {
    const clamped = Math.max(-1, Math.min(1, sample));

    wav.writeInt16LE(Math.round(clamped * FULL_SCALE), HEADER_BYTES + index * BYTES_PER_SAMPLE);
  },
);

await mkdir(dirname(OUTPUT_PATH), { recursive: true });
await writeFile(OUTPUT_PATH, wav);
