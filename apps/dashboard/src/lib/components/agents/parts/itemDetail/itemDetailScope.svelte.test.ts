import type { TranscriptPart } from "@reintersect/database/agentTranscript";
import type { ItemDetailScope } from "./types";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import { projectHarnessDetail } from "$lib/components/agents/harness/harnessItems";
import ItemDetailScopeHarness from "./ItemDetailScopeHarness.test.svelte";
import { retainPart } from "./retainedParts.svelte";

const SESSION = { memberId: "member-1", orgId: "organization-1", userId: "user-1" };
const CONVERSATION_ID = "chat-1";
const MESSAGE_ID = "projected-message";
const COMPLETE = { type: "complete" };
const UNKNOWN = { type: "unknown" };

interface ScopeOptions {
  partIndex: number;
  enabled: boolean;
  active: boolean;
}

class FakeView {
  current = $state.raw<unknown>(undefined);
  details = $state.raw<unknown>(UNKNOWN);
  destroy = vi.fn();
  updateTTL = vi.fn();
}

const createZero = () => {
  const view = new FakeView();
  const zero = {
    clientID: "test",
    context: SESSION,
    current: {
      preload: vi.fn(() => ({ cleanup: vi.fn(), complete: new Promise<void>(() => undefined) })),
    },
    destroyView: vi.fn(),
    materialize: vi.fn(() => view),
  };

  return { view, context: new Map<unknown, unknown>([[ZERO_CONTEXT_KEY, zero]]) };
};

const textPart = (text: string) => ({ type: "text", text }) satisfies TranscriptPart;

const shout = (part: TranscriptPart): TranscriptPart =>
  part.type === "text" ? { ...part, text: part.text.toUpperCase() } : part;

const mounted: Array<ReturnType<typeof mount>> = [];

interface MountScopeOptions {
  context: Map<unknown, unknown>;
  scope: ItemDetailScope;
  options: ScopeOptions;
}

const mountScope = ({ context, scope, options }: MountScopeOptions) => {
  const component = mount(ItemDetailScopeHarness, {
    target: document.body,
    context,
    props: { getScope: () => scope, getOptions: () => options },
  });

  mounted.push(component);
  flushSync();

  return component;
};

afterEach(async () => {
  await Promise.all(mounted.splice(0).map((component) => unmount(component)));
  document.body.replaceChildren();
});

describe("item detail scope projection", () => {
  it("projects the live part it hands to the step", () => {
    const harness = mountScope({
      context: createZero().context,
      scope: {
        conversationId: CONVERSATION_ID,
        messageId: MESSAGE_ID,
        livePart: () => textPart("streaming"),
        project: shout,
      },
      options: { partIndex: 1, enabled: true, active: false },
    });

    expect(harness.part()).toStrictEqual(textPart("STREAMING"));
    expect(harness.status()).toBe("ready");
  });

  it("projects the Zero detail once it arrives", () => {
    const zero = createZero();
    const harness = mountScope({
      context: zero.context,
      scope: {
        conversationId: CONVERSATION_ID,
        messageId: MESSAGE_ID,
        livePart: () => undefined,
        project: shout,
      },
      options: { partIndex: 2, enabled: true, active: false },
    });

    expect(harness.part()).toBeUndefined();
    expect(harness.status()).toBe("loading");

    zero.view.current = {
      itemId: `${MESSAGE_ID}:2`,
      conversationId: CONVERSATION_ID,
      part: textPart("persisted"),
    };
    zero.view.details = COMPLETE;
    flushSync();

    expect(harness.part()).toStrictEqual(textPart("PERSISTED"));
    expect(harness.status()).toBe("ready");
  });

  it("projects a retained part while the Zero row loads", () => {
    retainPart(`${MESSAGE_ID}:3`, textPart("handed over"));

    const harness = mountScope({
      context: createZero().context,
      scope: {
        conversationId: CONVERSATION_ID,
        messageId: MESSAGE_ID,
        livePart: () => undefined,
        project: shout,
      },
      options: { partIndex: 3, enabled: true, active: false },
    });

    expect(harness.part()).toStrictEqual(textPart("HANDED OVER"));
  });

  it("hands the part through untouched without a projection", () => {
    const live = textPart("as streamed");
    const harness = mountScope({
      context: createZero().context,
      scope: { conversationId: CONVERSATION_ID, messageId: MESSAGE_ID, livePart: () => live },
      options: { partIndex: 4, enabled: true, active: false },
    });

    expect(harness.part()).toBe(live);
  });

  it("turns a raw harness command into the command row's own part", () => {
    const raw = {
      type: "tool-bash",
      toolCallId: "toolu_scope_bash",
      state: "output-available",
      providerExecuted: true,
      input: { command: "pnpm test", description: "Run the tests" },
      output: { stdout: "ok", stderr: "", interrupted: false, isImage: false },
    } as unknown as TranscriptPart;
    const harness = mountScope({
      context: createZero().context,
      scope: {
        conversationId: CONVERSATION_ID,
        messageId: MESSAGE_ID,
        livePart: () => raw,
        project: projectHarnessDetail({ live: false }),
      },
      options: { partIndex: 5, enabled: true, active: false },
    });

    expect(harness.part()).toMatchObject({
      type: "tool-RunCommand",
      toolCallId: "toolu_scope_bash",
      output: { command: "pnpm test", output: "ok" },
    });
  });
});
