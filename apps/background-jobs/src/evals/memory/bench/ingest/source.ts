import type {
  MemoryCircleSource,
  MemoryExistingMemorySource,
  MemoryExtractionIdentities,
  MemoryExtractionSource,
  MemoryPersonSource,
} from "@reintersect/agent-memory";
import type { MemoryBenchScratch } from "#evals/memory/bench/ingest/scratch";
import type {
  MemoryBenchmarkCase,
  MemoryBenchSession,
  MemoryBenchTurn,
} from "#evals/memory/bench/types";
import type { RenderedMemoryEntry } from "#memory/types";
import { Array, HashMap, Option, pipe } from "effect";
import {
  memoryBenchMemberId,
  memoryBenchPeople,
  memoryBenchTurnKey,
} from "#evals/memory/bench/ingest/scratch";
import { assignMemoryMessageHandles } from "#memory/sourceMessages";
import { PRIOR_MESSAGE_MAX_CHARS } from "#memory/transcript";
import { MEMORY_WINDOW_MAX_CHARS } from "#memory/watermark";

const MEMORY_BENCH_WORKSPACE_NAME = "Benchmark";
const MEMORY_BENCH_PRIOR_TURNS = 10;
const SORT_PATH_DIGITS = 5;
const ISO_DATE_LENGTH = 10;

type BenchPlacement = "prior" | "new";

const clip = (text: string, limit: number) => (text.length <= limit ? text : text.slice(0, limit));

const turnLine = (turn: MemoryBenchTurn) =>
  `${turn.speaker}: ${clip(turn.text, MEMORY_WINDOW_MAX_CHARS)}`;

export const memoryBenchWindowText = (session: MemoryBenchSession) =>
  pipe(session.turns, Array.map(turnLine), Array.join("\n"));

export const memoryBenchSessionWindows = (
  session: MemoryBenchSession,
): ReadonlyArray<MemoryBenchSession> => {
  const packed = Array.reduce(
    session.turns,
    {
      chars: 0,
      current: Array.empty<MemoryBenchTurn>(),
      windows: Array.empty<ReadonlyArray<MemoryBenchTurn>>(),
    },
    (accumulated, turn) => {
      const chars = turnLine(turn).length + 1;
      const fits =
        Array.isEmptyReadonlyArray(accumulated.current) ||
        accumulated.chars + chars <= MEMORY_WINDOW_MAX_CHARS;

      return fits
        ? {
            chars: accumulated.chars + chars,
            current: [...accumulated.current, turn],
            windows: accumulated.windows,
          }
        : { chars, current: [turn], windows: [...accumulated.windows, accumulated.current] };
    },
  );
  const windows = Array.isEmptyReadonlyArray(packed.current)
    ? packed.windows
    : [...packed.windows, packed.current];

  return Array.map(windows, (turns) => ({ ...session, turns }));
};

const sortPath = (placement: BenchPlacement, index: number) =>
  `${placement === "prior" ? "0" : "1"}${String(index).padStart(SORT_PATH_DIGITS, "0")}`;

interface SessionEntriesOptions {
  readonly placement: BenchPlacement;
  readonly scratch: MemoryBenchScratch;
  readonly session: MemoryBenchSession;
  readonly turns: ReadonlyArray<MemoryBenchTurn>;
}

const sessionEntries = ({ placement, scratch, session, turns }: SessionEntriesOptions) => {
  const conversationId = scratch.sessionConversationIds.get(session.id) ?? session.id;
  const observedOn = session.date.toISOString();

  return Array.reduce(
    turns,
    {
      entries: Array.empty<RenderedMemoryEntry>(),
      servingRequestOfMemberId: null as string | null,
    },
    (accumulated, turn, index) => {
      const memberId = Option.getOrNull(memoryBenchMemberId(scratch, turn.speaker));
      const messageId = scratch.turnMessageIds.get(memoryBenchTurnKey(session.id, turn.id)) ?? null;
      const entry: RenderedMemoryEntry = {
        placement,
        eventId: `${conversationId}:${index}`,
        sortPath: sortPath(placement, index),
        role: memberId === null ? "agent" : "person",
        authorMemberId: memberId,
        servingRequestOfMemberId: memberId === null ? accumulated.servingRequestOfMemberId : null,
        observedOn,
        context: false,
        evidenceFor: null,
        repositoryHandle: null,
        text: placement === "prior" ? clip(turn.text, PRIOR_MESSAGE_MAX_CHARS) : turn.text,
        identity: {
          kind: "agentConversation",
          conversationId,
          messageId: memberId === null ? null : messageId,
          eventId: null,
          authorMemberId: memberId,
        },
      };

      return {
        entries: [...accumulated.entries, entry],
        servingRequestOfMemberId: memberId ?? accumulated.servingRequestOfMemberId,
      };
    },
  ).entries;
};

