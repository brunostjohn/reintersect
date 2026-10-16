import type { FiledReply } from "./types";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
import ReplyDropdownContentsTest from "./ReplyDropdownContents.test.svelte";

const clipboard = vi.hoisted(() => ({ write: vi.fn(), capture: vi.fn(), error: vi.fn() }));

vi.mock("@reintersect/tiptap-svelte", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/tiptap-svelte")>()),
  writeClipboardPayload: clipboard.write,
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: clipboard.capture } }));
vi.mock("$lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$lib/utils")>()),
  standardErrorHandlerFactory: () => clipboard.error,
}));

const COPY_CONTENT = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Hello ", marks: [{ type: "bold" }] },
        { type: "mention", attrs: { id: "member-ada", text: "Ada", itemType: "person" } },
      ],
    },
  ],
};

const VIEWER = "member-me";
const OTHER = "member-other";
const AGENT = "reintersect";

const state = vi.hoisted(() => ({
  circleRole: undefined as string | undefined,
  connectionLoading: false,
  readOnlyCopy: false,
}));

vi.mock("$lib/hooks", () => ({
  useCirclePermissions: () => ({
    hasRole: (roles: readonly string[]) =>
      state.circleRole !== undefined && roles.includes(state.circleRole),
  }),
  useThreadNotificationMute: () => ({
    isReady: true,
    isMuted: false,
    isPending: false,
    toggle: vi.fn(),
  }),
}));

vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: () => ({
    get readOnly() {
      return state.readOnlyCopy;
    },
    get writable() {
      return !(state.connectionLoading || state.readOnlyCopy);
    },
  }),
}));

vi.mock("$lib/components/teams/postView/executeIntent.svelte", () => ({
  useExecuteIntent: () => ({ enabled: false, pending: false, blockedReason: undefined }),
}));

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

vi.mock("$lib/sharing", () => ({
  getReplyShareData: () => ({}),
  sharePermalink: vi.fn(),
  supportsNativeShare: () => false,
}));

const SESSION = { memberId: VIEWER, orgId: "org-1", userId: "user-me" };

const CONTEXT = new Map<unknown, unknown>([
  [AUTH_CTX_KEY, SESSION],
  [
    ZERO_CONTEXT_KEY,
    {
      clientID: "test",
      context: SESSION,
      current: {},
      destroyView: vi.fn(),
      materialize: () => ({
        current: undefined,
        details: { type: "complete" },
        destroy: vi.fn(),
        updateTTL: vi.fn(),
      }),
    },
  ],
]);

const onEdit = vi.fn();
const onReplySelect = vi.fn();

interface ReplyOptions {
  authorId: string;
  repliesToId: string | null;
  triggeredByMemberId: string | null;
}

const reply = ({ authorId, repliesToId, triggeredByMemberId }: ReplyOptions) =>
  ({
    content: COPY_CONTENT,
    id: "reply-1",
    authorId,
    author: { id: authorId, kind: authorId === AGENT ? "agent" : "member" },
    triggeredByMemberId,
    postId: "post-1",
    repliesToId,
  }) as unknown as FiledReply;

interface MenuOptions {
  menu?: "dropdown" | "contextMenu";
  authorId?: string;
  triggeredByMemberId?: string | null;
  isSubReply?: boolean;
  withComposer?: boolean;
}

const renderMenu = ({
  menu = "dropdown",
  authorId = VIEWER,
  triggeredByMemberId = null,
  isSubReply = false,
  withComposer = true,
}: MenuOptions = {}) =>
  render(ReplyDropdownContentsTest, {
    props: {
      menu,
      isSubReply,
      onEdit,
      onReplySelect: withComposer ? onReplySelect : undefined,
      reply: reply({
        authorId,
        repliesToId: isSubReply ? "reply-root" : null,
        triggeredByMemberId,
      }),
    },
    context: CONTEXT,
  });

