import type { InlineReplyTarget } from "$lib/components/circleChat/types";
import type { MemoSendOptions } from "./chatComposerSend.svelte";
import type { VoiceRecorderPhase, VoiceRecording } from "./types";
import { m } from "@reintersect/copy/messages";
import { flushSync } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ADA } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
import { useComposerVoice } from "./composerVoice.svelte";

const captured = vi.hoisted(() => vi.fn());
const toastError = vi.hoisted(() => vi.fn());
const finishing = vi.hoisted(() => ({ fails: false }));
const recorders = vi.hoisted(
  (): Array<{ release: () => void; phase: string; elapsedMs: number }> => [],
);

vi.mock("./voiceMemoCapture", () => ({ captureRecordingCancelled: captured }));

vi.mock("svelte-sonner", () => ({ toast: { error: toastError } }));

vi.mock("./voiceRecorder.svelte", async () => {
  const { Effect } = await import("effect");

  class FakeVoiceRecorder {
    phase: VoiceRecorderPhase = "recording";
    elapsedMs = 12_000;
    readonly release = vi.fn();
    readonly start = vi.fn();

    constructor() {
      recorders.push(this);
    }

    finish = () =>
      finishing.fails
        ? Effect.fail({ _tag: "VoiceRecordingEmptyError" as const })
        : Effect.succeed({
            file: new File(["voice"], "Voice memo.webm", { type: "audio/webm" }),
            durationMs: 11_800,
            peaks: [0.5],
            mimeType: "audio/webm",
          } satisfies VoiceRecording);
  }

  return { VoiceRecorder: FakeVoiceRecorder };
});

const ADA_REPLY: InlineReplyTarget = {
  kind: "message",
  messageId: "message-ada",
  streamEntryId: null,
  author: ADA,
  snippet: "Can we hold the pricing floor?",
  attachmentCount: 0,
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

interface MountVoiceOptions {
  readonly takeReplyTarget?: () => InlineReplyTarget | null;
}

const mountVoice = (options: MountVoiceOptions = {}) => {
  const send = vi.fn<(options: MemoSendOptions) => void>();
  const onClose = vi.fn();
  const takeReplyTarget = vi.fn<() => InlineReplyTarget | null>(
    options.takeReplyTarget ?? (() => null),
  );
  const holder: { voice?: ReturnType<typeof useComposerVoice> } = {};

  const cleanup = $effect.root(() => {
    holder.voice = useComposerVoice({ takeReplyTarget, send, onClose });
  });

  flushSync();

  const { voice } = holder;
  if (voice === undefined) throw new Error("Expected the composer voice hook");

  return { voice, send, onClose, takeReplyTarget, cleanup };
};

afterEach(() => {
  recorders.length = 0;
  finishing.fails = false;
  captured.mockReset();
  toastError.mockReset();
});

describe("useComposerVoice", () => {
  it("closes the strip at once on Send, then hands the finished recording to send", async () => {
    const { voice, send, onClose, cleanup } = mountVoice();

    voice.open();
    voice.finish();
    flushSync();

    expect(voice.strip).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();

    await settle();

    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.lastCall?.[0]).toMatchObject({
      recording: { durationMs: 11_800, peaks: [0.5], mimeType: "audio/webm" },
      replyTarget: null,
    });
    cleanup();
  });

  it("takes the reply target at Send so the memo answers the message it was recorded for", async () => {
    const { voice, send, takeReplyTarget, cleanup } = mountVoice({
      takeReplyTarget: () => ADA_REPLY,
    });

    voice.open();
    voice.finish();
    await settle();

    expect(takeReplyTarget).toHaveBeenCalledOnce();
    expect(send.mock.lastCall?.[0].replyTarget).toBe(ADA_REPLY);
    cleanup();
  });

  it("toasts the memo error and sends nothing when the recording can't finish", async () => {
    finishing.fails = true;

    const { voice, send, cleanup } = mountVoice();

    voice.open();
    voice.finish();
    await settle();

    expect(send).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledWith(m.voice_memos_send_failed());
    expect(recorders[0]?.release).toHaveBeenCalled();
    cleanup();
  });

  it("keeps sending a memo after the composer unmounts and reports no navigation cancel", async () => {
    const { voice, send, cleanup } = mountVoice();

    voice.open();
    voice.finish();
    flushSync();
    cleanup();
    await settle();

    expect(send).toHaveBeenCalledOnce();
    expect(captured).not.toHaveBeenCalled();
  });

  it("discards a recording in progress when the composer unmounts", () => {
    const { voice, send, cleanup } = mountVoice();

    voice.open();
    flushSync();
    cleanup();

    expect(recorders[0]?.release).toHaveBeenCalled();
    expect(captured).toHaveBeenCalledWith({ durationMs: 12_000, reason: "navigation" });
    expect(send).not.toHaveBeenCalled();
  });

  it("discards the recording on Esc or the X and reports the trigger", () => {
    const { voice, onClose, cleanup } = mountVoice();

    voice.open();
    voice.cancel("esc");
    flushSync();

    expect(voice.strip).toBeNull();
    expect(onClose).toHaveBeenCalledOnce();
    expect(captured).toHaveBeenCalledWith({ durationMs: 12_000, reason: "esc" });

    voice.open();
    voice.cancel("button");

    expect(captured).toHaveBeenLastCalledWith({ durationMs: 12_000, reason: "button" });
    cleanup();
  });

  it("reports a microphone problem as a permission cancel", () => {
    const { voice, cleanup } = mountVoice();

    voice.open();

    const [recorder] = recorders;
    if (recorder === undefined) throw new Error("Expected a recorder");

    recorder.phase = "denied";
    voice.cancel("button");

    expect(captured).toHaveBeenCalledWith({ durationMs: 12_000, reason: "permission" });
    cleanup();
  });

  it("ignores a second Send while the first recording is still finishing", async () => {
    const { voice, send, cleanup } = mountVoice();

    voice.open();
    voice.finish();
    voice.finish();
    await settle();

    expect(send).toHaveBeenCalledOnce();
    cleanup();
  });
});
