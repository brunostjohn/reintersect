/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { JSONContent } from "@tiptap/core";
import type { PersistedEditorDraft } from "./localDraftStore";
import { act, renderHook } from "@testing-library/react-native";
import { textDoc } from "./draftTestContent";
import { useSyncedDraft } from "./useSyncedDraft";

type DraftListener = (row: unknown, resultType: "unknown" | "complete") => void;

const mockSetValue = jest.fn();
const mockClear = jest.fn();
const mockListeners: Array<DraftListener> = [];
const mockLocal: { draft: PersistedEditorDraft | null } = { draft: null };

const mockZero = {
  materialize: () => ({
    addListener: (listener: DraftListener) => {
      mockListeners.push(listener);
      listener(undefined, "unknown");
      return () => undefined;
    },
    destroy: () => undefined,
  }),
  mutate: (request: unknown) => request,
};

const mockComposer = {
  ref: { current: { setValue: mockSetValue } },
  clear: mockClear,
  inputProps: {},
};

const mockTextOf = (content: JSONContent) => content.content?.[0]?.content?.[0]?.text ?? "";

jest.mock("@reintersect/database/zero/react", () => ({ useZero: () => mockZero }));
jest.mock("@reintersect/zero", () => ({
  queries: { drafts: { editor: (args: unknown) => args } },
  mutators: { editorDraft: { save: (args: unknown) => args, clear: (args: unknown) => args } },
}));
jest.mock("@reintersect/zero/helpers", () => ({
  EDITOR_DRAFT_TTL: jest.requireActual<typeof import("effect")>("effect").Duration.weeks(2),
  fitsEditorDraftLimit: () => true,
}));
jest.mock("@reintersect/tiptap/isomorphic", () => ({
  isEmptyContent: jest.requireActual("./draftTestContent").isEmptyContentMock,
}));
jest.mock("@reintersect/tiptap/isomorphic/validators", () => ({
  JsonContentSchema: jest.requireActual<typeof import("effect")>("effect").Schema.Unknown,
}));
jest.mock("@reintersect/tiptap/enriched", () => {
  const { Either } = jest.requireActual<typeof import("effect")>("effect");
  const { textDoc: doc } = jest.requireActual("./draftTestContent");
  return {
    contentToEnrichedHtml: (content: JSONContent) => Either.right(mockTextOf(content)),
    enrichedHtmlToContent: (html: string) => Either.right(doc(html.replace(/<\/?html>/g, ""))),
  };
});
jest.mock("@/hooks/editor/useEnrichedComposer", () => ({
  useEnrichedComposer: () => mockComposer,
}));
jest.mock("@/lib/member", () => ({
  useActiveMemberIds: () => ({ orgId: "org-1", memberId: "member-1" }),
}));
jest.mock("@/lib/optimisticMutation", () => ({
  observeMutation: () => ({ confirmed: Promise.resolve(true) }),
}));
jest.mock("./localDraftStore", () => ({
  localDraftKey: () => "drafts::test",
  readLocalDraft: () => mockLocal.draft,
  writeLocalDraft: jest.fn(),
}));
jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));

const remoteRow = (text: string, targetReplyId: string | null, updatedAt: number) => ({
  targetId: "team-1",
  content: textDoc(text),
  targetReplyId,
  internal: null,
  updatedAt,
});

beforeEach(() => {
  mockSetValue.mockReset();
  mockClear.mockReset();
  mockListeners.splice(0);
  mockLocal.draft = null;
});

it("leaves the editor alone when the synced draft already matches it", () => {
  const now = Date.now();
  const onRestore = jest.fn();
  const onRestoreChoices = jest.fn();
  mockLocal.draft = { content: textDoc("Hey team"), updatedAt: now - 5000 };

  renderHook(() =>
    useSyncedDraft({ scope: "message", targetId: "team-1", onRestore, onRestoreChoices }),
  );
  act(() => mockListeners.at(-1)?.(remoteRow("Hey team", "reply-1", now - 1000), "complete"));

  expect(mockSetValue).not.toHaveBeenCalled();
  expect(onRestore).not.toHaveBeenCalled();
  expect(onRestoreChoices).toHaveBeenCalledWith(
    expect.objectContaining({ targetReplyId: "reply-1" }),
  );
});

it("restores a newer draft written on another device", () => {
  const now = Date.now();
  const onRestore = jest.fn();
  mockLocal.draft = { content: textDoc("Hey"), updatedAt: now - 5000 };

  renderHook(() => useSyncedDraft({ scope: "message", targetId: "team-1", onRestore }));
  act(() => mockListeners.at(-1)?.(remoteRow("Hey team", null, now - 1000), "complete"));

  expect(onRestore).toHaveBeenCalledTimes(1);
  expect(mockSetValue).toHaveBeenCalledWith("<html>Hey team</html>");
});

it("does not re-render when the draft query completes", () => {
  const counter = { renders: 0 };

  renderHook(() => {
    counter.renders += 1;
    return useSyncedDraft({ scope: "message", targetId: "team-1" });
  });
  const before = counter.renders;
  act(() => mockListeners.at(-1)?.(undefined, "complete"));

  expect(counter.renders).toBe(before);
});
