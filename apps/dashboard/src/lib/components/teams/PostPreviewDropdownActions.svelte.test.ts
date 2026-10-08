import type { CirclePost } from "./types";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
import PostPreviewDropdownActionsTest from "./PostPreviewDropdownActions.test.svelte";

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

const state = vi.hoisted(() => ({
  circleRole: undefined as string | undefined,
  connectionLoading: false,
  conversationActions: false,
  nativeShare: false,
  readOnlyCopy: false,
}));

const mocks = vi.hoisted(() => ({
  engage: vi.fn(),
  share: vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve()),
  writeText: vi.fn(() => Promise.resolve()),
}));

vi.mock("@reintersect/zero", () => ({ mutators: { appConversation: { engage: "engage" } } }));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: mocks.engage }),
  useZeroQuery: () => ({ current: [], complete: true, error: undefined }),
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

vi.mock("$app/navigation", () => ({ goto: vi.fn() }));

vi.mock("$app/paths", () => ({ resolve: (path: string) => path }));

vi.mock("$lib/hooks", () => ({
  useCirclePermissions: () => ({
    hasRole: (roles: readonly string[]) =>
      state.circleRole !== undefined && roles.includes(state.circleRole),
  }),
  useFeatureFlag: () => ({ flagValue: state.conversationActions }),
  useOrgPermissions: () => ({ hasRole: () => false }),
  usePostNotificationPreference: () => ({
    isReady: true,
    isPending: false,
    isReceivingNotifications: false,
    toggle: vi.fn(),
  }),
  usePostReadState: () => ({ canToggle: true, isUnread: false, toggle: vi.fn() }),
  useStartPostDecision: () => vi.fn(),
}));

vi.mock("$lib/components/teams/postView/executeIntent.svelte", () => ({
  useExecuteIntent: () => ({
    enabled: state.conversationActions,
    label: "Execute with Claude",
    pending: false,
    blockedReason: undefined,
  }),
}));

vi.mock("$lib/components/teams/postView/useDecisionState.svelte", () => ({
  useDecisionState: () => ({ decided: false, pending: false }),
}));

vi.mock("$lib/sharing", () => ({
  getConversationShareData: vi.fn(),
  sharePermalink: (data: ShareData, { onShared }: { onShared?: () => void }) => {
    void mocks.share(data).then(onShared);

    return true;
  },
  supportsNativeShare: () => state.nativeShare,
}));

const AUTH_CONTEXT = new Map([[AUTH_CTX_KEY, { memberId: VIEWER, orgId: "org-1", userId: "u-1" }]]);

const post = (authorId: string, overrides: Partial<CirclePost> = {}) =>
  ({
    content: { type: "doc", content: [] },
    id: "post-1",
    authorId,
    teamId: "team-1",
    title: { type: "doc", content: [] },
    subscribers: null,
    appStreamId: null,
    promotedAt: null,
    ...overrides,
  }) as unknown as CirclePost;

const renderMenu = (authorId: string, overrides: Partial<CirclePost> = {}) =>
  render(PostPreviewDropdownActionsTest, {
    props: { post: post(authorId, overrides) },
    context: AUTH_CONTEXT,
  });

const menuItem = (name: string) => screen.queryByRole("menuitem", { name });

beforeEach(() => {
  cleanup();
  clipboard.write.mockReset().mockResolvedValue(undefined);
  clipboard.capture.mockClear();
  clipboard.error.mockClear();
  mocks.engage.mockClear();
  mocks.writeText.mockClear();
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: mocks.writeText },
  });
  state.circleRole = undefined;
  state.connectionLoading = false;
  state.conversationActions = false;
  state.nativeShare = false;
  state.readOnlyCopy = false;
  mocks.share.mockClear();
});

