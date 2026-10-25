export const VOICE_CLIP_SAMPLE_RATE = 16_000;

const BYTES_PER_SAMPLE = 2;

const WAV_HEADER_BYTES = 44;

const writeAscii = (view: DataView, offset: number, text: string) => {
  Array.from(text).forEach((character, index) => {
    view.setUint8(offset + index, character.charCodeAt(0));
  });
};

export const encodeWav = (pcm: Int16Array) => {
  const dataBytes = pcm.length * BYTES_PER_SAMPLE;
  const view = new DataView(new ArrayBuffer(WAV_HEADER_BYTES + dataBytes));

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, WAV_HEADER_BYTES - 8 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, VOICE_CLIP_SAMPLE_RATE, true);
  view.setUint32(28, VOICE_CLIP_SAMPLE_RATE * BYTES_PER_SAMPLE, true);
  view.setUint16(32, BYTES_PER_SAMPLE, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);
  pcm.forEach((sample, index) => {
    view.setInt16(WAV_HEADER_BYTES + index * BYTES_PER_SAMPLE, sample, true);
  });

  return new Uint8Array(view.buffer);
};
