import type { StoryGate } from "@reintersect/effect/schema";
import type { StoryHumanEditSession } from "@reintersect/story-doc";
import type { Node } from "@tiptap/pm/model";
import type { HumanChange } from "#collab/owner/attribution";
import type { IndexedBlock } from "#collab/owner/blockIndex";
import type {
  ClosedEditSession,
  EditorWindow,
  EditSession,
  EditSessions,
} from "#collab/owner/types";
import { Array, Duration, HashMap, Option } from "effect";
import { STORY_COLLAB_EDIT_SESSION_IDLE } from "#collab/config";
import { blockRegionLookup, visibleBlockJson } from "#collab/owner/blockIndex";
import { mergeEditors, resolveEditors } from "#collab/owner/editorWindow";
import { FlushBlockOrigin } from "#collab/types";

const IDLE_MILLIS = Duration.toMillis(STORY_COLLAB_EDIT_SESSION_IDLE);

export interface MemberEdit {
  readonly memberId: string;
  readonly at: number;
  readonly gate: StoryGate | null;
}

export interface SessionStep {
  readonly sessions: EditSessions;
  readonly patches: ReadonlyArray<FlushBlockOrigin>;
  readonly closed: ReadonlyArray<EditSession>;
  readonly edits: ReadonlyArray<MemberEdit>;
}

interface TrackOptions {
  readonly sessions: EditSessions;
  readonly changes: ReadonlyArray<HumanChange>;
  readonly window: EditorWindow;
  readonly now: number;
}

interface SessionChangeOptions {
  readonly change: HumanChange;
  readonly window: EditorWindow;
  readonly now: number;
}

interface ExtendSessionOptions extends SessionChangeOptions {
  readonly session: EditSession;
}

interface TrackChangeOptions {
  readonly step: SessionStep;
  readonly change: HumanChange;
  readonly window: EditorWindow;
  readonly now: number;
}

interface FillOptions {
  readonly sessions: EditSessions;
  readonly window: EditorWindow;
  readonly now: number;
}

interface CloseOptions {
  readonly sessions: EditSessions;
  readonly now: number;
  readonly all: boolean;
}

const emptyStep = (sessions: EditSessions): SessionStep => ({
  sessions,
  patches: [],
  closed: [],
  edits: [],
});

const gateOf = (change: HumanChange) =>
  Option.getOrNull(
    Option.map(
      Option.orElse(change.after, () => change.before),
      ({ gate }) => gate,
    ),
  );

const snapshotIn = (block: Option.Option<IndexedBlock>, gate: StoryGate | null) =>
  Option.getOrNull(
    Option.map(
      Option.filter(block, (each) => each.gate === gate),
      visibleBlockJson,
    ),
  );

const roomsOf = (change: HumanChange) => Array.map(change.sources, ({ room }) => room);

const editorsPatch = (session: EditSession) =>
  Option.map(session.editors, ({ memberIds, attribution }) =>
    FlushBlockOrigin.Editors({
      blockId: session.blockId,
      memberIds,
      createdByMemberId: Option.getOrNull(
        Option.filter(
          Array.head(memberIds),
          () => session.createdFromScratch && attribution === "exact" && memberIds.length === 1,
        ),
      ),
    }),
  );

const memberEdits = (session: EditSession, at: number) =>
  Option.match(session.editors, {
    onNone: () => [],
    onSome: ({ memberIds }) =>
      Array.map(memberIds, (memberId) => ({ memberId, at, gate: session.gate })),
  });

const openSession = ({ change, window, now }: SessionChangeOptions): Option.Option<EditSession> =>
  Option.map(Array.head(change.sources), ({ sigHash }) => {
    const gate = gateOf(change);
    const rooms = Array.dedupe(roomsOf(change));

    return {
      blockId: change.blockId,
      rooms,
      sigHash,
      gate,
      startedAt: now,
      lastChangeAt: now,
      before: snapshotIn(change.before, gate),
      after: snapshotIn(change.after, gate),
      createdFromScratch: change.fromScratch,
      editors: resolveEditors(window, { blockId: change.blockId, rooms, now }),
    };
  });

const extendSession = ({ session, change, window, now }: ExtendSessionOptions): EditSession => {
  const rooms = Array.dedupe([...session.rooms, ...roomsOf(change)]);

  return {
    ...session,
    rooms,
    lastChangeAt: now,
    after: snapshotIn(change.after, session.gate),
    editors: mergeEditors(
      session.editors,
      resolveEditors(window, { blockId: session.blockId, rooms, now }),
    ),
  };
};

