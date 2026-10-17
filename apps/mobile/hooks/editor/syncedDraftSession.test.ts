/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { RemoteEditorDraft } from "./draftReconcile";
import type { PersistedEditorDraft } from "./localDraftStore";
import type { SyncedDraftPorts } from "./syncedDraftSession";
import { textDoc } from "./draftTestContent";
import { SyncedDraftSession } from "./syncedDraftSession";

jest.mock("@reintersect/tiptap/isomorphic", () => ({
  isEmptyContent: jest.requireActual("./draftTestContent").isEmptyContentMock,
}));
jest.mock("@reintersect/zero/helpers", () => ({
  EDITOR_DRAFT_TTL: jest.requireActual<typeof import("effect")>("effect").Duration.weeks(2),
  fitsEditorDraftLimit: () => true,
}));

const NOW = 1_800_000_000_000;

const ports = () =>
  ({
    syncs: () => true,
    choices: () => ({ targetReplyId: null, internal: undefined }),
    writeLocal: jest.fn(),
    saveRemote: jest.fn(),
    clearRemote: jest.fn(),
    restoreEditor: jest.fn(() => true),
  }) satisfies SyncedDraftPorts;

const remote = (text: string, updatedAt = NOW - 1000): RemoteEditorDraft => ({
  content: textDoc(text),
  targetReplyId: null,
  internal: undefined,
  targetId: "team-1",
  updatedAt,
});

const synced = (text: string): PersistedEditorDraft => ({
  content: textDoc(text),
  updatedAt: NOW - 1000,
  syncedAt: NOW - 1000,
});

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("SyncedDraftSession", () => {
  it("saves to the phone after 500ms and to Zero after 1.5s of quiet", () => {
    const io = ports();
    const session = new SyncedDraftSession(null, io);

    session.capture(textDoc("Hey team"));
    jest.advanceTimersByTime(500);
    expect(io.writeLocal).toHaveBeenCalledWith(
      expect.objectContaining({ content: textDoc("Hey team") }),
    );
    expect(io.saveRemote).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1000);
    expect(io.saveRemote).toHaveBeenCalledWith(
      expect.objectContaining({ content: textDoc("Hey team") }),
      expect.any(Function),
    );
  });

  it("ignores the editor echoing back the draft it opened with", () => {
    const io = ports();
    const session = new SyncedDraftSession(synced("Hello"), io);

    session.capture(textDoc("Hello"));
    jest.runAllTimers();

    expect(io.writeLocal).not.toHaveBeenCalled();
    expect(io.saveRemote).not.toHaveBeenCalled();
  });

  it("adopts a newer draft from another device into an untouched editor without saving it back", () => {
    const io = ports();
    const session = new SyncedDraftSession(null, io);
    const laptop = remote("From my laptop");

    session.observe({ row: laptop, settled: true, confirmed: true });
    session.capture(laptop.content);
    jest.runAllTimers();

    expect(io.restoreEditor).toHaveBeenCalledWith(laptop.content);
    expect(io.writeLocal).toHaveBeenCalledWith(
      expect.objectContaining({ content: laptop.content, syncedAt: laptop.updatedAt }),
    );
    expect(io.saveRemote).not.toHaveBeenCalled();
  });

  it("keeps the phone's draft when the remote one can't be shown in the phone editor", () => {
    const io = { ...ports(), restoreEditor: jest.fn(() => false) };
    const session = new SyncedDraftSession(null, io);

    session.observe({ row: remote("Has a table"), settled: true, confirmed: true });
    jest.runAllTimers();

    expect(io.writeLocal).not.toHaveBeenCalled();
  });

  it("clears the synced draft as soon as the message is sent", () => {
    const io = ports();
    const session = new SyncedDraftSession(synced("Ship it"), io);

    session.observe({ row: remote("Ship it"), settled: true, confirmed: true });
    session.sent();
    expect(io.clearRemote).toHaveBeenCalledTimes(1);

    session.capture(textDoc(""));
    session.flush();
    expect(io.clearRemote).toHaveBeenCalledTimes(1);
    expect(io.writeLocal).toHaveBeenLastCalledWith(
      expect.objectContaining({ content: { type: "doc", content: [] } }),
    );
  });

  it("pushes text typed offline when the composer reopens and nothing is synced", () => {
    const io = ports();
    const offline = { content: textDoc("Typed on the train"), updatedAt: NOW - 1000 };
    const session = new SyncedDraftSession(offline, io);

    session.observe({ row: undefined, settled: true, confirmed: true });

    expect(io.saveRemote).toHaveBeenCalledWith(
      expect.objectContaining({ content: offline.content }),
      expect.any(Function),
    );
  });
});