export interface MemoryBenchEntriesOptions {
  readonly benchCase: MemoryBenchmarkCase;
  readonly priorSession: MemoryBenchSession | null;
  readonly scratch: MemoryBenchScratch;
  readonly session: MemoryBenchSession;
}

export const memoryBenchRenderedEntries = ({
  priorSession,
  scratch,
  session,
}: MemoryBenchEntriesOptions): ReadonlyArray<RenderedMemoryEntry> => [
  ...Option.match(Option.fromNullable(priorSession), {
    onNone: () => Array.empty<RenderedMemoryEntry>(),
    onSome: (prior) =>
      sessionEntries({
        placement: "prior",
        scratch,
        session: prior,
        turns: Array.takeRight(prior.turns, MEMORY_BENCH_PRIOR_TURNS),
      }),
  }),
  ...sessionEntries({ placement: "new", scratch, session, turns: session.turns }),
];

export interface MemoryBenchSourceOptions extends MemoryBenchEntriesOptions {
  readonly existingMemories: ReadonlyArray<MemoryExistingMemorySource>;
  readonly memoryIds: MemoryExtractionIdentities["memoryIds"];
}

export const memoryBenchMembers = (benchCase: MemoryBenchmarkCase, scratch: MemoryBenchScratch) =>
  pipe(
    memoryBenchPeople(benchCase),
    Array.filterMap((person, index) =>
      pipe(
        memoryBenchMemberId(scratch, person.handle),
        Option.map((memberId) => ({ handle: `m${index + 1}`, memberId, name: person.name })),
      ),
    ),
  );

export const memoryBenchHandleByMemberId = (
  members: ReturnType<typeof memoryBenchMembers>,
): HashMap.HashMap<string, string> =>
  HashMap.fromIterable(Array.map(members, ({ handle, memberId }) => [memberId, handle] as const));

export const buildMemoryBenchSource = ({
  benchCase,
  existingMemories,
  memoryIds,
  priorSession,
  scratch,
  session,
}: MemoryBenchSourceOptions): MemoryExtractionSource => {
  const members = memoryBenchMembers(benchCase, scratch);
  const handleByMemberId = memoryBenchHandleByMemberId(members);
  const { messageIds, newMessages, priorMessages } = assignMemoryMessageHandles({
    entries: memoryBenchRenderedEntries({ benchCase, priorSession, scratch, session }),
    evidence: [],
    handleByMemberId,
  });

  return {
    mode: { personalExtraction: true, sourceKind: "agent_chat" },
    currentDate: session.date.toISOString().slice(0, ISO_DATE_LENGTH),
    workspace: { name: MEMORY_BENCH_WORKSPACE_NAME, profile: "" },
    people: Array.map(
      members,
      ({ handle, name }): MemoryPersonSource => ({ handle, name, isOwner: true }),
    ),
    peopleProfiles: [],
    members: [],
    circles: Array.map(
      benchCase.circles,
      ({ handle, name }): MemoryCircleSource => ({ handle, name, isPrimary: false, profile: null }),
    ),
    repositories: [],
    existingMemories,
    priorMessages,
    newMessages,
    identities: {
      organizationId: scratch.organizationId,
      members: Array.map(members, ({ handle, memberId }) => ({ handle, memberId })),
      circleIds: Array.map([...scratch.teamIdByHandle.entries()], ([handle, teamId]) => ({
        handle,
        teamId,
      })),
      repositoryIds: [],
      memoryIds,
      messageIds,
    },
  };
};
