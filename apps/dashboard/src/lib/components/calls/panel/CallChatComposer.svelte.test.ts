import type { Editor } from "@tiptap/core";
import type { ComponentProps } from "svelte";
import { getIntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/svelte";
import { tick } from "svelte";
import { afterEach, expect, test, vi } from "vitest";
import CallChatComposerHost from "./CallChatComposer.test.svelte";

vi.mock("$lib/components", async () => ({
  Shortcut: (await import("$lib/components/Shortcut.svelte")).default,
}));
vi.mock("@reintersect/ui/emojiPicker", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/ui/emojiPicker")>()),
  EmojiPicker: (await import("./EmojiPickerStub.test.svelte")).default,
}));

class NoopResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const stubPhone = (phone: boolean) => {
  vi.stubGlobal("ResizeObserver", NoopResizeObserver);
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: phone && query.includes("max-width"),
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));
};

const settle = async () => {
  await tick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await tick();
};

const CONVERSATION = {
  callId: "call-1",
  postId: "post-1",
  teamId: "circle-1",
  teamSlug: "design",
  title: "Weekly design review",
};

const renderComposer = async (props: Partial<ComponentProps<typeof CallChatComposerHost>> = {}) => {
  const { container } = render(CallChatComposerHost, { props: { onSend: vi.fn(), ...props } });
  await settle();

  const editable = container.querySelector<HTMLElement>("[contenteditable=true]");

  return (editable as unknown as { editor: Editor } | null)?.editor;
};

const insertTargetOf = (editor: Editor | undefined) =>
  getIntegrationInsertTarget(
    editor?.extensionManager.extensions.find(({ name }) => name === "SlashCommand")?.options
      .contexts ?? new Map(),
  );

const setup = async (phone: boolean) => {
  stubPhone(phone);
  const editor = await renderComposer();

  await fireEvent.click(screen.getByRole("button", { name: "Insert emoji" }));
  await settle();

  return { editor };
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test.each([true, false])(
  "keeps call drafts scrollable without bounce on phone=%s",
  async (phone) => {
    stubPhone(phone);
    const { container } = render(CallChatComposerHost, { props: { onSend: vi.fn() } });
    await settle();

    const editable = container.querySelector<HTMLElement>("[contenteditable=true]");
    const scroller = editable?.closest(".overflow-y-auto");

    expect(scroller).not.toBeNull();
    expect(scroller?.classList.contains("overscroll-none")).toBe(true);
  },
);

test("opens a guest's emoji picker in a drawer on a phone and inserts the pick", async () => {
  const { editor } = await setup(true);
  const picker = within(screen.getByRole("dialog")).getByTestId("plainEmojiPicker");

  expect(picker.closest("[data-vaul-drawer]")).not.toBeNull();

  await fireEvent.click(picker);
  await settle();

  expect(editor?.getText()).toContain("🎉");
});

test("opens a guest's emoji picker in a popover on a desktop", async () => {
  await setup(false);
  const picker = screen.getByTestId("plainEmojiPicker");

  expect(picker.closest("[data-vaul-drawer]")).toBeNull();
  expect(picker.closest("[data-popover-content]")).not.toBeNull();
});

test("keeps app blocks out of call chat and targets references at a member's circle", async () => {
  stubPhone(false);
  const editor = await renderComposer({ viewer: "member", conversation: CONVERSATION });

  expect(editor?.schema.nodes.integrationBlock).toBeUndefined();
  expect(editor?.schema.nodes.externalReference).toBeDefined();
  expect(insertTargetOf(editor)).toEqual({
    kind: "circle",
    circleId: "circle-1",
    conversationId: "post-1",
  });
});

test("gives a guest's call chat no app reference target", async () => {
  stubPhone(false);
  const editor = await renderComposer({ conversation: CONVERSATION });

  expect(insertTargetOf(editor)).toBeUndefined();
});
