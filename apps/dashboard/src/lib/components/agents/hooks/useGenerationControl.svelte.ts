import type { Chat } from "@ai-sdk/svelte";
import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import { createMutation } from "@tanstack/svelte-query";
import { Effect, Schedule } from "effect";
import { APIClient, eq } from "$lib/effect";

const STOP_RETRY_SCHEDULE = Schedule.spaced("500 millis").pipe(
  Schedule.jittered,
  Schedule.intersect(Schedule.recurs(10)),
);

const isStopRetryableError = (error: { _tag: string }) =>
  error._tag === "NotFoundError" || error._tag === "GenericError";

interface UseGenerationControlInputs {
  chat: Chat<AgentUIMessage> | undefined;
  stopLocal: () => Promise<void>;
  conversationId: string | undefined;
  ongoingStreamId: string | null;
  isPendingGeneration: boolean;
}

export class GenerationControlState {
  readonly #inputs: () => UseGenerationControlInputs;

  readonly #stopMutation = createMutation(() =>
    eq.mutationOptions({
      mutationFn: Effect.fnUntraced(function* (conversationId: string) {
        const client = yield* APIClient;

        return yield* client.Chat.stopGeneration({ path: { id: conversationId } }).pipe(
          Effect.retry({ schedule: STOP_RETRY_SCHEDULE, while: isStopRetryableError }),
        );
      }),
    }),
  );

  readonly #isGenerating = $derived.by(() => {
    const { chat, ongoingStreamId, isPendingGeneration } = this.#inputs();

    return (
      chat?.status === "submitted" ||
      chat?.status === "streaming" ||
      ongoingStreamId !== null ||
      isPendingGeneration
    );
  });

  constructor(inputs: () => UseGenerationControlInputs) {
    this.#inputs = inputs;
  }

  get isGenerating() {
    return this.#isGenerating;
  }

  get isPending() {
    return this.#inputs().isPendingGeneration;
  }

  get isStopping() {
    return this.#stopMutation.isPending;
  }

  async stop() {
    const { stopLocal, conversationId } = this.#inputs();

    if (conversationId === undefined || this.#stopMutation.isPending) return;

    await stopLocal();
    await this.#stopMutation.mutateAsync(conversationId).catch(() => undefined);
  }
}

export const useGenerationControl = (inputs: () => UseGenerationControlInputs) =>
  new GenerationControlState(inputs);
