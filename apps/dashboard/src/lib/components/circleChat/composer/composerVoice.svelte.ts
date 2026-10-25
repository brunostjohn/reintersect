import type { VoiceMemoCancelReason } from "$lib/analytics/types";
import type { InlineReplyTarget } from "$lib/components/circleChat/types";
import type { MemoSendOptions } from "./chatComposerSend.svelte";
import type { VoiceDiscardTrigger, VoiceRecorderPhase } from "./types";
import { m } from "@reintersect/copy/messages";
import { Effect } from "effect";
import { untrack } from "svelte";
import { toast } from "svelte-sonner";
import { captureRecordingCancelled } from "./voiceMemoCapture";
import { VoiceRecorder } from "./voiceRecorder.svelte";

const MICROPHONE_TROUBLE: ReadonlySet<VoiceRecorderPhase> = new Set([
  "denied",
  "missing",
  "failed",
]);

type DiscardReason = Exclude<VoiceMemoCancelReason, "permission">;

export interface ComposerVoiceOptions {
  readonly takeReplyTarget: () => InlineReplyTarget | null;
  readonly send: (options: MemoSendOptions) => void;
  readonly onClose: () => void;
}

export const useComposerVoice = ({ takeReplyTarget, send, onClose }: ComposerVoiceOptions) => {
  let recorder = $state.raw<VoiceRecorder | null>(null);

  const discardRecording = (current: VoiceRecorder, reason: DiscardReason) => {
    captureRecordingCancelled({
      durationMs: current.elapsedMs,
      reason: MICROPHONE_TROUBLE.has(current.phase) ? "permission" : reason,
    });
    current.release();
    recorder = null;
  };

  const cancel = (trigger: VoiceDiscardTrigger) => {
    if (recorder === null) return;

    discardRecording(recorder, trigger);
    onClose();
  };

  const open = () => {
    if (recorder !== null) return;

    const next = new VoiceRecorder();

    recorder = next;
    next.start();
  };

  const finish = () => {
    const current = recorder;
    if (current === null || current.phase === "finishing") return;

    const replyTarget = takeReplyTarget();

    recorder = null;
    onClose();
    Effect.runFork(
      current.finish().pipe(
        Effect.match({
          onFailure: () => {
            current.release();
            toast.error(m.voice_memos_send_failed());
          },
          onSuccess: (recording) => send({ recording, replyTarget }),
        }),
      ),
    );
  };

  $effect(
    () => () =>
      untrack(() => {
        if (recorder !== null) discardRecording(recorder, "navigation");
      }),
  );

  return {
    open,
    finish,
    cancel,
    get strip() {
      return recorder;
    },
  };
};
