// @vitest-environment jsdom

import type { ZeroMutationFailure, ZeroMutationServerOutcome } from "@reintersect/zero-svelte";
import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import {
  documentNode,
  paragraphNode,
  reintersectMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { detectPlatform } from "@tanstack/svelte-hotkeys";
import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { flushSync } from "svelte";
import { afterEach, beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import CreateNewPostReply from "./CreateNewPostReply.svelte";

interface FakeDocument {
  readonly kind: "empty" | "draft" | "new" | "quote";
  readonly json: JSONContent;
  eq(other: FakeDocument): boolean;
  toJSON(): JSONContent;
}

interface MutationContext {
  document: FakeDocument;
  resolve: boolean;
}

interface MutationArgs {
  id: string;
  repliesToId?: string;
  internal?: boolean;
}

interface TargetReply {
  author: { kind?: "member" | "agent"; user: { firstName: string; name: string } };
  content?: JSONContent;
  internal?: boolean;
}

interface TargetRow {
  id: string;
  reply: TargetReply;
  replyId: string;
  sortPath: string;
}

interface TargetQueryState {
  complete: boolean;
  current: TargetRow | undefined;
  error: Error | undefined;
  stale: boolean;
}

interface ThreadReply {
  author: { kind: "member" | "agent" };
}

interface ThreadQueryState {
  complete: boolean;
  current: { id: string; replies: ThreadReply[] } | undefined;
  stale: boolean;
}

interface MutationOptions {
  settlement?: "authoritative" | "optimistic";
  onMutate?: () => MutationContext;
  onServerFailure?: (
    failure: ZeroMutationFailure,
    args: MutationArgs,
    context: MutationContext | undefined,
  ) => void;
  onServerSettled?: (
    outcome: ZeroMutationServerOutcome,
    args: MutationArgs,
    context: MutationContext | undefined,
  ) => Promise<void> | void;
  onSuccess?: (args: MutationArgs, context: MutationContext | undefined) => void;
}

const mocks = vi.hoisted(() => ({
  rosterTeamId: undefined as (() => string | null | undefined) | undefined,
  analytics: { capture: vi.fn() },
  editLastReply: vi.fn(() => true),
  connection: {
    identity: undefined as
      | { live: boolean; counterpart: { displayName: string } | undefined }
      | undefined,
    complete: true,
  },
  mobile: {
    isPhone: false,
    keyboardInset: 0,
  },
  composer: undefined as
    | {
        clearFloatingTarget: ReturnType<typeof vi.fn>;
        open: Mock<(id: string) => void>;
        replyToPost: Mock<() => void>;
        restoreTarget: ReturnType<typeof vi.fn>;
        floatingTargetId: string | null;
      }
    | undefined,
  decisions: undefined as
    | {
        decided: boolean;
        enabled: boolean;
        loading: boolean;
        pending: boolean;
        resolve: ReturnType<typeof vi.fn>;
      }
    | undefined,
  mutationOptions: undefined as (() => MutationOptions) | undefined,
  mutate: vi.fn(),
  placeholder: undefined as string | (() => string) | undefined,
  reintersect: { enabled: false, modelReady: false },
  mentioned: { current: false } as { current: boolean },
  shareGate: { guard: vi.fn<(content: JSONContent, send: () => void) => void>() },
  restoredTargetId: undefined as string | null | undefined,
  restoredInternal: undefined as boolean | undefined,
  draftInternal: undefined as (() => boolean | undefined) | undefined,
  targetQuery: undefined as TargetQueryState | undefined,
  threadChatQuery: { query: "threadChat" },
  threadQuery: undefined as ThreadQueryState | undefined,
  threadQueryToken: { query: "replyById" },
  replyById: vi.fn(),
  tiptap: undefined as ReturnType<typeof createFakeTiptap> | undefined,
  toast: {
    dismiss: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
  typing: {
    activeTypers: [] as string[],
    startTyping: vi.fn(),
    stopTyping: vi.fn(),
  },
}));

const makeDocument = (kind: FakeDocument["kind"], text: string): FakeDocument => {
  const json = text
    ? { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] }
    : { type: "doc", content: [] };
  const document: FakeDocument = {
    kind,
    json,
    eq: (other) => other === document,
    toJSON: () => json,
  };
  return document;
};

const createFakeTiptap = (initiallyFocused = true) => {
  const state = {
    document: makeDocument("draft", "captured reply"),
    attached: true,
    focused: initiallyFocused,
    onContentChangeSync: () => {},
  };
  const blur = vi.fn(() => (state.focused = false));
  const editorDom = document.createElement("div");
  const controller = {
    clear: vi.fn(() => {
      state.document = makeDocument("empty", "");
      state.onContentChangeSync();
    }),
    derived: vi.fn(() => ({ current: true })),
    focus: vi.fn(() => {
      state.focused = true;
    }),
    get isFocused() {
      return state.focused;
    },
    get isBlank() {
      return state.document.kind === "empty" || state.document.kind === "quote";
    },
    get editor() {
      return {
        commands: { blur },
        isEmpty: state.document.kind === "empty",
        state: { doc: state.document },
        view: { dom: editorDom },
      };
    },
    get isAttached() {
      return state.attached;
    },
    getJSON: vi.fn(() => state.document.json),
    refreshDecorations: vi.fn(),
    scrollTarget: (element: HTMLElement) => {
      element.append(editorDom);
      return () => editorDom.remove();
    },
    setContent: vi.fn((content: JSONContent) => {
      state.document = makeDocument("draft", content.content?.[0]?.content?.[0]?.text ?? "");
    }),
    setCurrentDocument: (document: FakeDocument) => {
      state.document = document;
    },
    setAttached: (value: boolean) => {
      state.attached = value;
    },
    setOnContentChangeSync: (callback: (() => void) | undefined) => {
      state.onContentChangeSync = callback ?? (() => {});
    },
  };
  return { controller, editorDom, getCurrentDocument: () => state.document };
};

vi.mock("@reintersect/tiptap-svelte", () => ({
  Tiptap: () => undefined,
  createTiptap: (config: {
    onContentChangeSync?: () => void;
    placeholder?: string | (() => string);
  }) => {
    mocks.placeholder = config.placeholder;
    mocks.tiptap?.controller.setOnContentChangeSync(config.onContentChangeSync);
    return mocks.tiptap?.controller;
  },
  getDocStatus: (document: FakeDocument) => ({
    hasPlaceholder: false,
    isEmpty: document.kind === "empty",
    ready: document.kind !== "empty",
  }),
  setIntegrationInsertTarget: () => undefined,
  trimJsonContent: (content: JSONContent) => content,
}));
vi.mock("@reintersect/ui", () => ({
  IsPhone: class MockIsPhone {
    get current() {
      return mocks.mobile.isPhone;
    }
  },
  ViewportFrame: class MockViewportFrame {
    get keyboardOpen() {
      return mocks.mobile.keyboardInset > 0;
    }
  },
}));
vi.mock("@reintersect/zero", () => ({
  mutators: { comment: { create: vi.fn() } },
  queries: {
    ai: { threadChat: () => mocks.threadChatQuery },
    events: { conversationEventByRowKey: vi.fn() },
    posts: { thisPost: vi.fn() },
    replies: { replyById: mocks.replyById },
  },
}));
vi.mock("$lib/analytics", () => ({ analytics: mocks.analytics }));
vi.mock("$lib/components/connect/circleConnection.svelte", () => ({
  useCircleConnection: () => mocks.connection,
}));
vi.mock("$lib/components/mentionShareGate", () => ({
  MentionShareGate: () => undefined,
  useMentionShareGate: () => mocks.shareGate,
}));
vi.mock(
  "$lib/components/teams/postView/FloatingReplyComposer.svelte",
  () => import("./FloatingReplyComposerTestStub.svelte"),
);
vi.mock(
  "$lib/components/teams/postView/CreateNewPostReplyActions.svelte",
  () => import("./CreateNewPostReplyActionsTestStub.svelte"),
);
vi.mock("$lib/components/teams/postView/threadComposerState.svelte", () => ({
  useThreadComposerState: () => mocks.composer,
}));
vi.mock("$lib/components/teams/UpdateDecisionDialog.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/TypersWrapper.svelte", () => ({ default: () => undefined }));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (options: () => MutationOptions) => {
    mocks.mutationOptions = options;
    return { isPending: false, mutate: mocks.mutate };
  },
  useZeroQuery: (query: () => unknown) =>
    new Proxy(
      {},
      {
        get: (_query, key) => {
          const active = query();
          if (active === mocks.threadChatQuery) return undefined;
          if (active === mocks.threadQueryToken) return Reflect.get(mocks.threadQuery ?? {}, key);

          return Reflect.get(mocks.targetQuery ?? {}, key);
        },
      },
    ),
}));
vi.mock("$lib/hooks", () => ({
  useLocalEditorDraft: (options: {
    onRestoreTarget?: (targetId: string | null) => void;
    internal?: () => boolean | undefined;
    onRestoreInternal?: (internal: boolean | undefined) => void;
  }) => {
    if (mocks.restoredTargetId !== undefined) options.onRestoreTarget?.(mocks.restoredTargetId);
    options.onRestoreInternal?.(mocks.restoredInternal);
    mocks.draftInternal = options.internal;
  },
  useTyping: () => mocks.typing,
}));
vi.mock("$lib/mentions/reintersectMention.svelte", () => ({
  provideReintersectMention: () => mocks.reintersect,
  sealMentionPinnedItems: () => undefined,
  useReintersectMentioned: () => mocks.mentioned,
}));
vi.mock("$lib/preferences", () => ({
  useAgentNoun: () => ({ lower: "agent" }),
  useSendKeyPreferences: () => ({ repliesSendOnEnter: false }),
}));
vi.mock("$lib/components/teams/postView/postDecisionState.svelte", () => ({
  usePostDecisionState: () => mocks.decisions,
}));
vi.mock("svelte-sonner", () => ({ toast: mocks.toast }));
vi.mock("$lib/mentions/rosterMentionScope.svelte", () => ({
  provideRosterMentions: (teamId: () => string | null | undefined) => {
    mocks.rosterTeamId = teamId;
  },
}));

