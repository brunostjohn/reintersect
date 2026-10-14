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
  publicLinksFlag: true,
  publicLinksEnabled: true,
  externalCircle: false,
  connectedCircle: false,
  followsHost: false,
}));

const mocks = vi.hoisted(() => ({
  engage: vi.fn(),
  share: vi.fn<(data: ShareData) => Promise<void>>(() => Promise.resolve()),
  sharePublicly: vi.fn(),
  writeText: vi.fn(() => Promise.resolve()),
}));

vi.mock("@reintersect/zero", () => ({
  queries: new Proxy(
    {},
    {
      get: (_target, area) =>
        new Proxy({}, { get: (_area, name) => () => `${String(area)}.${String(name)}` }),
    },
  ),
  mutators: {
    appConversation: { engage: "engage" },
    publicLinks: { create: "create", rotate: "rotate", stop: "stop" },
  },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroMutation: () => ({ mutate: mocks.engage }),
  useZeroQuery: (query: () => unknown) => ({
    get current() {
      const name = query();

      if (name === "orgs.current") return { publicLinksEnabled: state.publicLinksEnabled };
      if (name === "circles.byId") return { external: state.externalCircle };
      if (name === "publicLinks.forSource") return undefined;

      return [];
    },
    complete: true,
    error: undefined,
  }),
}));

vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: () => ({
    complete: true,
    get identity() {
      return state.connectedCircle ? { id: "peer-1" } : undefined;
    },
    get readOnly() {
      return state.readOnlyCopy;
    },
    get writable() {
      return !(state.connectionLoading || state.readOnlyCopy);
    },
    get followsHost() {
      return state.followsHost;
    },
  }),
}));

vi.mock("$lib/components/publicLinks/usePublicLinksFlag.svelte", () => ({
  usePublicLinksFlag: () => ({
    flagResolved: true,
    get flagValue() {
      return state.publicLinksFlag;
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

const renderShareable = (overrides: Partial<CirclePost> = {}) =>
  render(PostPreviewDropdownActionsTest, {
    props: { post: post(OTHER, overrides), onSharePublicly: mocks.sharePublicly },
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
  state.publicLinksFlag = true;
  state.publicLinksEnabled = true;
  state.externalCircle = false;
  state.connectedCircle = false;
  state.followsHost = false;
  mocks.share.mockClear();
  mocks.sharePublicly.mockClear();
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

  it("leaves Delete to the host for a conversation that crossed into a guest circle", async () => {
    state.circleRole = "owner";
    state.followsHost = true;

    renderMenu(VIEWER, { connectReplica: { state: "live" } } as Partial<CirclePost>);

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Delete conversation")).toBeNull();
  });

  it("offers Delete in a guest circle for a conversation that never crossed", async () => {
    state.circleRole = "owner";
    state.followsHost = true;

    renderMenu(VIEWER);

    expect(await screen.findByRole("menuitem", { name: "Delete conversation" })).toBeTruthy();
  });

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

  it("offers Share publicly in a shareable circle and opens the dialog through the handler", async () => {
    renderShareable();

    await fireEvent.click(await screen.findByRole("menuitem", { name: "Share publicly" }));

    await waitFor(() => expect(mocks.sharePublicly).toHaveBeenCalledOnce());
  });

  it.each([
    {
      label: "the public links flag is off",
      setup: () => {
        state.publicLinksFlag = false;
      },
    },
    {
      label: "the workspace turned public links off",
      setup: () => {
        state.publicLinksEnabled = false;
      },
    },
    {
      label: "the circle is external",
      setup: () => {
        state.externalCircle = true;
      },
    },
    {
      label: "the circle is connected to another workspace",
      setup: () => {
        state.connectedCircle = true;
      },
    },
  ])("withholds Share publicly when $label", async ({ setup }) => {
    setup();

    renderShareable();

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Share publicly")).toBeNull();
  });

  it.each([
    { label: "an app conversation", overrides: { appStreamId: "stream-1", promotedAt: null } },
    { label: "a promoted app conversation", overrides: { appStreamId: "stream-1", promotedAt: 1 } },
    { label: "a conversation an app started", overrides: { author: { kind: "app" } } },
    { label: "a conversation an agent started", overrides: { author: { kind: "agent" } } },
  ])("withholds Share publicly from $label", async ({ overrides }) => {
    renderShareable(overrides as Partial<CirclePost>);

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Share publicly")).toBeNull();
  });

  it("withholds Share publicly when the surface has no public link dialog", async () => {
    renderMenu(OTHER);

    expect(await screen.findByRole("menuitem", { name: "Copy link" })).toBeTruthy();
    expect(menuItem("Share publicly")).toBeNull();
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
