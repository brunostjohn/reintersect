import type { CallChatMessage } from "$lib/components/calls/types";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import CallChatMessageGuestHost from "./CallChatMessageGuest.test.svelte";

vi.mock("@reintersect/ui/emojiPicker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui/emojiPicker")>()),
  EmojiPicker: (await import("./EmojiPickerStub.test.svelte")).default,
}));

const SHIPIT = {
  id: "emoji-1",
  name: "shipit",
  image: "https://cdn.test/emoji/shipit.png",
  imageTransformedAt: null,
  animated: false,
  deleted: false,
};

const MESSAGE: CallChatMessage = {
  id: "chat-1",
  participantId: "participant-grace",
  kind: "member",
  memberId: "member-grace",
  name: "Grace Hopper",
  image: null,
  imageTransformedAt: null,
  body: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "Pricing page is live " },
          { type: "customEmoji", attrs: { id: "emoji-1", name: "shipit" } },
        ],
      },
    ],
  },
  createdAt: Date.UTC(2026, 8, 22, 15, 0),
  reactions: [],
  customEmoji: [SHIPIT],
};

const cleanups: (() => Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const stubPhone = () => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
};

const renderGuest = (message: CallChatMessage, onReact = vi.fn()) => {
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(CallChatMessageGuestHost, { target, props: { message, onReact } });
  flushSync();
  cleanups.push(async () => {
    await unmount(component);
    target.remove();
  });

  return { target, onReact };
};

const touch = (type: string) =>
  Object.assign(new Event(type, { bubbles: true }), {
    pointerType: "touch",
    clientX: 12,
    clientY: 12,
  });

const longPress = (element: Element | null, whileHeld: () => void = () => undefined) => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  element?.dispatchEvent(touch("pointerdown"));
  vi.advanceTimersByTime(450);
  vi.useRealTimers();
  flushSync();
  whileHeld();
  element?.dispatchEvent(touch("pointerup"));
  flushSync();
};

const firstTextNode = (element: Element | null | undefined) => {
  if (!element) return null;

  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT, {
    acceptNode: (node) =>
      (node.textContent ?? "").trim().length > 0
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP,
  });

  return walker.nextNode();
};

const selectWords = (element: Element | null) => {
  const text = firstTextNode(element?.querySelector("p"));
  const range = document.createRange();

  if (!text) return;

  range.setStart(text, 0);
  range.setEnd(text, 7);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
};

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

const drawerPicker = () =>
  document.querySelector<HTMLButtonElement>("[data-vaul-drawer] [data-testid='plainEmojiPicker']");

test("renders a custom emoji for a guest without a Zero client", () => {
  const { target } = renderGuest(MESSAGE);

  const image = target.querySelector<HTMLImageElement>('img[alt=":shipit:"]');

  expect(target.textContent).toContain("Pricing page is live");
  expect(image?.getAttribute("src")).toBe(SHIPIT.image);
});

test("opens the reaction drawer on a long press for a guest on a phone", async () => {
  stubPhone();
  const { target, onReact } = renderGuest(MESSAGE);

  longPress(target.querySelector("article"));
  await settle();

  const picker = drawerPicker();

  expect(picker).not.toBeNull();

  picker?.click();

  expect(onReact).toHaveBeenCalledWith("chat-1", "🎉");
});

test("leaves a text selection made by the long press alone", async () => {
  stubPhone();
  const { target, onReact } = renderGuest(MESSAGE);
  const article = target.querySelector("article");

  longPress(article, () => selectWords(article));
  await settle();

  expect(drawerPicker()).toBeNull();
  expect(onReact).not.toHaveBeenCalled();
  document.getSelection()?.removeAllRanges();
});

test("marks the message while the press is held", () => {
  stubPhone();
  const { target } = renderGuest(MESSAGE);
  const article = target.querySelector("article");

  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  article?.dispatchEvent(touch("pointerdown"));
  vi.advanceTimersByTime(450);
  flushSync();

  expect(article?.classList.contains("bg-muted/60")).toBe(true);

  article?.dispatchEvent(touch("pointerup"));
  flushSync();
  vi.useRealTimers();

  expect(article?.classList.contains("bg-muted/60")).toBe(false);
});

test("says a refused quote no longer matches instead of offering a retry", () => {
  const { target } = renderGuest({ ...MESSAGE, failed: true, refusedReason: "quote" });

  expect(target.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
    "That quote no longer matches the transcript.",
  );
  expect(target.querySelector('[role="alert"] button')).toBeNull();
});

test("offers a retry for any other failed message", () => {
  const { target } = renderGuest({ ...MESSAGE, failed: true });

  expect(target.querySelector('[role="alert"] button')?.textContent?.trim()).toBe("Try again.");
});

test("ignores a long press on a message that is still sending", async () => {
  stubPhone();
  const { target } = renderGuest({ ...MESSAGE, pending: true });

  longPress(target.querySelector("article"));
  await settle();

  expect(drawerPicker()).toBeNull();
  expect(target.querySelector('button[aria-label="Add reaction"]')).toBeNull();
});
