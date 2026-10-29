import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryBlockOriginSummary } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { OwnerStory } from "#collab/owner/state";
import type {
  FlushBuffer,
  OwnedLedger,
  StoryAttribution,
  StoryCitationIndex,
  StoryTitleMirror,
  ViewRow,
  WalCoverage,
  WriteIndex,
} from "#collab/owner/types";
import type { LeaseClock } from "#collab/ownership/lease";
import type { FlushTitle, FlushView, StoryCitationChange } from "#collab/types";
import { Buffer } from "node:buffer";
import { LENS_VERSION } from "@reintersect/story-doc";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Array, Equal, HashMap, HashSet, Option, Schema } from "effect";
import * as Y from "yjs";
import { refreshCitations } from "#collab/owner/citationIndex";
import { summarizeOrigins } from "#collab/owner/originPatches";

export const emptyFlushBuffer = (): FlushBuffer => ({
  coreUpdates: [],
  memberIds: [],
  appliedWrites: [],
  blockOrigins: [],
  lastMemberEdit: Option.none(),
  settled: [],
  titleSource: "person",
});

export const titleMirrorOf = (core: Node) =>
  Option.match(
    Option.filter(
      Option.fromNullable(core.firstChild),
      (node) => node.type.name === STORY_NODE.title,
    ),
    {
      onNone: () => ({ emoji: null, title: "" }),
      onSome: (node): StoryTitleMirror => ({
        emoji: Option.getOrNull(Schema.decodeUnknownOption(Schema.String)(node.attrs.emoji)),
        title: node.textContent,
      }),
    },
  );

export const sameTitle = (left: StoryTitleMirror, right: StoryTitleMirror) =>
  left.emoji === right.emoji && left.title === right.title;

interface InitialLedgerOptions {
  readonly story: OwnerStory;
  readonly lease: LeaseClock;
  readonly writes: WriteIndex;
  readonly rows: HashMap.HashMap<string, ViewRow>;
  readonly origins: HashMap.HashMap<string, StoryBlockOriginSummary>;
  readonly gates: ReadonlyArray<StoryGate>;
  readonly title: StoryTitleMirror;
  readonly citations: StoryCitationIndex;
}

export const initialLedger = ({
  story,
  lease,
  writes,
  rows,
  origins,
  gates,
  title,
  citations,
}: InitialLedgerOptions): OwnedLedger => ({
  story,
  lease,
  writes,
  buffer: emptyFlushBuffer(),
  flushed: {
    views: HashMap.empty(),
    gates: HashSet.fromIterable(gates),
    title,
    wal: HashMap.empty(),
    citations,
  },
  origins,
  rows,
  rooms: HashMap.empty(),
  idleSince: Option.none(),
  editors: HashMap.empty(),
  sessions: HashMap.empty(),
  closedSessions: [],
});

export interface FlushSnapshot {
  readonly buffer: FlushBuffer;
  readonly views: ReadonlyArray<FlushView>;
  readonly marks: ReadonlyArray<readonly [string, Uint8Array]>;
  readonly coverage: ReadonlyArray<WalCoverage>;
  readonly gates: Option.Option<ReadonlyArray<StoryGate>>;
  readonly gateUniverse: HashSet.HashSet<StoryGate>;
  readonly citations: ReadonlyArray<StoryCitationChange>;
  readonly citationIndex: StoryCitationIndex;
  readonly title: Option.Option<FlushTitle>;
  readonly titleMirror: StoryTitleMirror;
  readonly seal: boolean;
}

interface TakeFlushSnapshotOptions {
  readonly now: Date;
  readonly seal: boolean;
}

const bufferIsEmpty = (buffer: FlushBuffer) =>
  !(
    Array.isNonEmptyReadonlyArray(buffer.coreUpdates) ||
    Array.isNonEmptyReadonlyArray(buffer.blockOrigins) ||
    Array.isNonEmptyReadonlyArray(buffer.settled)
  ) && Option.isNone(buffer.lastMemberEdit);