const gainedEditors = (previous: Option.Option<EditSession>, next: EditSession) =>
  Option.isSome(next.editors) &&
  !Option.exists(previous, (session) => Option.isSome(session.editors));

const trackChange = ({ step, change, window, now }: TrackChangeOptions): SessionStep => {
  const existing = HashMap.get(step.sessions, change.blockId);
  const continuing = Option.filter(existing, (session) => session.gate === gateOf(change));
  const replaced = Option.filter(existing, (session) => session.gate !== gateOf(change));
  const next = Option.match(continuing, {
    onNone: () => openSession({ change, window, now }),
    onSome: (session) => Option.some(extendSession({ session, change, window, now })),
  });

  return {
    sessions: Option.match(next, {
      onNone: () => HashMap.remove(step.sessions, change.blockId),
      onSome: (session) => HashMap.set(step.sessions, change.blockId, session),
    }),
    patches: [
      ...step.patches,
      ...Option.toArray(Option.flatMap(replaced, editorsPatch)),
      ...Option.toArray(
        Option.flatMap(
          Option.filter(next, (session) => gainedEditors(continuing, session)),
          editorsPatch,
        ),
      ),
    ],
    closed: [...step.closed, ...Option.toArray(replaced)],
    edits: [
      ...step.edits,
      ...Option.match(next, { onNone: () => [], onSome: (session) => memberEdits(session, now) }),
    ],
  };
};

export const trackHumanChanges = ({ sessions, changes, window, now }: TrackOptions) =>
  Array.reduce(changes, emptyStep(sessions), (step, change) =>
    trackChange({ step, change, window, now }),
  );

const editorsKey = (session: EditSession) =>
  Option.match(session.editors, {
    onNone: () => "",
    onSome: ({ attribution, memberIds }) => `${attribution}:${Array.join(memberIds, ",")}`,
  });

export const fillSessions = ({ sessions, window, now }: FillOptions) =>
  HashMap.reduce(sessions, emptyStep(sessions), (step, session) => {
    const filled = {
      ...session,
      editors: mergeEditors(
        session.editors,
        resolveEditors(window, { blockId: session.blockId, rooms: session.rooms, now }),
      ),
    };

    if (editorsKey(session) === editorsKey(filled)) return step;

    return {
      ...step,
      sessions: HashMap.set(step.sessions, session.blockId, filled),
      patches: [
        ...step.patches,
        ...Option.toArray(
          Option.flatMap(
            Option.liftPredicate(filled, () => Option.isNone(session.editors)),
            editorsPatch,
          ),
        ),
      ],
      edits: [...step.edits, ...memberEdits(filled, session.lastChangeAt)],
    };
  });

export const closeSessions = ({ sessions, now, all }: CloseOptions) => {
  const [kept, closed] = Array.partition(
    Array.fromIterable(HashMap.values(sessions)),
    (session) => all || now - session.lastChangeAt >= IDLE_MILLIS,
  );

  return {
    sessions: HashMap.fromIterable(
      Array.map(kept, (session) => [session.blockId, session] as const),
    ),
    patches: Array.getSomes(Array.map(closed, editorsPatch)),
    closed,
  };
};

export const placeSessions = (sessions: ReadonlyArray<EditSession>, core: Node) =>
  Array.match(sessions, {
    onEmpty: () => Array.empty<ClosedEditSession>(),
    onNonEmpty: (closing) => {
      const regionOf = blockRegionLookup(core);

      return Array.map(
        closing,
        (session): ClosedEditSession => ({ ...session, region: regionOf(session.blockId) }),
      );
    },
  });

export const visibleChange = (session: EditSession) =>
  JSON.stringify(session.before) !== JSON.stringify(session.after);

export const sessionRecord = (storyId: string, session: ClosedEditSession) =>
  Option.flatMap(
    Option.filter(session.editors, () => visibleChange(session)),
    ({ memberIds, attribution }) =>
      Array.match(memberIds, {
        onEmpty: () => Option.none<StoryHumanEditSession>(),
        onNonEmpty: (members) =>
          Option.some<StoryHumanEditSession>({
            storyId,
            blockId: session.blockId,
            memberIds: members,
            attribution,
            sigHash: session.sigHash,
            gate: session.gate,
            region: session.region,
            startedAt: session.startedAt,
            endedAt: session.lastChangeAt,
            before: session.before,
            after: session.after,
            createdFromScratch: session.createdFromScratch,
          }),
      }),
  );