const SHARED_POST = {
  id: "post-1",
  teamId: "team-1",
  author: { kind: "member" },
  connectReplica: { state: "live" },
};
const BOUNDS = { left: 0, top: 0, bottom: 640, width: 720 };
const PANE = { bounds: BOUNDS, viewportInsets: { top: 0, bottom: 0 } };

const mutationOptions = () => {
  if (mocks.mutationOptions === undefined) throw new Error("Mutation options were not captured");
  return mocks.mutationOptions();
};

interface RenderComposerOptions {
  initiallyFocused?: boolean;
  targetId?: string | null;
  decisionsEnabled?: boolean;
  decisionPending?: boolean;
  decisionLoading?: boolean;
  restoredTargetId?: string | null;
  targetQuery?: Partial<TargetQueryState>;
  loadedTarget?: TargetRow;
  post?: Record<string, unknown>;
}

const MAYA = { firstName: "Maya", name: "Maya Example" };

const threadRow = (
  replyId: string,
  reply: TargetReply = { author: { user: MAYA } },
): TargetRow => ({
  id: "event-1",
  reply,
  replyId,
  sortPath: "sort-1",
});

const renderComposer = ({
  initiallyFocused = true,
  targetId = null,
  decisionsEnabled = false,
  decisionPending = false,
  decisionLoading = false,
  restoredTargetId,
  targetQuery,
  loadedTarget,
  post = SHARED_POST,
}: RenderComposerOptions = {}) => {
  const composerState = $state({ targetId });
  mocks.composer = {
    clearFloatingTarget: vi.fn(() => (composerState.targetId = null)),
    get floatingTargetId() {
      return composerState.targetId;
    },
    open: vi.fn((id: string) => {
      composerState.targetId = id;
    }),
    replyToPost: vi.fn(() => {
      composerState.targetId = null;
    }),
    restoreTarget: vi.fn((id: string | null) => (composerState.targetId = id)),
  };
  const activeTargetId = restoredTargetId === undefined ? targetId : restoredTargetId;
  mocks.restoredTargetId = restoredTargetId;
  const queryState = $state({
    complete: true,
    current: activeTargetId ? threadRow(activeTargetId) : undefined,
    error: undefined,
    stale: false,
    ...targetQuery,
  });
  mocks.targetQuery = queryState;
  const decisionState = $state({
    decided: false,
    enabled: decisionsEnabled,
    pending: decisionPending,
    loading: decisionLoading,
    resolve: vi.fn(() => Promise.resolve(true)),
  });
  mocks.decisions = decisionState;
  const mentionState = $state({ current: false });
  mocks.mentioned = mentionState;
  mocks.tiptap = createFakeTiptap(initiallyFocused);

  return render(CreateNewPostReply, {
    props: {
      onCreated: vi.fn(),
      onNavigateTarget: vi.fn(),
      onEditLastReply: mocks.editLastReply,
      pane: PANE,
      post: post as never,
      loadedTarget: loadedTarget as never,
    },
  });
};

