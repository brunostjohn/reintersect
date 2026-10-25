import { describe, expect, it } from "@effect/vitest";
import { encodeWav, VOICE_CLIP_SAMPLE_RATE } from "./wav";

const ascii = (bytes: Uint8Array, start: number, end: number) =>
  String.fromCharCode(...bytes.slice(start, end));

describe("encodeWav", () => {
  it("writes a 16 kHz mono 16-bit PCM header", () => {
    const wav = encodeWav(new Int16Array([0, 1, -1, 32_767]));
    const view = new DataView(wav.buffer);

    expect(wav.byteLength).toBe(44 + 8);
    expect(ascii(wav, 0, 4)).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + 8);
    expect(ascii(wav, 8, 16)).toBe("WAVEfmt ");
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(VOICE_CLIP_SAMPLE_RATE);
    expect(view.getUint32(28, true)).toBe(VOICE_CLIP_SAMPLE_RATE * 2);
    expect(view.getUint16(32, true)).toBe(2);
    expect(view.getUint16(34, true)).toBe(16);
    expect(ascii(wav, 36, 40)).toBe("data");
    expect(view.getUint32(40, true)).toBe(8);
  });

  it("stores samples little-endian after the header", () => {
    const wav = encodeWav(new Int16Array([258, -2]));
    const view = new DataView(wav.buffer);

    expect(Array.from(wav.slice(44, 46))).toStrictEqual([2, 1]);
    expect(view.getInt16(46, true)).toBe(-2);
  });

  it("encodes an empty clip as a bare header", () => {
    expect(encodeWav(new Int16Array()).byteLength).toBe(44);
  });
});
