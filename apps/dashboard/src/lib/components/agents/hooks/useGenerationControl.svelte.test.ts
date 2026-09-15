import { afterEach, assert, expect, it, vi } from "vitest";
import { GenerationControlState } from "./useGenerationControl.svelte";

const mutation = vi.hoisted(() => ({
  isPending: false,
  mutateAsync: vi.fn(async (_id: string) => {}),
}));
vi.mock("@tanstack/svelte-query", () => ({ createMutation: () => mutation }));
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

it("explicit Stop cancels the local reader and then requests durable generation cancellation", async () => {
  const local = Promise.withResolvers<void>();
  const stopLocal = vi.fn(() => local.promise);
  const owned: { control?: GenerationControlState } = {};
  cleanups.push(
    $effect.root(() => {
      owned.control = new GenerationControlState(() => ({
        chat: undefined,
        stopLocal,
        conversationId: "conversation-a",
        ongoingStreamId: "stream-a",
        isPendingGeneration: false,
      }));
    }),
  );
  const { control } = owned;
  assert(control);
  const stopped = control.stop();
  expect(stopLocal).toHaveBeenCalledTimes(1);
  expect(mutation.mutateAsync).not.toHaveBeenCalled();
  local.resolve();
  await stopped;
  expect(mutation.mutateAsync).toHaveBeenCalledWith("conversation-a");
});