beforeEach(() => {
  mocks.analytics.capture.mockClear();
  mocks.editLastReply.mockReset().mockReturnValue(true);
  mocks.mobile.isPhone = false;
  mocks.mobile.keyboardInset = 0;
  mocks.toast.dismiss.mockClear();
  mocks.toast.error.mockClear();
  mocks.toast.info.mockClear();
  mocks.typing.activeTypers = [];
  mocks.typing.startTyping.mockClear();
  mocks.typing.stopTyping.mockClear();
  mocks.mutationOptions = undefined;
  mocks.mutate.mockClear();
  mocks.shareGate.guard.mockReset().mockImplementation((_content, send) => send());
  mocks.restoredTargetId = undefined;
  mocks.restoredInternal = undefined;
  mocks.draftInternal = undefined;
  mocks.targetQuery = undefined;
  mocks.threadQuery = undefined;
  mocks.replyById.mockReset().mockReturnValue(mocks.threadQueryToken);
  mocks.placeholder = undefined;
  mocks.reintersect = { enabled: false, modelReady: false };
  mocks.connection.identity = undefined;
  mocks.connection.complete = true;
});

afterEach(() => cleanup());

const connect = () => {
  mocks.connection.identity = { live: true, counterpart: { displayName: "Rocicorp" } };
};

const editorDom = () => {
  if (!mocks.tiptap) throw new Error("The editor was not created");
  return mocks.tiptap.editorDom;
};

const pressInternalShortcut = () =>
  fireEvent.keyDown(editorDom(), {
    key: "L",
    code: "KeyL",
    shiftKey: true,
    ...(detectPlatform() === "mac" ? { metaKey: true } : { ctrlKey: true }),
  });

const audienceDescription = () => {
  const id = editorDom().getAttribute("aria-describedby");
  return id === null ? null : document.getElementById(id)?.textContent;
};

const mentionReintersect = (mentioned: boolean) =>
  flushSync(() => {
    mocks.mentioned.current = mentioned;
  });

describe("CreateNewPostReply roster mentions", () => {
  it("offers the roster of the circle the reply goes to", () => {
    renderComposer({ post: { ...SHARED_POST, teamId: "team-connected" } });

    expect(mocks.rosterTeamId?.()).toBe("team-connected");
  });
});

describe("CreateNewPostReply edit shortcut", () => {
  it("opens the latest reply only when the floating draft is blank", () => {
    renderComposer();
    const editor = screen.getByTestId("post-reply-editor-hotkeys");

    const draftUp = new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(draftUp);
    expect(mocks.editLastReply).not.toHaveBeenCalled();
    expect(draftUp.defaultPrevented).toBe(false);

    mocks.tiptap?.controller.setCurrentDocument(makeDocument("empty", ""));
    const emptyUp = new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(emptyUp);
    expect(mocks.editLastReply).toHaveBeenCalledOnce();
    expect(emptyUp.defaultPrevented).toBe(true);

    mocks.tiptap?.controller.setCurrentDocument(makeDocument("quote", ""));
    const quoteUp = new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(quoteUp);
    expect(mocks.editLastReply).toHaveBeenCalledOnce();
    expect(quoteUp.defaultPrevented).toBe(false);

    mocks.tiptap?.controller.setCurrentDocument(makeDocument("empty", ""));
    mocks.editLastReply.mockReturnValue(false);
    const noReplyUp = new KeyboardEvent("keydown", {
      key: "ArrowUp",
      bubbles: true,
      cancelable: true,
    });
    editor.dispatchEvent(noReplyUp);
    expect(noReplyUp.defaultPrevented).toBe(false);
  });
});

describe("CreateNewPostReply restored destination", () => {
  it("restores the thread destination without focusing and sends to that thread", async () => {
    renderComposer({ initiallyFocused: false, restoredTargetId: "restored-thread" });

    expect(mocks.composer?.restoreTarget).toHaveBeenCalledWith("restored-thread");
    expect(mocks.tiptap?.controller.focus).not.toHaveBeenCalled();
    expect(screen.queryByTestId("test-clear-target")).not.toBeNull();
    expect(screen.getByTestId("test-send")).toHaveProperty("disabled", false);

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ repliesToId: "restored-thread" }),
    );
  });

  it.each(["unknown", "error"])(
    "keeps the restored destination and draft while a target query is %s",
    async (queryState) => {
      renderComposer({
        restoredTargetId: "restored-thread",
        targetQuery: {
          complete: false,
          current: undefined,
          error: queryState === "error" ? new Error("Target query failed") : undefined,
        },
      });

      expect(screen.queryByTestId("test-clear-target")).not.toBeNull();
      expect(screen.getByTestId("test-send")).toHaveProperty("disabled", true);
      expect(mocks.composer?.floatingTargetId).toBe("restored-thread");
      expect(mocks.composer?.clearFloatingTarget).not.toHaveBeenCalled();
      expect(mocks.tiptap?.getCurrentDocument().json).toEqual(
        makeDocument("draft", "captured reply").json,
      );
      expect(mocks.toast.info).not.toHaveBeenCalled();

      await fireEvent.click(screen.getByTestId("test-send"));

      expect(mocks.mutate).not.toHaveBeenCalled();
    },
  );

  it("allows a restored cached thread before query completeness", async () => {
    renderComposer({
      restoredTargetId: "restored-thread",
      targetQuery: { complete: false },
    });

    expect(screen.getByTestId("test-send")).toHaveProperty("disabled", false);
    expect(mocks.composer?.clearFloatingTarget).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ repliesToId: "restored-thread" }),
    );
  });

  it("waits for current complete absence before clearing a deleted restored target", async () => {
    renderComposer({
      restoredTargetId: "deleted-thread",
      targetQuery: { complete: false, current: undefined },
      loadedTarget: threadRow("deleted-thread"),
    });
    expect(screen.queryByTestId("test-clear-target")).not.toBeNull();
    expect(mocks.composer?.clearFloatingTarget).not.toHaveBeenCalled();

    flushSync(() => {
      if (mocks.targetQuery) mocks.targetQuery.complete = true;
    });

    expect(screen.queryByTestId("test-clear-target")).toBeNull();
    expect(mocks.composer?.floatingTargetId).toBeNull();
    expect(mocks.toast.info).toHaveBeenCalledWith(
      "This thread is no longer available. Your draft is now replying to the post.",
    );
    expect(mocks.tiptap?.controller.clear).not.toHaveBeenCalled();
    expect(mocks.tiptap?.controller.setContent).not.toHaveBeenCalled();
    expect(mocks.tiptap?.getCurrentDocument().json).toEqual(
      makeDocument("draft", "captured reply").json,
    );
    expect(mocks.mutate).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ repliesToId: undefined }));
  });

  it("does not clear a restored target from an old query's complete absence", () => {
    renderComposer({
      restoredTargetId: "restored-thread",
      targetQuery: { current: undefined, stale: true },
    });

    expect(screen.queryByTestId("test-clear-target")).not.toBeNull();
    expect(screen.getByTestId("test-send")).toHaveProperty("disabled", true);
    expect(mocks.composer?.clearFloatingTarget).not.toHaveBeenCalled();

    flushSync(() => {
      if (!mocks.targetQuery) return;

      mocks.targetQuery.current = threadRow("restored-thread");
      mocks.targetQuery.stale = false;
    });

    expect(screen.queryByTestId("test-clear-target")).not.toBeNull();
    expect(screen.getByTestId("test-send")).toHaveProperty("disabled", false);
    expect(mocks.toast.info).not.toHaveBeenCalled();
  });
});

