import { spawnSync } from "node:child_process";

const SAMPLE_RATE = 22_050;
const FREQUENCY = 440;
const AMPLITUDE = 0.3 * 32_767;
const HEADER_BYTES = 44;

export const buildWav = () => {
  const sampleCount = SAMPLE_RATE;
  const dataBytes = sampleCount * 2;
  const view = new DataView(new ArrayBuffer(HEADER_BYTES + dataBytes));
  const writeAscii = (offset: number, text: string) => {
    for (const [index, character] of [...text].entries()) {
      view.setUint8(offset + index, character.charCodeAt(0));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  const samples = Array.from({ length: sampleCount }, (_, index) =>
    Math.round(AMPLITUDE * Math.sin((2 * Math.PI * FREQUENCY * index) / SAMPLE_RATE)),
  );

  for (const [index, sample] of samples.entries()) {
    view.setInt16(HEADER_BYTES + index * 2, sample, true);
  }

  return new Uint8Array(view.buffer);
};

export const buildMp3 = () => {
  const result = spawnSync(
    "ffmpeg",
    [
      ...["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "sine=f=440:d=2"],
      ...["-b:a", "48k", "-map_metadata", "-1", "-fflags", "+bitexact", "-flags:a", "+bitexact"],
      ...["-f", "mp3", "pipe:1"],
    ],
    { maxBuffer: 1024 * 1024 },
  );

  if (result.error || result.status !== 0) return undefined;

  return new Uint8Array(result.stdout);
};
