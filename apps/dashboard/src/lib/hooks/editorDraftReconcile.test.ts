import type { ReconcileEditorDraftOptions, RemoteEditorDraft } from "./editorDraftReconcile";
import { describe, expect, it } from "vitest";
import { editorDraftSignature, reconcileEditorDraft } from "./editorDraftReconcile";

const NOW = 1_800_000_000_000;
const MINUTE_MS = 60_000;
const FIFTEEN_DAYS_MS = 15 * 24 * 60 * MINUTE_MS;

const doc = (text: string) => ({
  type: "doc",
  content:
    text === ""
      ? [{ type: "paragraph" }]
      : [{ type: "paragraph", content: [{ type: "text", text }] }],
});

const editor = (text: string) => ({ content: doc(text), targetReplyId: null, internal: undefined });

const remote = (text: string, updatedAt = NOW - MINUTE_MS): RemoteEditorDraft => ({
  ...editor(text),
  targetId: "personA",
  updatedAt,
});

const options = (overrides: Partial<ReconcileEditorDraftOptions>): ReconcileEditorDraftOptions => ({
  remote: undefined,
  editor: editor(""),
  clean: true,
  opening: false,
  confirmed: true,
  localUpdatedAt: null,
  seenAt: null,
  rejectedSignature: null,
  now: NOW,
  ...overrides,
});

describe("editorDraftSignature", () => {
  it("ignores key order, so a draft echoed through Postgres matches what was saved", () => {
    const saved = {
      content: { type: "doc", content: [] },
      targetReplyId: "reply1",
      internal: true,
    };
    const echoed = {
      internal: true,
      targetReplyId: "reply1",
      content: { content: [], type: "doc" },
    };

    expect(editorDraftSignature(echoed)).toBe(editorDraftSignature(saved));
  });

  it("tells apart drafts aimed at different threads", () => {
    expect(editorDraftSignature({ ...editor("same"), targetReplyId: "reply1" })).not.toBe(
      editorDraftSignature(editor("same")),
    );
  });
});

describe("reconcileEditorDraft with a remote draft", () => {
  it("settles when the remote draft already matches the editor", () => {
    const action = reconcileEditorDraft(
      options({ remote: remote("hello"), editor: editor("hello") }),
    );

    expect(action).toEqual({ kind: "settle", updatedAt: NOW - MINUTE_MS });
  });

  it("takes the remote draft into an untouched editor", () => {
    const draft = remote("from my phone");

    expect(reconcileEditorDraft(options({ remote: draft, editor: editor("older") }))).toEqual({
      kind: "adopt",
      draft,
    });
  });

  it("keeps unsaved typing when another device saves", () => {
    const action = reconcileEditorDraft(
      options({ remote: remote("from my phone"), editor: editor("typing"), clean: false }),
    );

    expect(action).toEqual({ kind: "keep" });
  });

  it("takes the newer side when the composer opens with unsynced local text", () => {
    const newerRemote = options({
      remote: remote("phone", NOW - MINUTE_MS),
      editor: editor("laptop"),
      clean: false,
      opening: true,
      localUpdatedAt: NOW - 10 * MINUTE_MS,
    });
    const newerLocal = { ...newerRemote, localUpdatedAt: NOW };

    expect(reconcileEditorDraft(newerRemote).kind).toBe("adopt");
    expect(reconcileEditorDraft(newerLocal)).toEqual({ kind: "push" });
  });

  it("ignores a remote draft it has already seen", () => {
    const action = reconcileEditorDraft(
      options({ remote: remote("seen"), editor: editor("other"), seenAt: NOW - MINUTE_MS }),
    );

    expect(action).toEqual({ kind: "keep" });
  });

  it("expires a remote draft older than two weeks", () => {
    const action = reconcileEditorDraft(options({ remote: remote("old", NOW - FIFTEEN_DAYS_MS) }));

    expect(action).toEqual({ kind: "expire" });
  });

  it("never settles on a save the server rejected", () => {
    const rejected = remote("rejected");
    const action = reconcileEditorDraft(
      options({
        remote: rejected,
        editor: editor("rejected"),
        clean: false,
        rejectedSignature: editorDraftSignature(rejected),
      }),
    );

    expect(action).toEqual({ kind: "keep" });
  });
});

describe("reconcileEditorDraft without a remote draft", () => {
  it("empties an untouched synced editor once the draft was sent elsewhere", () => {
    const action = reconcileEditorDraft(
      options({ editor: editor("sent"), seenAt: NOW - MINUTE_MS }),
    );

    expect(action).toEqual({ kind: "discard" });
  });

  it("waits while its own save is still unconfirmed", () => {
    const action = reconcileEditorDraft(
      options({ editor: editor("saving"), seenAt: NOW - MINUTE_MS, confirmed: false }),
    );

    expect(action).toEqual({ kind: "keep" });
  });

  it("pushes local text that never synced when the composer opens", () => {
    const action = reconcileEditorDraft(
      options({ editor: editor("offline"), clean: false, opening: true }),
    );

    expect(action).toEqual({ kind: "push" });
  });

  it("leaves dirty typing to the debounced save once the composer is open", () => {
    const action = reconcileEditorDraft(options({ editor: editor("typing"), clean: false }));

    expect(action).toEqual({ kind: "keep" });
  });

  it("does nothing for an empty editor", () => {
    expect(reconcileEditorDraft(options({ seenAt: NOW - MINUTE_MS }))).toEqual({ kind: "keep" });
  });
});