describe("PostPreviewDropdownActions", () => {
  it("offers Edit and Delete to the author", async () => {
    state.circleRole = "member";

    renderMenu(VIEWER);

    expect(await screen.findByRole("menuitem", { name: "Delete conversation" })).toBeTruthy();
    expect(menuItem("Edit")).toBeTruthy();
  });

  it("withholds Edit and Delete from a circle member who did not start the conversation", async () => {
    state.circleRole = "member";

    renderMenu(OTHER);

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Delete conversation")).toBeNull();
    expect(menuItem("Edit")).toBeNull();
  });

  it.each(["owner", "admin"])(
    "offers Delete but not Edit to a circle %s who did not start the conversation",
    async (role) => {
      state.circleRole = role;

      renderMenu(OTHER);

      expect(await screen.findByRole("menuitem", { name: "Delete conversation" })).toBeTruthy();
      expect(menuItem("Edit")).toBeNull();
    },
  );

  it("withholds every write on a disconnected read-only copy of a connected circle", async () => {
    state.circleRole = "owner";
    state.conversationActions = true;
    state.readOnlyCopy = true;

    renderMenu(VIEWER);

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Delete conversation")).toBeNull();
    expect(menuItem("Edit")).toBeNull();
    expect(menuItem("Resolve conversation")).toBeNull();
    expect(menuItem("Execute with Claude")).toBeNull();
  });

  it("withholds every write while the circle's connection is still loading", async () => {
    state.circleRole = "owner";
    state.conversationActions = true;
    state.connectionLoading = true;

    renderMenu(VIEWER);

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Delete conversation")).toBeNull();
    expect(menuItem("Edit")).toBeNull();
    expect(menuItem("Resolve conversation")).toBeNull();
  });

  it("withholds Resolve and Execute from an app conversation that has not moved into the circle", async () => {
    state.conversationActions = true;

    renderMenu(OTHER, { appStreamId: "stream-1", promotedAt: null });

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Mark as unread")).toBeTruthy();
    expect(menuItem("Resolve conversation")).toBeNull();
    expect(menuItem("Execute with Claude")).toBeNull();
  });

  it.each([
    { label: "a promoted app conversation", overrides: { appStreamId: "stream-1", promotedAt: 1 } },
    { label: "a circle conversation", overrides: {} },
  ])("offers Resolve and Execute on $label", async ({ overrides }) => {
    state.conversationActions = true;

    renderMenu(OTHER, overrides);

    expect(await screen.findByRole("menuitem", { name: "Resolve conversation" })).toBeTruthy();
    expect(menuItem("Execute with Claude")).toBeTruthy();
  });

  it("engages an app conversation that has not moved into the circle when its link is copied", async () => {
    renderMenu(OTHER, { appStreamId: "stream-1", promotedAt: null });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Copy link" }));

    await waitFor(() =>
      expect(mocks.engage).toHaveBeenCalledExactlyOnceWith({
        postId: "post-1",
        signal: "copy_link",
      }),
    );
    expect(mocks.writeText).toHaveBeenCalledOnce();
  });

  it.each([
    { label: "a promoted app conversation", overrides: { appStreamId: "stream-1", promotedAt: 1 } },
    { label: "a circle conversation", overrides: {} },
  ])("copies the link without engaging $label", async ({ overrides }) => {
    renderMenu(OTHER, overrides);

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Copy link" }));

    await waitFor(() => expect(mocks.writeText).toHaveBeenCalledOnce());
    expect(mocks.engage).not.toHaveBeenCalled();
  });

  it("engages an app conversation that has not moved into the circle when it is shared", async () => {
    state.nativeShare = true;

    renderMenu(OTHER, { appStreamId: "stream-1", promotedAt: null });

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Share conversation" }));

    await waitFor(() =>
      expect(mocks.engage).toHaveBeenCalledExactlyOnceWith({
        postId: "post-1",
        signal: "copy_link",
      }),
    );
    expect(mocks.share).toHaveBeenCalledOnce();
  });
});

it("copies editable rich content without adding quote attributes", async () => {
  renderMenu(VIEWER, { content: COPY_CONTENT });
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Copy text" }));
  await waitFor(() => expect(clipboard.write).toHaveBeenCalledOnce());
  const [payload] = clipboard.write.mock.calls[0];
  expect(payload.html).toContain("<strong>Hello </strong>");
  expect(payload.html).toContain('data-id="member-ada"');
  expect(payload.html).toContain('data-mention-type="person"');
  expect(payload.html).not.toContain("data-quote-source");
  expect(payload.html).not.toContain("data-quote-anchor");
  expect(payload.text).toContain("Ada");
  expect(clipboard.capture).toHaveBeenCalledWith("conversation_text_copied", { source: "post" });
});

it("reports clipboard failure without recording success", async () => {
  const failure = new Error("Clipboard denied");
  clipboard.write.mockRejectedValue(failure);
  renderMenu(VIEWER, { content: COPY_CONTENT });
  await fireEvent.click(await screen.findByRole("menuitem", { name: "Copy text" }));
  await waitFor(() => expect(clipboard.error).toHaveBeenCalledWith(failure));
  expect(clipboard.capture).not.toHaveBeenCalled();
});
