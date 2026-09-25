import { cleanup, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import NotificationText from "$lib/components/notifications/NotificationText.svelte";
import NotificationTextHarness from "$lib/components/notifications/NotificationTextHarness.test.svelte";
import { makeStoryCustomEmojiAdapter } from "$lib/customEmoji/storyCustomEmoji";

const richDocument = (id: string, name: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Shipped " },
        { type: "customEmoji", attrs: { id, name } },
        { type: "text", text: " today" },
      ],
    },
  ],
});

const richDocumentWithMention = (id: string, name: string) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          type: "mention",
          attrs: { id: "member-ada", text: "Ada", itemType: "person" },
        },
        { type: "text", text: " reacted " },
        { type: "customEmoji", attrs: { id, name } },
      ],
    },
  ],
});

const EDITOR_VIEW_ROOT = ".ProseMirror[translate='no'], [contenteditable='true']";

const FOCUSABLE = "a[href], button, input, textarea, select, [tabindex], [contenteditable='true']";

afterEach(cleanup);

describe("NotificationText plain fallback", () => {
  it("renders a known shortcode as its custom emoji image", () => {
    const view = render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      plain: "Shipped :shipit: today",
      rich: null,
      type: "comments",
      memoKey: "notification-1:body:1",
    });

    expect(view.getByAltText(":shipit:")).not.toBeNull();
    expect(view.container.textContent).toBe("Shipped  today");
  });

  it("keeps an unknown shortcode as literal text", () => {
    const view = render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      plain: "Shipped :not-an-emoji: today",
      rich: null,
      type: "title",
      memoKey: "notification-1:subject:1",
    });

    expect(view.container.querySelector("img")).toBeNull();
    expect(view.getByText("Shipped :not-an-emoji: today")).not.toBeNull();
  });

  it("keeps every shortcode as text without a custom emoji adapter", () => {
    const view = render(NotificationText, {
      plain: "Shipped :shipit: today",
      rich: undefined,
      type: "comments",
      memoKey: "notification-1:body:1",
    });

    expect(view.container.querySelector("img")).toBeNull();
    expect(view.getByText("Shipped :shipit: today")).not.toBeNull();
  });

  it("falls back to the plain string when the rich value is not a document", () => {
    const view = render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      plain: "Plain subject",
      rich: "not a document",
      type: "title",
      memoKey: "notification-1:subject:1",
      class: "line-clamp-1",
    });

    const paragraph = view.getByText("Plain subject");

    expect(paragraph.tagName).toBe("P");
    expect(paragraph.className).toContain("line-clamp-1");
  });
});

describe("NotificationText rich document", () => {
  it("renders a custom emoji node statically with the typography classes", () => {
    const view = render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      plain: "Shipped :shipit: today",
      rich: richDocument("emoji-1", "shipit"),
      type: "comments",
      memoKey: "notification-1:body:1",
      class: "line-clamp-2 text-xs",
    });

    const wrapper = view.container.querySelector(".notification-rich-text");

    expect(view.getByAltText(":shipit:")).not.toBeNull();
    expect(wrapper?.className).toContain("line-clamp-2");
    expect(wrapper?.className).toContain("pointer-events-none");
    expect(view.container.querySelectorAll(FOCUSABLE)).toHaveLength(0);
  });

  it("mutes a removed custom emoji", () => {
    const view = render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      plain: "Shipped :old-logo: today",
      rich: richDocument("emoji-removed", "old-logo"),
      type: "title",
      memoKey: "notification-1:subject:1",
    });

    expect(view.container.querySelector(".custom-emoji-muted")).not.toBeNull();
  });

  it("renders mention and custom emoji nodes without mounting an editor", () => {
    const view = render(NotificationTextHarness, {
      adapter: makeStoryCustomEmojiAdapter(),
      plain: "@Ada reacted :shipit:",
      rich: richDocumentWithMention("emoji-1", "shipit"),
      type: "comments",
      memoKey: "notification-2:body:1",
    });

    const mention = view.container.querySelector("a.mention-chip[data-mention-id='member-ada']");

    expect(view.container.querySelectorAll(EDITOR_VIEW_ROOT)).toHaveLength(0);
    expect(view.getByAltText(":shipit:")).not.toBeNull();
    expect(mention?.textContent).toContain("Ada");
  });
});