describe("CreateNewPostReply optimistic send", () => {
  it("waits for mention sharing approval before sending", async () => {
    mocks.shareGate.guard.mockImplementation(() => {});
    renderComposer({ targetId: "thread-1" });

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.shareGate.guard).toHaveBeenCalledWith(
      mocks.tiptap?.getCurrentDocument().json,
      expect.any(Function),
    );
    expect(mocks.mutate).not.toHaveBeenCalled();

    mocks.shareGate.guard.mock.calls[0]?.[1]();

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ repliesToId: "thread-1" }));
  });

  it("allows reply-and-resolve while another decision is pending", async () => {
    renderComposer({ decisionsEnabled: true, decisionPending: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));
    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mutationOptions().onMutate?.().resolve).toBe(true);
  });

  it("allows ordinary replies while decision relations are loading", async () => {
    renderComposer({ decisionsEnabled: true, decisionLoading: true });

    expect(screen.getByTestId("test-toggle-resolve")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("test-send")).toHaveProperty("disabled", false);

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mutationOptions().onMutate?.().resolve).toBe(false);
  });

  it("preserves a selected resolve action until decision relations arrive", async () => {
    renderComposer({ decisionsEnabled: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));

    flushSync(() => {
      if (mocks.decisions) mocks.decisions.loading = true;
    });

    expect(screen.getByTestId("test-toggle-resolve").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("test-toggle-resolve")).toHaveProperty("disabled", true);
    expect(screen.getByTestId("test-send")).toHaveProperty("disabled", true);

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).not.toHaveBeenCalled();

    flushSync(() => {
      if (mocks.decisions) mocks.decisions.loading = false;
    });

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mutationOptions().onMutate?.().resolve).toBe(true);
  });

  it("waits if decision hydration begins while mention approval is open", async () => {
    mocks.shareGate.guard.mockImplementation(() => {});
    renderComposer({ decisionsEnabled: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));
    await fireEvent.click(screen.getByTestId("test-send"));

    flushSync(() => {
      if (mocks.decisions) mocks.decisions.loading = true;
    });
    mocks.shareGate.guard.mock.calls[0]?.[1]();

    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(mocks.decisions?.resolve).not.toHaveBeenCalled();
  });

  it("allows deselecting resolve and sending an ordinary reply during a pending decision", async () => {
    renderComposer({ decisionsEnabled: true, decisionPending: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));
    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledOnce();
    expect(mutationOptions().onMutate?.().resolve).toBe(false);
  });

  it("does not start typing from the optimistic clear update", () => {
    renderComposer();
    const options = mutationOptions();
    const context = options.onMutate?.();

    options.onSuccess?.({ id: "reply-1" }, context);

    expect(mocks.typing.startTyping).not.toHaveBeenCalled();
    expect(mocks.typing.stopTyping).toHaveBeenCalled();
  });

  it("clears the captured document on local success before server settlement", () => {
    renderComposer();
    const options = mutationOptions();
    const context = options.onMutate?.();

    expect(options.settlement).not.toBe("authoritative");
    options.onSuccess?.({ id: "reply-1" }, context);

    expect(mocks.tiptap?.controller.clear).toHaveBeenCalledOnce();
    expect(mocks.tiptap?.getCurrentDocument().kind).toBe("empty");
  });

  it("keeps desktop focus after send", async () => {
    renderComposer();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.tiptap?.controller.focus).toHaveBeenCalledWith(undefined, {
      scrollIntoView: false,
    });
    expect(mocks.tiptap?.controller.editor.commands.blur).not.toHaveBeenCalled();
  });

  it("dismisses the mobile keyboard after send", async () => {
    mocks.mobile.isPhone = true;
    mocks.mobile.keyboardInset = 240;
    renderComposer();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.tiptap?.controller.editor.commands.blur).toHaveBeenCalledOnce();
    expect(mocks.tiptap?.controller.focus).not.toHaveBeenCalled();
  });

  it("does not open the keyboard when clearing a target from an unfocused composer", async () => {
    mocks.mobile.isPhone = true;
    renderComposer({ initiallyFocused: false, targetId: "thread-1" });

    await fireEvent.click(screen.getByTestId("test-clear-target"));

    expect(mocks.composer?.replyToPost).toHaveBeenCalledWith({ focus: false });
    expect(mocks.tiptap?.controller.focus).not.toHaveBeenCalled();
  });

  it("restores desktop editor focus when clearing an unfocused target", async () => {
    renderComposer({ initiallyFocused: false, targetId: "thread-1" });

    await fireEvent.click(screen.getByTestId("test-clear-target"));

    expect(mocks.composer?.replyToPost).toHaveBeenCalledWith({ focus: true });
  });

  it("preserves focus when clearing a target from the active mobile keyboard", async () => {
    mocks.mobile.isPhone = true;
    mocks.mobile.keyboardInset = 240;
    renderComposer({ initiallyFocused: false, targetId: "thread-1" });

    await fireEvent.click(screen.getByTestId("test-clear-target"));

    expect(mocks.composer?.replyToPost).toHaveBeenCalledWith({ focus: true });
  });

  it("does not command an unattached editor from a late callback", () => {
    renderComposer();
    const options = mutationOptions();
    const context = options.onMutate?.();
    mocks.tiptap?.controller.setAttached(false);

    options.onSuccess?.({ id: "reply-1" }, context);
    options.onServerFailure?.(
      { error: new Error("server rejected reply"), phase: "server" },
      { id: "reply-1" },
      context,
    );

    expect(mocks.tiptap?.controller.clear).not.toHaveBeenCalled();
    expect(mocks.tiptap?.controller.setContent).not.toHaveBeenCalled();
  });

  it("restores the captured document and thread target after server failure", () => {
    renderComposer({ targetId: "thread-1" });
    const options = mutationOptions();
    const context = options.onMutate?.();

    options.onSuccess?.({ id: "reply-1" }, context);
    options.onServerFailure?.(
      { error: new Error("server rejected reply"), phase: "server" },
      { id: "reply-1", repliesToId: "thread-1" },
      context,
    );

    expect(mocks.composer?.open).toHaveBeenCalledWith("thread-1");
    expect(mocks.tiptap?.controller.setContent).toHaveBeenCalledWith(
      expect.objectContaining({ content: expect.any(Array), type: "doc" }),
    );
  });

  it("keeps a new draft safe and offers a persistent restore toast", () => {
    renderComposer();
    const options = mutationOptions();
    const context = options.onMutate?.();

    options.onSuccess?.({ id: "reply-1" }, context);
    mocks.tiptap?.controller.setCurrentDocument(makeDocument("new", "new draft"));
    options.onServerFailure?.(
      { error: new Error("server rejected reply"), phase: "server" },
      { id: "reply-1" },
      context,
    );

    expect(mocks.tiptap?.controller.setContent).not.toHaveBeenCalled();
    expect(mocks.toast.error).toHaveBeenCalledWith(
      "Your reply wasn’t sent. Your new draft is safe.",
      expect.objectContaining({ duration: Number.POSITIVE_INFINITY }),
    );

    const toastOptions = mocks.toast.error.mock.calls[0]?.[1] as {
      action?: { onClick: (event: Event) => void };
    };
    toastOptions.action?.onClick(new Event("click", { cancelable: true }));
    expect(mocks.toast.info).toHaveBeenCalledWith(
      "Send or clear your current draft before restoring the unsent reply.",
    );

    mocks.tiptap?.controller.setCurrentDocument(makeDocument("empty", ""));
    toastOptions.action?.onClick(new Event("click", { cancelable: true }));
    expect(mocks.tiptap?.controller.setContent).toHaveBeenCalledOnce();
    expect(mocks.composer?.replyToPost).toHaveBeenCalledOnce();
    expect(mocks.toast.dismiss).toHaveBeenCalledOnce();
  });

  it("starts reply resolution only after server success", async () => {
    renderComposer({ decisionsEnabled: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));

    const options = mutationOptions();
    const context = options.onMutate?.();
    const args = { id: "reply-1" };

    options.onSuccess?.(args, context);
    const failure = { error: new Error("server rejected reply"), phase: "server" as const };
    await options.onServerSettled?.({ type: "failure", failure }, args, context);
    expect(mocks.decisions?.resolve).not.toHaveBeenCalled();

    await options.onServerSettled?.({ type: "success" }, args, context);
    expect(mocks.decisions?.resolve).toHaveBeenCalledWith(
      { mode: "reply_and_resolve", replyId: "reply-1" },
      "reply_and_resolve",
    );
  });
});

