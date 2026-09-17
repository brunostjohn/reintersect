import type {
  MemoryMessageIdentity,
  MemoryNewMessageSource,
  MemoryPriorMessageSource,
} from "@reintersect/agent-memory";
import type { RenderedMemoryEntry } from "#memory/types";
import { Array, HashMap, Option, Order, pipe } from "effect";

const TRANSCRIPT_RANK = 0;
const EVIDENCE_RANK = 1;

export interface MemoryMessageHandlesOptions {
  readonly entries: ReadonlyArray<RenderedMemoryEntry>;
  readonly evidence: ReadonlyArray<RenderedMemoryEntry>;
  readonly handleByMemberId: HashMap.HashMap<string, string>;
}

const chronological = (
  entries: ReadonlyArray<RenderedMemoryEntry>,
  evidence: ReadonlyArray<RenderedMemoryEntry>,
) =>
  pipe(
    [
      ...entries.map((entry) => ({ entry, rank: TRANSCRIPT_RANK })),
      ...evidence.map((entry) => ({ entry, rank: EVIDENCE_RANK })),
    ],
    Array.sortWith(({ entry, rank }) => `${entry.sortPath}:${rank}`, Order.string),
    Array.map(({ entry }) => entry),
  );

export const assignMemoryMessageHandles = ({
  entries,
  evidence,
  handleByMemberId,
}: MemoryMessageHandlesOptions) => {
  const [priors, fresh] = Array.partition(
    chronological(entries, evidence),
    ({ placement }) => placement === "new",
  );
  const handleOf = (memberId: string | null) =>
    Option.getOrNull(
      Option.flatMap(Option.fromNullable(memberId), (id) => HashMap.get(handleByMemberId, id)),
    );

  return {
    messageIds: fresh.map(
      (entry, index): MemoryMessageIdentity => ({ handle: `s${index + 1}`, ...entry.identity }),
    ),
    newMessages: fresh.map(
      (entry, index): MemoryNewMessageSource => ({
        handle: `s${index + 1}`,
        from: handleOf(entry.authorMemberId),
        role: entry.role,
        observedOn: entry.observedOn,
        context: entry.context,
        evidenceFor: entry.evidenceFor,
        repositoryHandle: entry.repositoryHandle,
        text: entry.text,
        servingRequestOf: handleOf(entry.servingRequestOfMemberId),
      }),
    ),
    priorMessages: priors.map(
      (entry, index): MemoryPriorMessageSource => ({
        handle: `p${index + 1}`,
        from: handleOf(entry.authorMemberId),
        role: entry.role,
        observedOn: entry.observedOn,
        text: entry.text,
      }),
    ),
  };
};