export const takeFlushSnapshot = (
  ledger: OwnedLedger,
  { now, seal }: TakeFlushSnapshotOptions,
): readonly [Option.Option<FlushSnapshot>, OwnedLedger] => {
  const { story, flushed, buffer } = ledger;
  const changed = Array.filterMap(Array.fromIterable(HashMap.values(story.views)), (view) => {
    const coverage = Y.snapshot(view.ydoc);
    const mark = Y.encodeSnapshot(coverage);
    const unchanged = Option.exists(
      HashMap.get(flushed.views, view.signature.sigHash),
      (previous) => Buffer.compare(previous, mark) === 0,
    );

    return unchanged
      ? Option.none()
      : Option.some({ view, mark, coverage, state: Y.encodeStateAsUpdate(view.ydoc) });
  });
  const titleMirror = titleMirrorOf(story.core);
  const title = Option.liftPredicate(
    { ...titleMirror, source: buffer.titleSource },
    (next) => !sameTitle(next, flushed.title),
  );
  const gates = Option.liftPredicate(
    Array.fromIterable(story.gateUniverse),
    () => !Equal.equals(story.gateUniverse, flushed.gates),
  );
  const citations = refreshCitations(flushed.citations, story.core);
  const citationsPending = Array.isNonEmptyReadonlyArray(citations.changes);
  const settled = {
    ...ledger,
    flushed: { ...flushed, citations: citationsPending ? flushed.citations : citations.index },
  };
  const empty =
    bufferIsEmpty(buffer) &&
    !Array.isNonEmptyReadonlyArray(changed) &&
    Option.isNone(title) &&
    Option.isNone(gates) &&
    !citationsPending &&
    !seal;

  if (empty) return [Option.none(), settled];

  const snapshot = {
    buffer,
    views: Array.map(changed, ({ view, state }) => ({
      signatureHash: view.signature.sigHash,
      gates: Array.fromIterable(view.signature.gates),
      epoch: view.epoch,
      state,
      base: Option.getOrElse(view.heldBase, () => view.projection.doc),
      lensVersion: LENS_VERSION,
      lastActiveAt: now,
    })),
    marks: Array.map(changed, ({ view, mark }) => [view.signature.sigHash, mark] as const),
    coverage: Array.map(changed, ({ view, coverage }) => ({ room: view.room, snapshot: coverage })),
    gates,
    gateUniverse: story.gateUniverse,
    citations: citations.changes,
    citationIndex: citations.index,
    title,
    titleMirror,
    seal,
  };

  return [Option.some(snapshot), { ...settled, buffer: emptyFlushBuffer() }];
};

interface CommitFlushOptions {
  readonly snapshot: FlushSnapshot;
  readonly updateSeq: number;
}

export const commitFlush = (
  ledger: OwnedLedger,
  { snapshot, updateSeq }: CommitFlushOptions,
): OwnedLedger => ({
  ...ledger,
  story: { ...ledger.story, coreSeq: updateSeq },
  flushed: {
    views: Array.reduce(snapshot.marks, ledger.flushed.views, (views, [sigHash, mark]) =>
      HashMap.set(views, sigHash, mark),
    ),
    gates: Option.isSome(snapshot.gates) ? snapshot.gateUniverse : ledger.flushed.gates,
    title: Option.isSome(snapshot.title) ? snapshot.titleMirror : ledger.flushed.title,
    wal: ledger.flushed.wal,
    citations: snapshot.citationIndex,
  },
});

export interface WalCovered {
  readonly room: string;
  readonly through: string;
}

export const withWalCovered = (ledger: OwnedLedger, covered: ReadonlyArray<WalCovered>) => ({
  ...ledger,
  flushed: {
    ...ledger.flushed,
    wal: Array.reduce(covered, ledger.flushed.wal, (wal, { room, through }) =>
      HashMap.set(wal, room, through),
    ),
  },
});

export const restoreBuffer = (ledger: OwnedLedger, snapshot: FlushSnapshot): OwnedLedger => {
  const failed = snapshot.buffer;
  const current = ledger.buffer;

  return {
    ...ledger,
    buffer: {
      coreUpdates: [...failed.coreUpdates, ...current.coreUpdates],
      memberIds: [...failed.memberIds, ...current.memberIds],
      appliedWrites: [...failed.appliedWrites, ...current.appliedWrites],
      blockOrigins: [...failed.blockOrigins, ...current.blockOrigins],
      lastMemberEdit: Option.orElse(current.lastMemberEdit, () => failed.lastMemberEdit),
      settled: [...failed.settled, ...current.settled],
      titleSource: Option.isSome(snapshot.title) ? failed.titleSource : current.titleSource,
    },
  };
};

export const withAttribution = (
  ledger: OwnedLedger,
  { blockOrigins, memberIds, lastMemberEdit }: StoryAttribution,
): OwnedLedger => ({
  ...ledger,
  origins: summarizeOrigins(ledger.origins, blockOrigins),
  buffer: {
    ...ledger.buffer,
    blockOrigins: [...ledger.buffer.blockOrigins, ...blockOrigins],
    memberIds: [...ledger.buffer.memberIds, ...memberIds],
    lastMemberEdit: Option.orElse(lastMemberEdit, () => ledger.buffer.lastMemberEdit),
  },
});

export const holdsWork = (ledger: OwnedLedger) =>
  !HashMap.isEmpty(ledger.rooms) ||
  Array.isNonEmptyReadonlyArray(ledger.story.writes) ||
  !bufferIsEmpty(ledger.buffer);