describe("CreateNewPostReply agent thread hint", () => {
  const AGENT_HINT = m.circles_reply_placeholder_agent_thread();
  const NO_MODEL_HINT = m.circles_reply_placeholder_agent_thread_no_model();
  const ORDINARY = m.circles_reply_placeholder();

  const agentRoot: TargetReply = {
    author: { kind: "agent", user: { firstName: "", name: "Reintersect" } },
    content: documentNode([paragraphNode([textNode("Here is the plan.")])]),
  };
  const mentionRoot: TargetReply = {
    author: { kind: "member", user: MAYA },
    content: documentNode([paragraphNode([reintersectMentionNode(), textNode(" draft it")])]),
  };
  const plainRoot: TargetReply = {
    author: { kind: "member", user: MAYA },
    content: documentNode([paragraphNode([textNode("Looks good to me")])]),
  };

  const placeholderText = () =>
    typeof mocks.placeholder === "function" ? mocks.placeholder() : mocks.placeholder;
  const statusText = () => screen.getByTestId("test-status").textContent;
  const elementOutline = (container: HTMLElement) =>
    Array.from(container.querySelectorAll("*"), (element) => element.tagName).join(",");

  const renderThread = (reply: TargetReply) =>
    renderComposer({
      targetId: "thread-1",
      targetQuery: { current: threadRow("thread-1", reply) },
    });

  const enableAgent = (modelReady = true) => {
    mocks.reintersect = { enabled: true, modelReady };
  };

  it("shows the agent hint in a thread the agent wrote", () => {
    enableAgent();
    renderThread(agentRoot);

    expect(placeholderText()).toBe(AGENT_HINT);
    expect(statusText()).toBe(AGENT_HINT);
  });

  it("shows the agent hint in a thread whose root reply mentions the agent", () => {
    enableAgent();
    renderThread(mentionRoot);

    expect(placeholderText()).toBe(AGENT_HINT);
  });

  it("shows the no-model hint when the member's model is not ready", () => {
    enableAgent(false);
    renderThread(agentRoot);

    expect(placeholderText()).toBe(NO_MODEL_HINT);
    expect(statusText()).toBe(NO_MODEL_HINT);
  });

  it("keeps the ordinary placeholder in a normal thread", () => {
    enableAgent();
    renderThread(plainRoot);

    expect(placeholderText()).toBe(ORDINARY);
    expect(statusText()).toBe("");
  });

  it("keeps the ordinary placeholder at the top level of the conversation", () => {
    enableAgent();
    renderComposer({ targetId: null });

    expect(placeholderText()).toBe(ORDINARY);
    expect(statusText()).toBe("");
  });

  it("keeps the ordinary placeholder with the feature switched off", () => {
    renderThread(agentRoot);

    expect(placeholderText()).toBe(ORDINARY);
    expect(statusText()).toBe("");
  });

  it("shows the ordinary placeholder while the target loads, then the hint", () => {
    enableAgent();
    renderComposer({
      targetId: "thread-1",
      targetQuery: { complete: false, current: undefined },
    });

    expect(placeholderText()).toBe(ORDINARY);
    const refreshes = mocks.tiptap?.controller.refreshDecorations.mock.calls.length ?? 0;

    flushSync(() => {
      if (mocks.targetQuery) mocks.targetQuery.current = threadRow("thread-1", agentRoot);
    });

    expect(placeholderText()).toBe(AGENT_HINT);
    expect(mocks.tiptap?.controller.refreshDecorations.mock.calls.length).toBe(refreshes + 1);
  });

  it("follows the target from an agent thread to a normal thread", () => {
    enableAgent();
    renderThread(agentRoot);
    expect(placeholderText()).toBe(AGENT_HINT);
    const refreshes = mocks.tiptap?.controller.refreshDecorations.mock.calls.length ?? 0;

    flushSync(() => {
      mocks.composer?.open("thread-2");
      if (mocks.targetQuery) mocks.targetQuery.current = threadRow("thread-2", plainRoot);
    });

    expect(placeholderText()).toBe(ORDINARY);
    expect(statusText()).toBe("");
    expect(mocks.tiptap?.controller.refreshDecorations.mock.calls.length).toBe(refreshes + 1);
  });

  it("adds no element and leaves the draft untouched when the hint appears", () => {
    enableAgent();
    const { container } = renderComposer({
      targetId: "thread-1",
      targetQuery: { complete: false, current: undefined },
    });
    const outlineBefore = elementOutline(container);
    const draftBefore = mocks.tiptap?.getCurrentDocument();

    flushSync(() => {
      if (mocks.targetQuery) mocks.targetQuery.current = threadRow("thread-1", agentRoot);
    });

    expect(placeholderText()).toBe(AGENT_HINT);
    expect(elementOutline(container)).toBe(outlineBefore);
    expect(mocks.tiptap?.getCurrentDocument()).toBe(draftBefore);
    expect(mocks.tiptap?.controller.setContent).not.toHaveBeenCalled();
    expect(mocks.tiptap?.controller.clear).not.toHaveBeenCalled();
  });
});

