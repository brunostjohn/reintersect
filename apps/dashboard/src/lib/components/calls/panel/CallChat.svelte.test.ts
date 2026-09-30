import type { Editor } from "@tiptap/core";
import type { CallChatMessage, CallDoIt } from "$lib/components/calls/types";
import { flushSync, mount, tick, unmount } from "svelte";
import { afterEach, beforeAll, expect, test, vi } from "vitest";
import CallChatTestHost from "./CallChat.test.svelte";

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$lib/components", async () => ({
  Shortcut: (await import("$lib/components/Shortcut.svelte")).default,
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const body = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const MINUTE = 60_000;

const message = (id: string, name: string, createdAt: number): CallChatMessage => ({
  id,
  participantId: `participant-${name}`,
  kind: "member",
  memberId: `member-${name}`,
  name,
  image: null,
  imageTransformedAt: null,
  body: body(`Hello from ${name}`),
  createdAt,
  reactions: [],
});

const MESSAGES = [
  message("m1", "Grace", 0),
  message("m2", "Grace", MINUTE),
  message("m3", "Priya", 2 * MINUTE),
  message("m4", "Priya", 9 * MINUTE),
];

const cleanups: (() => Promise<void>)[] = [];

beforeAll(() => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(600);
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(360);
});

afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const setup = (
  viewer: "member" | "guest",
  messages = MESSAGES,
  systemLines: readonly CallDoIt[] = [],
) => {
  const onSend = vi.fn();
  const onReact = vi.fn();
  const target = document.createElement("div");
  document.body.append(target);
  const component = mount(CallChatTestHost, {
    target,
    props: { messages, viewer, onSend, onReact, systemLines },
  });
  flushSync();

  cleanups.push(async () => {
    await unmount(component);
    target.remove();
  });

  const editable = target.querySelector<HTMLElement>("[contenteditable=true]");
  const editor = (editable as unknown as { editor: Editor } | null)?.editor;
  const sendButton = target.querySelector<HTMLButtonElement>('button[aria-label="Send"]');

  return { target, onSend, onReact, editor, sendButton };
};

test("shows one avatar per author run and collapses the header within three minutes", async () => {
  const { target } = setup("member");

  await tick();
  flushSync();

  expect(target.querySelectorAll("article")).toHaveLength(4);
  expect(target.querySelectorAll("[data-avatar-root]")).toHaveLength(3);
  expect(target.textContent).toContain("Hello from Grace");
});

test("keeps the send button inside the composer until there's something to send", async () => {
  const { target, onSend, editor, sendButton } = setup("member");

  expect(sendButton).not.toBeNull();
  expect(
    sendButton?.closest(".rounded-xl")?.querySelector("[contenteditable=true]"),
  ).not.toBeNull();
  expect(sendButton?.disabled).toBe(true);

  editor?.commands.insertContent("Sharing the deck");
  await tick();
  flushSync();

  expect(sendButton?.disabled).toBe(false);
  sendButton?.click();

  expect(onSend).toHaveBeenCalledWith(body("Sharing the deck"));
  expect(editor?.isEmpty).toBe(true);
  expect(target.querySelector(".ProseMirror[contenteditable=true]")).not.toBeNull();
});

test("guests get the same composer without mentions", async () => {
  const { editor, sendButton, onSend } = setup("guest", []);

  expect(editor?.extensionManager.extensions.some(({ name }) => name === "mention")).toBe(false);

  editor?.commands.insertContent("Hi all");
  await tick();
  flushSync();
  sendButton?.click();

  expect(onSend).toHaveBeenCalledWith(body("Hi all"));
});

test("members can mention people", () => {
  const { editor } = setup("member", []);

  expect(editor?.extensionManager.extensions.some(({ name }) => name === "mention")).toBe(true);
});

test("shows reaction counts, marks the viewer's own and toggles on click", async () => {
  const { target, onReact } = setup("member", [
    {
      ...message("m1", "Grace", 0),
      reactions: [
        { emoji: "🎉", count: 2, identities: ["member:me", "guest:g"] },
        { emoji: "👀", count: 1, identities: ["guest:g"] },
      ],
    },
  ]);

  await tick();
  flushSync();

  const chips = [...target.querySelectorAll<HTMLButtonElement>('[aria-label="Reactions"] button')];

  expect(chips.map((chip) => chip.getAttribute("aria-label"))).toEqual([
    "Remove 🎉 reaction. 2 people have reacted.",
    "Add 👀 reaction. 1 person has reacted.",
  ]);
  expect(chips.map((chip) => chip.getAttribute("aria-pressed"))).toEqual(["true", "false"]);

  chips[1]?.click();

  expect(onReact).toHaveBeenCalledWith("m1", "👀");
  expect(target.querySelector('button[aria-label="Add reaction"]')).not.toBeNull();
});

const run = (overrides: Partial<CallDoIt>): CallDoIt => ({
  echoId: "echo-request",
  memberId: "member-Bruno",
  name: "Bruno",
  conversationId: "conversation-1",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: 90_000,
  finishedAt: null,
  ...overrides,
});

test("puts a do it line between the messages around it and breaks the author run", async () => {
  const { target } = setup("member", MESSAGES, [run({ startedAt: 30_000 })]);

  await tick();
  flushSync();

  const rows = [...target.querySelectorAll("ol > li")].map((node) =>
    node.textContent?.replace(/\s+/gu, " ").trim(),
  );

  expect(rows).toHaveLength(5);
  expect(rows[1]).toContain("Bruno's agent is on it: Get the Q2 numbers");
  expect(target.querySelectorAll("[data-avatar-root]")).toHaveLength(4);
});

test("turns the line into the run's answer with a link to it", async () => {
  const { target } = setup(
    "member",
    [],
    [run({ state: "done", summary: "Q2 closed at 412k.", finishedAt: 120_000 })],
  );

  await tick();
  flushSync();

  expect(target.textContent).toContain("Bruno's agent: Q2 closed at 412k.");
  expect(target.querySelector("a[href='/agents/conversation-1']")?.textContent?.trim()).toBe(
    "Open the run",
  );
});

test("says when the run couldn't finish", async () => {
  const { target } = setup("member", [], [run({ state: "failed", finishedAt: 120_000 })]);

  await tick();
  flushSync();

  expect(target.textContent).toContain("Bruno's agent couldn't finish.");
});

test("shows reaction chips in the live chat with no selection surface", async () => {
  const { target } = setup("member", [
    {
      ...message("m1", "Grace", 0),
      reactions: [{ emoji: "👀", count: 1, identities: ["guest:g"] }],
    },
    message("m2", "Priya", 5 * MINUTE),
  ]);

  await tick();
  flushSync();

  const chips = [...target.querySelectorAll<HTMLButtonElement>('[aria-label="Reactions"] button')];

  expect(chips.map((chip) => chip.getAttribute("aria-label"))).toEqual([
    "Add 👀 reaction. 1 person has reacted.",
  ]);
  expect(target.querySelector("[data-anchor-kind]")).toBeNull();
  expect(document.querySelector('[aria-label="Actions for the selected words"]')).toBeNull();
  expect(target.querySelector('[aria-label="Selected words"]')).toBeNull();
});
