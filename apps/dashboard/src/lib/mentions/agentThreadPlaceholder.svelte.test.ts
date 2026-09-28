import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import { m } from "@reintersect/copy/messages";
import { documentNode, paragraphNode, textNode } from "@reintersect/tiptap/isomorphic";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { AgentThreadPlaceholder } from "./agentThreadPlaceholder.svelte";

type RootReply = Pick<ConversationEventReply, "author" | "content">;

const mocks = vi.hoisted(() => ({
  reintersect: { enabled: true, modelReady: true },
  provide: vi.fn(),
}));

vi.mock("./reintersectMention.svelte", () => ({
  provideReintersectMention: (options: unknown) => {
    mocks.provide(options);
    return mocks.reintersect;
  },
}));

const rootReply = (kind: "member" | "agent") =>
  ({
    author: { id: `${kind}-1`, kind },
    content: documentNode([paragraphNode([textNode("what did we decide?")])]),
  }) as unknown as RootReply;

interface PlaceholderTarget {
  id: string | null;
  reply: RootReply | undefined;
}

const createPlaceholder = (initial: PlaceholderTarget) => {
  const target = $state(initial);
  const controller = { refreshDecorations: vi.fn() };
  const holder: { value?: AgentThreadPlaceholder } = {};
  const cleanup = $effect.root(() => {
    holder.value = new AgentThreadPlaceholder({
      targetId: () => target.id,
      targetReply: () => target.reply,
      controller: () => controller,
    });
  });

  onTestFinished(cleanup);
  flushSync();

  if (holder.value === undefined) throw new Error("Missing agent thread placeholder");

  return { placeholder: holder.value, target, controller };
};

beforeEach(() => {
  mocks.reintersect.enabled = true;
  mocks.reintersect.modelReady = true;
  mocks.provide.mockReset();
});

describe("AgentThreadPlaceholder", () => {
  it("does not read an invalidated target from an editor callback during teardown", () => {
    const target = $state({ revision: 0 });
    const source = { available: true };
    const holder: { value?: AgentThreadPlaceholder } = {};
    const cleanup = $effect.root(() => {
      holder.value = new AgentThreadPlaceholder({
        targetId: () => "thread-1",
        targetReply: () => {
          void target.revision;
          if (!source.available) throw new Error("Post is no longer available");

          return rootReply("agent");
        },
        controller: () => ({ refreshDecorations: vi.fn() }),
      });
    });
    onTestFinished(cleanup);
    flushSync();

    target.revision += 1;
    source.available = false;

    try {
      expect(holder.value?.placeholder).toBe(m.circles_reply_placeholder_agent_thread());
    } finally {
      cleanup();
    }
  });

  it("provides the Reintersect mention for the reply surface", () => {
    createPlaceholder({ id: "thread-1", reply: rootReply("agent") });

    expect(mocks.provide).toHaveBeenCalledWith({ surface: "reply" });
  });

  it("shows the agent hint in a thread the agent owns", () => {
    const { placeholder } = createPlaceholder({ id: "thread-1", reply: rootReply("agent") });

    expect(placeholder.placeholder).toBe(m.circles_reply_placeholder_agent_thread());
    expect(placeholder.hint).toBe(m.circles_reply_placeholder_agent_thread());
  });

  it("shows the no-model hint when the member's model is not ready", () => {
    mocks.reintersect.modelReady = false;

    const { placeholder } = createPlaceholder({ id: "thread-1", reply: rootReply("agent") });

    expect(placeholder.placeholder).toBe(m.circles_reply_placeholder_agent_thread_no_model());
    expect(placeholder.hint).toBe(m.circles_reply_placeholder_agent_thread_no_model());
  });

  it.each([
    ["a normal thread", { id: "thread-1", reply: rootReply("member") }],
    ["the top level", { id: null, reply: rootReply("agent") }],
    ["a thread still loading", { id: "thread-1", reply: undefined }],
  ] as const)("keeps the ordinary placeholder in %s", (_label, target) => {
    const { placeholder } = createPlaceholder({ ...target });

    expect(placeholder.placeholder).toBe(m.circles_reply_placeholder());
    expect(placeholder.hint).toBeUndefined();
  });

  it("keeps the ordinary placeholder with the feature switched off", () => {
    mocks.reintersect.enabled = false;

    const { placeholder } = createPlaceholder({ id: "thread-1", reply: rootReply("agent") });

    expect(placeholder.placeholder).toBe(m.circles_reply_placeholder());
    expect(placeholder.hint).toBeUndefined();
  });

  it("refreshes the editor decorations when the placeholder changes", () => {
    const { placeholder, target, controller } = createPlaceholder({
      id: "thread-1",
      reply: undefined,
    });
    const refreshes = controller.refreshDecorations.mock.calls.length;

    flushSync(() => {
      target.reply = rootReply("agent");
    });

    expect(placeholder.placeholder).toBe(m.circles_reply_placeholder_agent_thread());
    expect(controller.refreshDecorations.mock.calls.length).toBe(refreshes + 1);
  });
});
