import type {
  CircleSealedOptions,
  CoverageFacts,
  CoversGateOptions,
  FilterCoveredOptions,
} from "./types.ts";
import { PrismaService } from "@reintersect/database";
import {
  CONNECT_RECEIVING_PEER_STATUSES,
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashMap, HashSet, Option, pipe } from "effect";
import { loadCircleAudience } from "#circleAgent/circleAudience";
import { IMPORTED_SHARED_CHANNEL_GROUP, loadUngatedCircleIds } from "./gateOf.ts";
import { readersOfAudience, readersOfGates } from "./readers.ts";
import { Readers } from "./types.ts";

export const covers = ({ audienceReaders, audienceSealed, gateReaders }: CoverageFacts) =>
  Option.match(gateReaders, {
    onNone: () => Readers.$is("AllActiveMembers")(audienceReaders) || !audienceSealed,
    onSome: (gateMemberIds) =>
      Readers.$match(audienceReaders, {
        AllActiveMembers: () => false,
        Members: ({ memberIds }) =>
          HashSet.size(memberIds) > 0 && HashSet.isSubset(memberIds, gateMemberIds),
      }),
  });

const circleIdOf = (gate: StoryGate) => {
  const parsed = parseStoryGate(gate);

  return ParsedStoryGate.$is("Circle")(parsed) ? Option.some(parsed.teamId) : Option.none<string>();
};

export const circleSealed = Effect.fn("stories.access.circleSealed")(function* ({
  organizationId,
  teamId,
}: CircleSealedOptions) {
  const db = yield* PrismaService;

  const circle = yield* db.team.findFirst({
    where: { id: teamId, orgId: organizationId },
    select: {
      external: true,
      connectPeer: { select: { status: true } },
      chatImportGroups: { where: IMPORTED_SHARED_CHANNEL_GROUP, select: { id: true }, take: 1 },
    },
  });

  return Option.match(Option.fromNullable(circle), {
    onNone: () => true,
    onSome: ({ external, connectPeer, chatImportGroups }) =>
      external ||
      Array.isNonEmptyReadonlyArray(chatImportGroups) ||
      Option.exists(Option.fromNullable(connectPeer), ({ status }) =>
        Array.some(CONNECT_RECEIVING_PEER_STATUSES, (receiving) => receiving === status),
      ),
  });
});

export const filterCovered = Effect.fn("stories.access.filterCovered")(function* ({
  organizationId,
  audience,
  gates,
}: FilterCoveredOptions) {
  const gated = Array.dedupe(Array.getSomes(gates));
  const audienceCircleId = StoryAudience.$match(audience, {
    Workspace: () => Option.none<string>(),
    Gated: ({ gate }) => circleIdOf(gate),
  });

  const audienceReaders = yield* readersOfAudience({ organizationId, audience });
  const audienceSealed = yield* Option.match(audienceCircleId, {
    onNone: () => Effect.succeed(false),
    onSome: (teamId) => circleSealed({ organizationId, teamId }),
  });
  const ungatedCircleIds = yield* loadUngatedCircleIds({
    organizationId,
    teamIds: Array.flatMap(gated, (gate) => Option.toArray(circleIdOf(gate))),
  });
  const coveringCircleIds = yield* Effect.transposeMapOption(audienceCircleId, (circleId) =>
    Effect.map(loadCircleAudience({ circleId, orgId: organizationId }), HashSet.fromIterable),
  );

  const ungatedNow = (gate: StoryGate) =>
    Option.exists(circleIdOf(gate), (teamId) => HashSet.has(ungatedCircleIds, teamId));
  const circleAudienceDecides = (gate: StoryGate) =>
    Option.isSome(coveringCircleIds) && Option.isSome(circleIdOf(gate)) && !ungatedNow(gate);
  const readerGates = Readers.$is("AllActiveMembers")(audienceReaders)
    ? []
    : Array.filter(gated, (gate) => !(ungatedNow(gate) || circleAudienceDecides(gate)));

  const gateReaders = yield* readersOfGates({ organizationId, gates: readerGates });

  const audienceHasReaders = Readers.$match(audienceReaders, {
    AllActiveMembers: () => true,
    Members: ({ memberIds }) => HashSet.size(memberIds) > 0,
  });
  const coveredByCircleAudience = (teamId: string) =>
    audienceHasReaders &&
    Option.exists(coveringCircleIds, (covering) => HashSet.has(covering, teamId));
  const gateReadersOf = (gate: StoryGate) =>
    pipe(
      gate,
      Option.liftPredicate((key: StoryGate) => !ungatedNow(key)),
      Option.map((key) =>
        Option.getOrElse(HashMap.get(gateReaders, key), () => HashSet.empty<string>()),
      ),
    );
  const coveredGate = (gate: StoryGate) =>
    circleAudienceDecides(gate)
      ? Option.exists(circleIdOf(gate), coveredByCircleAudience)
      : covers({ audienceReaders, audienceSealed, gateReaders: gateReadersOf(gate) });

  return Array.filter(gates, (gate) =>
    Option.match(gate, {
      onNone: () => covers({ audienceReaders, audienceSealed, gateReaders: Option.none() }),
      onSome: coveredGate,
    }),
  );
});

export const coversGate = Effect.fn("stories.access.coversGate")(
  ({ organizationId, audience, gate }: CoversGateOptions) =>
    Effect.map(
      filterCovered({ organizationId, audience, gates: [gate] }),
      Array.isNonEmptyReadonlyArray,
    ),
);
