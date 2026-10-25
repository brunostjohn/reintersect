import { MEMO_MAX_MS } from "@reintersect/voice";
import { Effect } from "effect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { VoiceRecorder } from "./voiceRecorder.svelte";

vi.mock("./voicePeaks", () => ({
  decodeVoicePeaks: () => Effect.succeed({ peaks: [0.5, 1], durationMs: 0 }),
  peaksFromSamples: () => [0.25],
}));

class FakeTrack {
  stopped = false;

  stop() {
    this.stopped = true;
  }
}

class FakeStream {
  readonly track = new FakeTrack();

  getTracks() {
    return [this.track];
  }
}

class FakeMediaRecorder extends EventTarget {
  static supported: ReadonlyArray<string> = ["audio/webm;codecs=opus", "audio/mp4"];
  static failing = false;
  static instances: FakeMediaRecorder[] = [];

  static isTypeSupported(type: string) {
    return FakeMediaRecorder.supported.includes(type);
  }

  state: "inactive" | "recording" | "paused" = "inactive";
  readonly mimeType: string;

  constructor(_stream: unknown, options: { readonly mimeType?: string }) {
    super();
    if (FakeMediaRecorder.failing) throw new DOMException("Unsupported", "NotSupportedError");

    this.mimeType = options.mimeType ?? "";
    FakeMediaRecorder.instances.push(this);
  }

  start() {
    this.state = "recording";
  }

  pause() {
    this.state = "paused";
  }

  resume() {
    this.state = "recording";
  }

  stop() {
    if (this.state === "inactive") return;

    this.state = "inactive";
    this.dispatchEvent(
      Object.assign(new Event("dataavailable"), {
        data: new Blob(["voice"], { type: this.mimeType }),
      }),
    );
    this.dispatchEvent(new Event("stop"));
  }
}

class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  readonly close = vi.fn(() => Promise.resolve());

  constructor() {
    FakeAudioContext.instances.push(this);
  }

  createAnalyser() {
    return { fftSize: 0, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(0) };
  }

  createMediaStreamSource() {
    return { connect: () => undefined };
  }
}

const streams: FakeStream[] = [];

const getUserMedia = vi.fn(() => {
  const stream = new FakeStream();

  streams.push(stream);

  return Promise.resolve(stream);
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const recording = async () => {
  const recorder = new VoiceRecorder();

  recorder.start();
  await settle();
  expect(recorder.phase).toBe("recording");

  return recorder;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "performance"] });
  vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
  vi.stubGlobal("AudioContext", FakeAudioContext);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
});

afterEach(() => {
  FakeMediaRecorder.supported = ["audio/webm;codecs=opus", "audio/mp4"];
  FakeMediaRecorder.failing = false;
  FakeMediaRecorder.instances = [];
  FakeAudioContext.instances = [];
  streams.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("VoiceRecorder", () => {
  it("records Opus in WebM when the browser can, and names the file to match", async () => {
    const recorder = await recording();

    vi.advanceTimersByTime(1500);

    const memo = await Effect.runPromise(recorder.finish());

    expect(FakeMediaRecorder.instances[0]?.mimeType).toBe("audio/webm;codecs=opus");
    expect(memo.mimeType).toBe("audio/webm");
    expect(memo.file.type).toBe("audio/webm");
    expect(memo.file.name.endsWith(".webm")).toBe(true);
    expect(memo.durationMs).toBe(1500);
    expect(memo.peaks).toEqual([0.5, 1]);
  });

  it("falls back to MP4 where WebM can't be recorded", async () => {
    FakeMediaRecorder.supported = ["audio/mp4"];

    const recorder = await recording();
    const memo = await Effect.runPromise(recorder.finish());

    expect(FakeMediaRecorder.instances[0]?.mimeType).toBe("audio/mp4");
    expect(memo.file.type).toBe("audio/mp4");
    expect(memo.file.name.endsWith(".m4a")).toBe(true);
  });

  it("leaves the paused stretch out of the elapsed time", async () => {
    const recorder = await recording();

    vi.advanceTimersByTime(3000);
    recorder.pause();

    expect(recorder.phase).toBe("paused");
    expect(FakeMediaRecorder.instances[0]?.state).toBe("paused");

    vi.advanceTimersByTime(5000);

    expect(recorder.elapsedMs).toBe(3000);

    recorder.resume();
    vi.advanceTimersByTime(2000);

    expect(recorder.phase).toBe("recording");
    expect(recorder.elapsedMs).toBe(5000);
  });

  it("stops at the 15 minute cap and keeps what it recorded sendable", async () => {
    const recorder = await recording();

    vi.advanceTimersByTime(MEMO_MAX_MS + 1000);

    expect(recorder.phase).toBe("capped");
    expect(recorder.elapsedMs).toBe(MEMO_MAX_MS);
    expect(FakeMediaRecorder.instances[0]?.state).toBe("paused");

    const memo = await Effect.runPromise(recorder.finish());

    expect(memo.durationMs).toBe(MEMO_MAX_MS);
  });

  it("turns the microphone, the recorder and the audio context off on release", async () => {
    const recorder = await recording();

    recorder.release();

    expect(streams[0]?.track.stopped).toBe(true);
    expect(FakeMediaRecorder.instances[0]?.state).toBe("inactive");
    expect(FakeAudioContext.instances[0]?.close).toHaveBeenCalledOnce();
  });

  it("turns the microphone off when the recorder can't start", async () => {
    FakeMediaRecorder.failing = true;

    const recorder = new VoiceRecorder();

    recorder.start();
    await settle();

    expect(recorder.phase).toBe("failed");
    expect(streams[0]?.track.stopped).toBe(true);

    recorder.release();

    expect(FakeAudioContext.instances).toEqual([]);
  });

  it("turns a microphone off that only opens after the recorder was released", async () => {
    const recorder = new VoiceRecorder();

    recorder.start();
    recorder.release();
    await settle();

    expect(streams[0]?.track.stopped).toBe(true);
    expect(FakeMediaRecorder.instances).toEqual([]);
    expect(recorder.phase).toBe("requesting");
  });
});