describe("CreateNewPostReply internal replies", () => {
  it("hides the Internal toggle and sends a shared reply on an unconnected circle", async () => {
    renderComposer();

    expect(screen.queryByTestId("test-toggle-internal")).toBeNull();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: false }));
  });

  it("sends an internal reply on a connected circle and resets the toggle after send", async () => {
    connect();
    renderComposer();
    await fireEvent.click(screen.getByTestId("test-toggle-internal"));

    const options = mutationOptions();
    const context = options.onMutate?.();
    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: true }));

    flushSync(() => options.onSuccess?.({ id: "reply-1", internal: true }, context));

    expect(screen.getByTestId("test-toggle-internal").getAttribute("aria-pressed")).toBe("false");
  });

  it("restores the Internal toggle with an unsent internal reply", () => {
    connect();
    renderComposer();
    const options = mutationOptions();
    const context = options.onMutate?.();

    flushSync(() => {
      options.onSuccess?.({ id: "reply-1", internal: true }, context);
      options.onServerFailure?.(
        { error: new Error("server rejected reply"), phase: "server" },
        { id: "reply-1", internal: true },
        context,
      );
    });

    expect(screen.getByTestId("test-toggle-internal").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps a reply under an internal note internal without touching the toggle", async () => {
    connect();
    const target = threadRow("reply-9");
    renderComposer({
      targetId: "reply-9",
      targetQuery: { current: { ...target, reply: { ...target.reply, internal: true } } },
    });

    expect(screen.getByTestId("test-toggle-internal").getAttribute("aria-pressed")).toBe("false");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: true, repliesToId: "reply-9" }),
    );
    expect(screen.getByTestId("test-toggle-internal").dataset.lock).toBe("internal");
  });

  it("fails closed in an external circle while its connection is still loading", async () => {
    mocks.connection.complete = false;
    renderComposer({ post: { ...SHARED_POST, team: { id: "team-1", external: true } } });

    expect(screen.getByTestId("test-toggle-internal")).toBeTruthy();

    mentionReintersect(true);

    expect(screen.getByTestId("test-toggle-internal").dataset.lock).toBe("mention");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: true }));
  });

  it("keeps a circle that is not external local while its connection loads", () => {
    mocks.connection.complete = false;
    renderComposer({ post: { ...SHARED_POST, team: { id: "team-1", external: false } } });

    expect(screen.queryByTestId("test-toggle-internal")).toBeNull();
  });

  it("offers the Internal toggle in a conversation that has not crossed yet", async () => {
    connect();
    renderComposer({ post: { ...SHARED_POST, connectReplica: undefined } });

    expect(screen.getByTestId("test-toggle-internal").dataset.counterpart).toBe("Rocicorp");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: false }));
  });

  it.each(["agent", "app", "imported"])(
    "hides the Internal toggle in a conversation a %s author started",
    (kind) => {
      connect();
      renderComposer({ post: { ...SHARED_POST, author: { kind } } });

      expect(screen.queryByTestId("test-toggle-internal")).toBeNull();
    },
  );

  it("locks the composer under an agent reply and sends an ordinary reply", async () => {
    connect();
    const target = threadRow("reply-7", {
      author: { kind: "agent", user: { firstName: "", name: "Reintersect" } },
    });
    renderComposer({ targetId: "reply-7", targetQuery: { current: target } });

    expect(screen.getByTestId("test-toggle-internal").dataset.lock).toBe("agent");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: false, repliesToId: "reply-7" }),
    );
  });

  it("leaves the toggle unlocked in a shared thread", () => {
    connect();
    renderComposer({
      targetId: "reply-5",
      targetQuery: {
        current: threadRow("reply-5", { author: { kind: "member", user: MAYA } }),
      },
    });

    expect(screen.getByTestId("test-toggle-internal").dataset.lock).toBeUndefined();
  });
});