const menuItem = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => {
  cleanup();
  clipboard.write.mockReset().mockResolvedValue(undefined);
  clipboard.capture.mockClear();
  clipboard.error.mockClear();
  vi.clearAllMocks();
  state.circleRole = "member";
  state.connectionLoading = false;
  state.readOnlyCopy = false;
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
    renderMenu({ authorId: OTHER, menu: "contextMenu" });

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

  it("offers Edit and Delete to the author", async () => {
    renderMenu();

    expect(await screen.findByRole("menuitem", { name: "Delete reply" })).toBeTruthy();
    expect(menuItem("Edit reply")).toBeTruthy();
  });

  it("withholds Edit and Delete from a circle member who did not write the reply", async () => {
    renderMenu({ authorId: OTHER, menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Delete reply")).toBeNull();
    expect(menuItem("Edit reply")).toBeNull();
  });

  it("withholds Edit, Delete and Reply on a disconnected read-only copy", async () => {
    state.circleRole = "owner";
    state.readOnlyCopy = true;

    renderMenu({ menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Edit reply")).toBeNull();
    expect(menuItem("Delete reply")).toBeNull();
    expect(menuItem("Reply")).toBeNull();
  });

  it("withholds Edit, Delete and Reply while the circle's connection is still loading", async () => {
    state.circleRole = "owner";
    state.connectionLoading = true;

    renderMenu({ menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Edit reply")).toBeNull();
    expect(menuItem("Delete reply")).toBeNull();
    expect(menuItem("Reply")).toBeNull();
  });

  it.each(["owner", "admin"])(
    "offers Delete but not Edit to a circle %s who did not write the reply",
    async (role) => {
      state.circleRole = role;

      renderMenu({ authorId: OTHER, menu: "contextMenu" });

      expect(await screen.findByRole("menuitem", { name: "Delete reply" })).toBeTruthy();
      expect(menuItem("Edit reply")).toBeNull();
    },
  );

  it("offers Delete but not Edit to the member who triggered an agent reply", async () => {
    renderMenu({ authorId: AGENT, triggeredByMemberId: VIEWER, menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Delete reply" })).toBeTruthy();
    expect(menuItem("Edit reply")).toBeNull();
  });

  it.each(["owner", "admin"])(
    "offers Delete but not Edit to a circle %s on an agent reply",
    async (role) => {
      state.circleRole = role;

      renderMenu({ authorId: AGENT, triggeredByMemberId: OTHER, menu: "contextMenu" });

      expect(await screen.findByRole("menuitem", { name: "Delete reply" })).toBeTruthy();
      expect(menuItem("Edit reply")).toBeNull();
    },
  );

  it("withholds Edit and Delete on an agent reply somebody else triggered", async () => {
    renderMenu({ authorId: AGENT, triggeredByMemberId: OTHER, menu: "contextMenu" });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Delete reply")).toBeNull();
    expect(menuItem("Edit reply")).toBeNull();
  });
});

it("copies editable rich content without adding quote attributes", async () => {
  renderMenu();
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Copy text" }));
  await waitFor(() => expect(clipboard.write).toHaveBeenCalledOnce());
  const [payload] = clipboard.write.mock.calls[0];
  expect(payload.html).toContain("<strong>Hello </strong>");
  expect(payload.html).toContain('data-id="member-ada"');
  expect(payload.html).toContain('data-mention-type="person"');
  expect(payload.html).not.toContain("data-quote-source");
  expect(payload.html).not.toContain("data-quote-anchor");
  expect(payload.text).toContain("Ada");
  expect(clipboard.capture).toHaveBeenCalledWith("conversation_text_copied", { source: "reply" });
});

it("reports clipboard failure without recording success", async () => {
  const failure = new Error("Clipboard denied");
  clipboard.write.mockRejectedValue(failure);
  renderMenu();
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Copy text" }));
  await waitFor(() => expect(clipboard.error).toHaveBeenCalledWith(failure));
  expect(clipboard.capture).not.toHaveBeenCalled();
});
