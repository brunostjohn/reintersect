// @vitest-environment jsdom

import { describe, expect, it, vi } from "vitest";
import {
  renderStoryCaret,
  renderStorySelection,
  STORY_CARET_AVATAR_CLASS,
  STORY_CARET_LABEL_CLASS,
  STORY_CARET_MARK_CLASS,
  STORY_CARET_NAME_CLASS,
  storyCaretColor,
} from "./storyCaret";

vi.mock("@reintersect/ui", () => ({
  blobatarPalette: (id: string) => ({ head: id === "member-grace" ? "#10b981" : "#3b82f6" }),
  blobatarAvatarUri: (id: string) => `data:image/svg+xml,blobatar-${id}`,
}));

vi.mock("@reintersect/ui/blobatarPalette", () => ({
  blobatarPalette: (id: string) => ({ head: id === "member-grace" ? "#10b981" : "#3b82f6" }),
  blobatarAvatarUri: (id: string) => `data:image/svg+xml,blobatar-${id}`,
}));

const AGENT_LABEL = "Reintersect";

const GRACE_AVATAR = "https://images.example.com/grace.png";

const labelOf = (caret: HTMLElement) =>
  caret.querySelector<HTMLElement>(`.${STORY_CARET_NAME_CLASS}`)?.textContent ?? null;

const avatarOf = (caret: HTMLElement) =>
  caret.querySelector<HTMLImageElement>(`img.${STORY_CARET_AVATAR_CLASS}`);

const member = (avatarUrl?: unknown) => ({
  kind: "member",
  memberId: "member-grace",
  name: "Grace Hopper",
  ...(avatarUrl === undefined ? {} : { avatarUrl }),
});

describe("renderStoryCaret", () => {
  it("draws a member caret in their avatar colour with their face and name", () => {
    const caret = renderStoryCaret(member(GRACE_AVATAR));
    const avatar = avatarOf(caret);

    expect(caret.dataset.storyCaret).toBe("member");
    expect(caret.style.getPropertyValue("--story-caret-color")).toBe("#10b981");
    expect(labelOf(caret)).toBe("Grace Hopper");
    expect(caret.dataset.storyCaretWriting).toBeUndefined();
    expect(avatar?.getAttribute("src")).toBe(GRACE_AVATAR);
    expect(avatar?.getAttribute("alt")).toBe("");
    expect(avatar?.getAttribute("referrerpolicy")).toBe("no-referrer");
    expect(avatar?.nextElementSibling?.textContent).toBe("Grace Hopper");
  });

  it("keeps a root-relative avatar from the app's own origin", () => {
    expect(avatarOf(renderStoryCaret(member("/api/avatars/grace.png")))?.getAttribute("src")).toBe(
      "/api/avatars/grace.png",
    );
  });

  it.each([
    ["no avatar", undefined],
    ["a null avatar", null],
    ["an insecure avatar", "http://images.example.com/grace.png"],
    ["a script URL", "javascript:alert(1)"],
    ["a protocol-relative URL", "//tracker.example.com/pixel.png"],
    ["a data URL", "data:image/svg+xml,<svg></svg>"],
  ])("falls back to their blobatar for %s", (_label, avatarUrl) => {
    expect(avatarOf(renderStoryCaret(member(avatarUrl)))?.getAttribute("src")).toBe(
      "data:image/svg+xml,blobatar-member-grace",
    );
  });

  it("swaps a broken avatar for their blobatar", () => {
    const avatar = avatarOf(renderStoryCaret(member(GRACE_AVATAR)));

    avatar?.dispatchEvent(new Event("error"));

    expect(avatar?.getAttribute("src")).toBe("data:image/svg+xml,blobatar-member-grace");
  });

  it("ignores a colour the remote client claims", () => {
    const caret = renderStoryCaret({
      kind: "member",
      memberId: "member-ada",
      name: "Ada",
      color: "red; background: url(https://example.com)",
    });

    expect(caret.style.getPropertyValue("--story-caret-color")).toBe(storyCaretColor("member-ada"));
    expect(caret.getAttribute("style")).not.toContain("url(");
  });

  it("writes the name as text, never as markup", () => {
    const caret = renderStoryCaret({ kind: "member", memberId: "member-ada", name: "<img src=x>" });

    expect(caret.querySelectorAll("img")).toHaveLength(1);
    expect(labelOf(caret)).toBe("<img src=x>");
  });

  it("labels the agent caret Reintersect with the mark and marks it writing", () => {
    const caret = renderStoryCaret({ kind: "agent", writing: true, name: "Someone else" });
    const mark = caret.querySelector(`svg.${STORY_CARET_MARK_CLASS}`);

    expect(caret.dataset.storyCaret).toBe("agent");
    expect(labelOf(caret)).toBe(AGENT_LABEL);
    expect(mark?.getAttribute("aria-hidden")).toBe("true");
    expect(mark?.querySelectorAll("circle")).toHaveLength(10);
    expect(avatarOf(caret)).toBeNull();
    expect(caret.dataset.storyCaretWriting).toBe("");
    expect(caret.style.getPropertyValue("--story-caret-color")).toBe("");
    expect(caret.style.getPropertyValue("--story-caret-shimmer-delay")).toMatch(/ms$/u);
  });

  it("keeps an idle agent caret still", () => {
    const caret = renderStoryCaret({ kind: "agent" });

    expect(caret.dataset.storyCaretWriting).toBeUndefined();
    expect(labelOf(caret)).toBe(AGENT_LABEL);
  });

  it("draws an unlabelled caret for a user it can't read", () => {
    const caret = renderStoryCaret({ name: "User: 12", color: "#ffa500" });

    expect(caret.dataset.storyCaret).toBe("unknown");
    expect(caret.querySelector(`.${STORY_CARET_LABEL_CLASS}`)).toBeNull();
    expect(caret.style.getPropertyValue("--story-caret-color")).toBe("");
  });

  it("stays out of copies, anchors and the accessibility tree", () => {
    const caret = renderStoryCaret({ kind: "member", memberId: "member-ada", name: "Ada" });

    expect(caret.getAttribute("aria-hidden")).toBe("true");
    expect(caret.hasAttribute("data-rei-copy-ignore")).toBe(true);
    expect(caret.hasAttribute("data-anchor-skip")).toBe(true);
  });
});

describe("renderStorySelection", () => {
  it("tints a member selection with their colour", () => {
    expect(renderStorySelection(member(GRACE_AVATAR))).toEqual({
      class: "story-caret-selection",
      "data-story-caret": "member",
      style: "--story-caret-color: #10b981",
    });
  });

  it("leaves the agent selection to the muted tone", () => {
    expect(renderStorySelection({ kind: "agent", writing: true })).toEqual({
      class: "story-caret-selection",
      "data-story-caret": "agent",
    });
  });
});