describe("CreateNewPostReply Internal and reply-and-resolve", () => {
  const internalNote = () => {
    const target = threadRow("reply-9");
    return { ...target, reply: { ...target.reply, internal: true } };
  };
  const agentReply = () =>
    threadRow("reply-7", {
      author: { kind: "agent", user: { firstName: "", name: "Reintersect" } },
    });

  const pressed = (testId: string) => screen.getByTestId(testId).getAttribute("aria-pressed");

  it("turns reply-and-resolve off when Internal turns on, and Internal off when resolve turns on", async () => {
    connect();
    renderComposer({ decisionsEnabled: true });

    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));
    await fireEvent.click(screen.getByTestId("test-toggle-internal"));

    expect(pressed("test-toggle-internal")).toBe("true");
    expect(pressed("test-toggle-resolve")).toBe("false");

    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));

    expect(pressed("test-toggle-resolve")).toBe("true");
    expect(pressed("test-toggle-internal")).toBe("false");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: false }));
    expect(mutationOptions().onMutate?.().resolve).toBe(true);
  });

  it("toggles Internal with the keyboard shortcut from the editor and turns resolve off", async () => {
    connect();
    renderComposer({ decisionsEnabled: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));

    await pressInternalShortcut();

    expect(pressed("test-toggle-internal")).toBe("true");
    expect(pressed("test-toggle-resolve")).toBe("false");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: true }));
    expect(mutationOptions().onMutate?.().resolve).toBe(false);

    await pressInternalShortcut();

    expect(pressed("test-toggle-internal")).toBe("false");
  });

  it("ignores the Internal shortcut on a circle that is not connected", async () => {
    renderComposer();

    await pressInternalShortcut();
    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: false }));
  });

  it.each([
    ["an internal note", "internal", internalNote, true],
    ["an agent reply", "agent", agentReply, false],
  ] as const)(
    "suspends reply-and-resolve and the shortcut under %s",
    async (_label, lock, makeTarget, sentInternal) => {
      connect();
      renderComposer({ decisionsEnabled: true });
      await fireEvent.click(screen.getByTestId("test-toggle-resolve"));

      const row = makeTarget();
      flushSync(() => {
        mocks.composer?.open(row.replyId);
        if (mocks.targetQuery) mocks.targetQuery.current = row;
      });

      expect(screen.getByTestId("test-toggle-internal").dataset.lock).toBe(lock);
      expect(screen.getByTestId("test-toggle-resolve").dataset.locked).toBe("true");
      expect(pressed("test-toggle-resolve")).toBe("false");

      await pressInternalShortcut();

      expect(pressed("test-toggle-internal")).toBe("false");

      await fireEvent.click(screen.getByTestId("test-send"));

      expect(mocks.mutate).toHaveBeenCalledWith(
        expect.objectContaining({ internal: sentInternal, repliesToId: row.replyId }),
      );
      expect(mutationOptions().onMutate?.().resolve).toBe(false);

      flushSync(() => mocks.composer?.replyToPost());

      expect(screen.getByTestId("test-toggle-resolve").dataset.locked).toBe("false");
      expect(pressed("test-toggle-resolve")).toBe("true");
    },
  );

  it("describes the editor with who sees the reply", async () => {
    connect();
    renderComposer();

    expect(audienceDescription()).toBe(m.connect_composer_notice({ workspace: "Rocicorp" }));

    await fireEvent.click(screen.getByTestId("test-toggle-internal"));

    expect(audienceDescription()).toBe(m.connect_composer_internal_description());
  });

  it("describes a reply under an agent reply as not shared", () => {
    connect();
    renderComposer({ targetId: "reply-7", targetQuery: { current: agentReply() } });

    expect(audienceDescription()).toBe(m.connect_composer_agent_description());
  });

  it("leaves the editor without an audience description on a circle that is not connected", () => {
    renderComposer();

    expect(audienceDescription()).toBeNull();
  });
});

describe("CreateNewPostReply @Reintersect mention in a connected circle", () => {
  const toggle = () => screen.getByTestId("test-toggle-internal");
  const agentReply = () =>
    threadRow("reply-7", {
      author: { kind: "agent", user: { firstName: "", name: "Reintersect" } },
    });

  it("locks a reply that mentions Reintersect internal and sends it internal", async () => {
    connect();
    renderComposer();

    expect(toggle().dataset.lock).toBeUndefined();

    mentionReintersect(true);

    expect(toggle().dataset.lock).toBe("mention");
    expect(audienceDescription()).toBe(m.connect_composer_mention_description());

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: true, internalDefault: false }),
    );
  });

  it.each([
    ["shared", false],
    ["internal", true],
  ] as const)(
    "gives the person back their %s choice once the mention is removed",
    async (_label, chosen) => {
      connect();
      renderComposer();
      if (chosen) await fireEvent.click(toggle());

      mentionReintersect(true);
      mentionReintersect(false);

      expect(toggle().dataset.lock).toBeUndefined();
      expect(toggle().getAttribute("aria-pressed")).toBe(String(chosen));

      await fireEvent.click(screen.getByTestId("test-send"));

      expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: chosen }));
    },
  );

  it("ignores the Internal shortcut while the mention holds the reply", async () => {
    connect();
    renderComposer();
    mentionReintersect(true);

    await pressInternalShortcut();
    mentionReintersect(false);

    expect(toggle().getAttribute("aria-pressed")).toBe("false");
  });

  it("suspends reply-and-resolve while the mention holds the reply, and restores it after", async () => {
    connect();
    renderComposer({ decisionsEnabled: true });
    await fireEvent.click(screen.getByTestId("test-toggle-resolve"));

    mentionReintersect(true);

    expect(screen.getByTestId("test-toggle-resolve").dataset.locked).toBe("true");
    expect(screen.getByTestId("test-toggle-resolve").getAttribute("aria-pressed")).toBe("false");

    mentionReintersect(false);

    expect(screen.getByTestId("test-toggle-resolve").dataset.locked).toBe("false");
    expect(screen.getByTestId("test-toggle-resolve").getAttribute("aria-pressed")).toBe("true");
  });

  it("keeps the agent lock for a mention under an agent reply", async () => {
    connect();
    renderComposer({ targetId: "reply-7", targetQuery: { current: agentReply() } });
    mentionReintersect(true);

    expect(toggle().dataset.lock).toBe("agent");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: false, repliesToId: "reply-7" }),
    );
  });

  it("changes nothing for a mention on a circle that is not connected", async () => {
    renderComposer();
    mentionReintersect(true);

    expect(screen.queryByTestId("test-toggle-internal")).toBeNull();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: false }));
  });

  it.each([false, true])(
    "gives back the person's own choice (internal: %s) when a reply the mention held fails",
    async (chosen) => {
      connect();
      renderComposer();
      if (chosen) await fireEvent.click(toggle());
      mentionReintersect(true);

      const options = mutationOptions();
      const context = options.onMutate?.();

      flushSync(() => {
        options.onSuccess?.({ id: "reply-1", internal: true }, context);
        options.onServerFailure?.(
          { error: new Error("server rejected reply"), phase: "server" },
          { id: "reply-1", internal: true },
          context,
        );
      });
      mentionReintersect(false);

      expect(mocks.tiptap?.controller.setContent).toHaveBeenCalled();
      expect(toggle().getAttribute("aria-pressed")).toBe(String(chosen));
    },
  );

  it("never saves the mention's lock into the local draft as the person's choice", () => {
    connect();
    renderComposer();
    mentionReintersect(true);

    expect(mocks.draftInternal?.()).toBeUndefined();
  });
});

