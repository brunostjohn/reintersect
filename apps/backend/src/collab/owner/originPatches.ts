import type { StoryBlockOriginSummary } from "@reintersect/story-doc";
import type { CopiedBlockOrigin } from "#collab/types";
import { Array, HashMap, Option } from "effect";
import { FlushBlockOrigin } from "#collab/types";

export type BlockOrigins = HashMap.HashMap<string, StoryBlockOriginSummary>;

export type BlockChangeKind = "created" | "updated" | "removed";

export interface AgentTouch {
  readonly writeId: string;
  readonly requestedByMemberId: string | null;
  readonly absorbedFrom: Option.Option<string>;
}

export interface OriginPatchOptions {
  readonly blockId: string;
  readonly kind: BlockChangeKind;
  readonly known: boolean;
  readonly at: number;
}

const COPIED_PLACEHOLDER: StoryBlockOriginSummary = {
  owner: "person",
  humanAuthored: true,
  lastHumanEditAt: null,
  lastAgentWriteId: null,
};

const UNKNOWN_AGENT_BLOCK: StoryBlockOriginSummary = {
  owner: "writer",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: null,
};

const UNKNOWN_PERSON_BLOCK: StoryBlockOriginSummary = {
  owner: "person",
  humanAuthored: false,
  lastHumanEditAt: null,
  lastAgentWriteId: null,
};

export const agentPatch = ({ blockId, kind, known, at }: OriginPatchOptions, touch: AgentTouch) => {
  if (kind === "removed") return FlushBlockOrigin.Removed({ blockId, at });

  const change = {
    blockId,
    writeId: touch.writeId,
    requestedByMemberId: touch.requestedByMemberId,
    at,
  };

  if (kind === "updated" || known) return FlushBlockOrigin.AgentUpdated(change);

  return Option.match(touch.absorbedFrom, {
    onNone: () => FlushBlockOrigin.AgentCreated(change),
    onSome: (fromStoryId) =>
      FlushBlockOrigin.Copied({ blockId, fromStoryId, writeId: touch.writeId, at }),
  });
};

export const personPatch = ({ blockId, kind, known, at }: OriginPatchOptions) => {
  if (kind === "removed") return FlushBlockOrigin.Removed({ blockId, at });
  if (kind === "updated" || known) return FlushBlockOrigin.PersonUpdated({ blockId, at });

  return FlushBlockOrigin.PersonCreated({ blockId, at });
};

const summaryOf = (origins: BlockOrigins, patch: FlushBlockOrigin) =>
  FlushBlockOrigin.$match(patch, {
    AgentCreated: ({ writeId, requestedByMemberId, at }) =>
      Option.some<StoryBlockOriginSummary>({
        owner: requestedByMemberId === null ? "writer" : "requested",
        humanAuthored: false,
        lastHumanEditAt: requestedByMemberId === null ? null : at,
        lastAgentWriteId: writeId,
      }),
    AgentUpdated: ({ blockId, writeId, requestedByMemberId, at }) => {
      const previous = Option.getOrElse(HashMap.get(origins, blockId), () => UNKNOWN_AGENT_BLOCK);

      return Option.some<StoryBlockOriginSummary>({
        ...previous,
        lastHumanEditAt: requestedByMemberId === null ? previous.lastHumanEditAt : at,
        lastAgentWriteId: writeId,
      });
    },
    PersonCreated: ({ at }) =>
      Option.some<StoryBlockOriginSummary>({
        owner: "person",
        humanAuthored: true,
        lastHumanEditAt: at,
        lastAgentWriteId: null,
      }),
    PersonUpdated: ({ blockId, at }) =>
      Option.some<StoryBlockOriginSummary>({
        ...Option.getOrElse(HashMap.get(origins, blockId), () => UNKNOWN_PERSON_BLOCK),
        lastHumanEditAt: at,
      }),
    Removed: () => Option.none<StoryBlockOriginSummary>(),
    Copied: () => Option.some(COPIED_PLACEHOLDER),
    Editors: () => Option.none<StoryBlockOriginSummary>(),
  });

export const summarizeOrigins = (origins: BlockOrigins, patches: ReadonlyArray<FlushBlockOrigin>) =>
  Array.reduce(patches, origins, (current, patch) =>
    Option.match(summaryOf(current, patch), {
      onNone: () => current,
      onSome: (summary) => HashMap.set(current, patch.blockId, summary),
    }),
  );

const lastHumanEditOf = (
  copied: CopiedBlockOrigin,
  current: Option.Option<StoryBlockOriginSummary>,
) =>
  Array.match(
    Array.getSomes([
      Option.map(Option.fromNullable(copied.origin.lastHumanEditAt), (at) => at.getTime()),
      Option.flatMap(current, ({ lastHumanEditAt }) => Option.fromNullable(lastHumanEditAt)),
    ]),
    { onEmpty: () => null, onNonEmpty: (times) => Math.max(...times) },
  );

export const settleCopiedOrigins = (
  origins: BlockOrigins,
  copied: ReadonlyArray<CopiedBlockOrigin>,
) =>
  Array.reduce(copied, origins, (current, entry) => {
    const previous = HashMap.get(current, entry.blockId);

    return HashMap.set(current, entry.blockId, {
      owner: entry.origin.owner,
      humanAuthored: entry.origin.humanAuthored,
      lastHumanEditAt: lastHumanEditOf(entry, previous),
      lastAgentWriteId: entry.origin.lastAgentWriteId,
    });
  });

const supersedes = (earlier: FlushBlockOrigin, later: FlushBlockOrigin) =>
  (earlier._tag === "PersonUpdated" && later._tag === "PersonUpdated") ||
  (earlier._tag === "AgentUpdated" &&
    later._tag === "AgentUpdated" &&
    earlier.requestedByMemberId === later.requestedByMemberId);

export const compactOriginPatches = (patches: ReadonlyArray<FlushBlockOrigin>) => {
  const [, kept] = Array.mapAccum(
    Array.reverse(patches),
    HashMap.empty<string, FlushBlockOrigin>(),
    (latest, patch) =>
      Option.exists(HashMap.get(latest, patch.blockId), (later) => supersedes(patch, later))
        ? ([latest, Option.none<FlushBlockOrigin>()] as const)
        : ([HashMap.set(latest, patch.blockId, patch), Option.some(patch)] as const),
  );

  return Array.reverse(Array.getSomes(kept));
};
