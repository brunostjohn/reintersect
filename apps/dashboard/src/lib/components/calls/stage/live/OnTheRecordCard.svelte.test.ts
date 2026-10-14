import type { CallTranscriptLine } from "$lib/components/calls/types";
import { flushSync, mount, unmount } from "svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OnTheRecordCard from "./OnTheRecordCard.svelte";
import { OnTheRecord } from "./onTheRecord.svelte";

HTMLElement.prototype.animate = () => ({ cancel: vi.fn() }) as never;

class NoopResizeObserver {
  observe() {}
  disconnect() {}
}

const LINES: readonly CallTranscriptLine[] = [
  {
    id: "segment-0",
    seq: 0,
    participantIdentity: "member:grace",
    name: "Grace Hopper",
    startMs: 872_000,
    endMs: 874_000,
    text: "No launch before the audit.",
    final: true,
  },
];

const mounted: Array<() => Promise<void>> = [];

interface RenderAnswers {
  readonly posted?: boolean;
  readonly dropped?: boolean;
  readonly pair?: boolean;
}

const PAIR_COPY = {
  post: "Post to your direct messages",
  posted: "Posted to your direct messages.",
};

const render = (
  lines: readonly CallTranscriptLine[],
  { posted = true, dropped = true, pair = false }: RenderAnswers = {},
) => {
  const postToConversation = vi.fn(() => Promise.resolve(posted));
  const holder: { record?: OnTheRecord } = {};
  const disposeRoot = $effect.root(() => {
    holder.record = new OnTheRecord({
      enabled: () => true,
      transcript: () => lines,
      target: () => ({
        callId: "call-1",
        postId: pair ? null : "post-1",
        timelineOriginMs: 1_000_000,
        conversationCopy: pair ? PAIR_COPY : undefined,
        actions: { postToConversation },
      }),
      dropInChat: () => Promise.resolve(dropped),
    });
  });
  const { record } = holder;

  if (!record) throw new Error("Expected a record");

  record.show("key");

  const target = document.createElement("div");

  document.body.append(target);

  const component = mount(OnTheRecordCard, { target, props: { record } });

  flushSync();
  mounted.push(async () => {
    await unmount(component);
    disposeRoot();
    target.remove();
  });

  return { target, record, postToConversation };
};

const settle = async () => {
  await Promise.resolve();
  await Promise.resolve();
  flushSync();
};

const text = (node: Element | null) => node?.textContent?.replace(/\s+/gu, " ").trim() ?? "";

const button = (target: HTMLElement, label: string) =>
  Array.from(target.querySelectorAll("button")).find((candidate) => text(candidate) === label);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
});

afterEach(async () => {
  for (const dispose of mounted.splice(0)) await dispose();
  vi.unstubAllGlobals();
});

describe("OnTheRecordCard", () => {
  it("is a non-modal dialog named Put on the record that takes focus", () => {
    const { target } = render(LINES);
    const dialog = target.querySelector("[role='dialog']");
    const title = dialog?.getAttribute("aria-labelledby") ?? "";

    expect(dialog?.getAttribute("aria-modal")).toBe("false");
    expect(text(document.getElementById(title))).toBe("Put on the record");
    expect(document.activeElement).toBe(dialog);
    expect(text(dialog)).toContain("Call · 14:32");
  });

  it("shows the empty state without actions when nothing final was said", () => {
    const { target } = render([]);

    expect(text(target)).toContain("Nothing to put on the record yet.");
    expect(button(target, "Post to the conversation")).toBeUndefined();
    expect(target.querySelectorAll("[role='slider']")).toHaveLength(0);
  });

  it("trims from the keyboard on a handle and fades the words it leaves out", () => {
    const { target, record } = render(LINES);
    const [start, end] = Array.from(target.querySelectorAll<HTMLElement>("[role='slider']"));

    end?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    start?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    flushSync();

    expect(record.trim).toEqual({ start: 1, end: 3 });
    expect(start?.getAttribute("aria-valuetext")).toBe("launch, word 2 of 5");
    expect(target.querySelector("[data-record-word='0']")?.className).toContain(
      "text-foreground/35",
    );
    expect(target.querySelector("[data-record-word='1']")?.className).not.toContain(
      "text-foreground/35",
    );
  });

  it("posts to the conversation and says so when the post fails", async () => {
    const { target, postToConversation } = render(LINES, { posted: false });

    button(target, "Post to the conversation")?.click();
    await settle();

    expect(postToConversation).toHaveBeenCalledOnce();
    expect(text(target.querySelector("[role='status']"))).toBe(
      "Couldn't post the quote. Try again.",
    );
    expect(button(target, "Post to the conversation")?.disabled).toBe(false);
  });

  it("confirms a quote posted to the conversation and locks the handles", async () => {
    const { target } = render(LINES);

    button(target, "Post to the conversation")?.click();
    await settle();

    expect(text(target.querySelector("[role='status']"))).toBe("Posted to the conversation.");
    expect(target.querySelector("[role='slider']")?.getAttribute("aria-disabled")).toBe("true");
  });

  it("says a quote dropped in chat landed only when the chat confirms it", async () => {
    const confirmed = render(LINES);

    button(confirmed.target, "Drop in chat")?.click();
    await settle();

    expect(text(confirmed.target.querySelector("[role='status']"))).toBe("Dropped in chat.");

    const refused = render(LINES, { dropped: false });

    button(refused.target, "Drop in chat")?.click();
    await settle();

    expect(text(refused.target.querySelector("[role='status']"))).toBe(
      "Couldn't post the quote. Try again.",
    );
  });

  it("names the direct messages as the second destination on a 1:1 call", async () => {
    const { target, postToConversation } = render(LINES, { pair: true });

    expect(button(target, "Post to the conversation")).toBeUndefined();
    expect(button(target, "Drop in chat")).toBeDefined();

    button(target, "Post to your direct messages")?.click();
    await settle();

    expect(postToConversation).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        type: "quote",
        attrs: expect.objectContaining({
          source: expect.objectContaining({ kind: "call", id: "call-1", postId: null }),
        }),
      }),
    );
    expect(text(target.querySelector("[role='status']"))).toBe("Posted to your direct messages.");
  });

  it("cannot be closed while the quote is posting", () => {
    const { target, record } = render(LINES);

    button(target, "Post to the conversation")?.click();
    flushSync();

    const close = target.querySelector<HTMLButtonElement>("button[aria-label='Close']");

    expect(close?.disabled).toBe(true);
    close?.click();
    expect(record.open).toBe(true);
  });
});