describe("CreateNewPostReply internal default in a thread the agent answered", () => {
  const AGENT: ThreadReply = { author: { kind: "agent" } };
  const PERSON: ThreadReply = { author: { kind: "member" } };
  const MEMBER_ROOT: TargetReply = { author: { kind: "member", user: MAYA } };

  const toggle = () => screen.getByTestId("test-toggle-internal");
  const pressed = () => toggle().getAttribute("aria-pressed");
  const renderThread = (replies: ThreadReply[], query: Partial<ThreadQueryState> = {}) => {
    const thread = $state<ThreadQueryState>({
      complete: true,
      current: { id: "reply-5", replies },
      stale: false,
      ...query,
    });
    mocks.threadQuery = thread;
    renderComposer({
      targetId: "reply-5",
      targetQuery: { current: threadRow("reply-5", MEMBER_ROOT) },
    });
    return thread;
  };

  beforeEach(connect);

  it("starts the reply internal and sends it internal", async () => {
    renderThread([PERSON, AGENT]);

    expect(pressed()).toBe("true");
    expect(toggle().dataset.agentAnswered).toBe("true");
    expect(mocks.replyById).toHaveBeenCalledWith({ id: "reply-5" });

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: true, internalDefault: true, repliesToId: "reply-5" }),
    );
  });

  it("leaves a thread only people answered shared", async () => {
    renderThread([PERSON]);

    expect(pressed()).toBe("false");
    expect(toggle().dataset.agentAnswered).toBe("false");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: false, internalDefault: false }),
    );
  });

  it("keeps the person's switch-off for the draft as the thread grows", async () => {
    const thread = renderThread([AGENT]);

    await fireEvent.click(toggle());
    flushSync(() => {
      thread.current = { id: "reply-5", replies: [AGENT, PERSON, AGENT] };
    });

    expect(pressed()).toBe("false");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: false, internalDefault: true }),
    );
  });

  it("keeps the toggle steady when the agent answers while someone is composing", () => {
    const thread = renderThread([PERSON]);

    flushSync(() => {
      thread.current = { id: "reply-5", replies: [PERSON, AGENT] };
    });

    expect(pressed()).toBe("false");
  });

  it("waits for the thread before deciding", () => {
    const thread = renderThread([], { complete: false, current: undefined });

    expect(pressed()).toBe("false");

    flushSync(() => {
      thread.current = { id: "reply-5", replies: [AGENT] };
    });

    expect(pressed()).toBe("true");
  });

  it("starts the next draft internal again after a send", async () => {
    renderThread([AGENT]);
    await fireEvent.click(toggle());

    const options = mutationOptions();
    const context = options.onMutate?.();
    flushSync(() =>
      options.onSuccess?.({ id: "reply-1", repliesToId: "reply-5", internal: false }, context),
    );

    expect(pressed()).toBe("true");
  });

  it("decides again when the composer moves to another thread", async () => {
    const thread = renderThread([AGENT]);
    await fireEvent.click(toggle());

    flushSync(() => {
      mocks.composer?.open("reply-6");
      if (mocks.targetQuery) mocks.targetQuery.current = threadRow("reply-6", MEMBER_ROOT);
      thread.current = { id: "reply-6", replies: [AGENT] };
    });

    expect(pressed()).toBe("true");
  });

  it("tells the editor why the reply starts internal, and what stays out when shared", async () => {
    renderThread([AGENT]);

    expect(audienceDescription()).toBe(m.connect_composer_agent_thread_internal({ noun: "agent" }));

    await fireEvent.click(toggle());

    expect(audienceDescription()).toBe(
      m.connect_composer_agent_thread_shared({ workspace: "Rocicorp", noun: "agent" }),
    );
  });

  it("leaves a reply directly under an agent reply locked and unasked", () => {
    mocks.threadQuery = { complete: true, current: { id: "reply-7", replies: [] }, stale: false };
    renderComposer({
      targetId: "reply-7",
      targetQuery: {
        current: threadRow("reply-7", {
          author: { kind: "agent", user: { firstName: "", name: "Reintersect" } },
        }),
      },
    });

    expect(toggle().dataset.lock).toBe("agent");
    expect(toggle().dataset.agentAnswered).toBe("false");
    expect(mocks.replyById).not.toHaveBeenCalled();
  });

  it("changes nothing on a circle that is not connected", async () => {
    mocks.connection.identity = undefined;
    renderThread([AGENT]);

    expect(screen.queryByTestId("test-toggle-internal")).toBeNull();
    expect(mocks.replyById).not.toHaveBeenCalled();

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(expect.objectContaining({ internal: false }));
  });

  it.each([
    [false, "false"],
    [true, "true"],
    [undefined, "true"],
  ] as const)(
    "restores a local draft's Internal choice (%s) in a thread the agent answered",
    (restored, expected) => {
      mocks.restoredInternal = restored;
      mocks.threadQuery = {
        complete: true,
        current: { id: "reply-5", replies: [AGENT] },
        stale: false,
      };
      renderComposer({
        restoredTargetId: "reply-5",
        targetQuery: { current: threadRow("reply-5", MEMBER_ROOT) },
      });

      expect(pressed()).toBe(expected);
    },
  );

  it("sends a reply the mention holds internal without claiming the default", async () => {
    renderThread([AGENT]);
    await fireEvent.click(toggle());

    mentionReintersect(true);

    expect(toggle().dataset.lock).toBe("mention");

    await fireEvent.click(screen.getByTestId("test-send"));

    expect(mocks.mutate).toHaveBeenCalledWith(
      expect.objectContaining({ internal: true, internalDefault: false, repliesToId: "reply-5" }),
    );
  });

  it("hands the local draft the person's choice and nothing for the default", async () => {
    renderThread([AGENT]);

    expect(mocks.draftInternal?.()).toBeUndefined();

    await fireEvent.click(toggle());

    expect(mocks.draftInternal?.()).toBe(false);
  });
});
