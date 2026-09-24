import type { ConversationEventReply } from "./types";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import ReplyDropdownContentsTest from "./ReplyDropdownContents.test.svelte";

const VIEWER_USER = "user-me";
const OTHER_USER = "user-someone-else";

vi.mock("$lib/components/teams/postView/postDecisionState.svelte", () => ({
  usePostDecisionState: () => ({
    enabled: false,
    decided: false,
    pending: false,
    resolve: vi.fn(),
  }),
}));

vi.mock("$lib/components/teams/postView/postExecuteState.svelte", () => ({
  usePostExecuteState: () => ({ postId: "post-1", teamId: "team-1", open: vi.fn() }),
}));

vi.mock("$lib/components/teams/postView/executeIntent.svelte", () => ({
  useExecuteIntent: () => ({ enabled: false }),
}));

vi.mock("$lib/hooks", () => ({
  useThreadNotificationMute: () => ({
    isReady: true,
    isPending: false,
    isMuted: false,
    toggle: vi.fn(),
  }),
}));

vi.mock("$lib/sharing", () => ({
  getReplyShareData: () => ({}),
  sharePermalink: vi.fn(),
  supportsNativeShare: () => false,
}));

const AUTH_CONTEXT = new Map([
  [AUTH_CTX_KEY, { memberId: "member-me", orgId: "org-1", userId: VIEWER_USER }],
]);

const onEdit = vi.fn();
const onReplySelect = vi.fn();

const reply = (authorUserId: string, repliesToId: string | null) =>
  ({
    id: "reply-1",
    postId: "post-1",
    repliesToId,
    author: { user: { id: authorUserId } },
  }) as unknown as ConversationEventReply;

interface MenuOptions {
  menu?: "dropdown" | "contextMenu";
  authorUserId?: string;
  isSubReply?: boolean;
  withComposer?: boolean;
}

const renderMenu = ({
  menu = "dropdown",
  authorUserId = VIEWER_USER,
  isSubReply = false,
  withComposer = true,
}: MenuOptions = {}) =>
  render(ReplyDropdownContentsTest, {
    props: {
      menu,
      isSubReply,
      onEdit,
      onReplySelect: withComposer ? onReplySelect : undefined,
      reply: reply(authorUserId, isSubReply ? "reply-root" : null),
    },
    context: AUTH_CONTEXT,
  });

const menuItem = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("ReplyDropdownContents", () => {
  it("offers the author Edit reply in the dropdown and keeps Reply for the right click", async () => {
    renderMenu();

    expect(await screen.findByRole("menuitem", { name: "Edit reply" })).toBeTruthy();
    expect(menuItem("Reply")).toBeNull();
  });

  it("starts an edit from the dropdown", async () => {
    renderMenu();

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Edit reply" }));

    expect(onEdit).toHaveBeenCalledOnce();
  });

  it("opens the composer from the context menu", async () => {
    renderMenu({ menu: "contextMenu" });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Reply" }));

    expect(onReplySelect).toHaveBeenCalledOnce();
  });

  it("withholds Edit reply from somebody who did not write the reply", async () => {
    renderMenu({ authorUserId: OTHER_USER, menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Reply" })).toBeTruthy();
    expect(menuItem("Edit reply")).toBeNull();
  });

  it("names the thread when the context menu belongs to a subreply", async () => {
    renderMenu({ isSubReply: true, menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Reply to this thread" })).toBeTruthy();
    expect(menuItem("Reply")).toBeNull();
  });

  it("withholds Reply where no composer is available", async () => {
    renderMenu({ menu: "contextMenu", withComposer: false });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Reply")).toBeNull();
  });

  it("adds Reply to the context menu and leaves its other entries alone", async () => {
    renderMenu({ menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Edit reply")).toBeTruthy();
    expect(menuItem("Delete reply")).toBeTruthy();
    expect(menuItem("Reply")).toBeTruthy();
  });
});
