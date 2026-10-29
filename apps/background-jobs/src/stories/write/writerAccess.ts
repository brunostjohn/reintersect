import type { MemoryScope } from "@reintersect/agent-memory";
import type { StoryReader } from "#stories/write/loopTypes";
import type { StoryMemoryScopes } from "#stories/write/memory";
import type { StoryEvidenceEntry } from "#stories/write/types";
import { type Prisma, PrismaService } from "@reintersect/database";
import { circleAgentReader } from "@reintersect/database/circleAgent";
import {
  ParsedStoryGate,
  parseStoryGate,
  StoryAudience,
  type StoryGate,
} from "@reintersect/effect/schema";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { publicCircleMemoryScopes, publicCirclesWithMemory } from "#memory/publicCircleScopes";
import { circleSealed } from "#stories/access/covers";
import { loadUngatedCircleIds } from "#stories/access/gateOf";
import { audienceOf } from "#stories/assign/candidates";
import { StoryPassStoryNotFoundError } from "#stories/write/passes";
import { storyPassGates } from "#stories/write/simulate";
import { StoryPass } from "#stories/write/types";

export const STORY_AUDIENCE_SELECT = {
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
} satisfies Prisma.StorySelect;

const PRIVATE_GATE_KINDS: ReadonlyArray<ParsedStoryGate["_tag"]> = ["Pair", "AgentChat", "Member"];

export interface StoryWriterAccessOptions {
  readonly organizationId: string;
  readonly audience: StoryAudience;
  readonly pass: StoryPass;
  readonly circleSealed: boolean;
}

const audienceCircleId = (audience: StoryAudience) =>
  StoryAudience.$match(audience, {
    Workspace: () => Option.none<string>(),
    Gated: ({ gate }) => {
      const parsed = parseStoryGate(gate);

      return ParsedStoryGate.$is("Circle")(parsed) ? Option.some(parsed.teamId) : Option.none();
    },
  });

const audienceReader = ({
  organizationId,
  audience,
  circleSealed: sealed,
}: Omit<StoryWriterAccessOptions, "pass">) =>
  StoryAudience.$is("Workspace")(audience)
    ? Option.some<StoryReader>(circleAgentReader({ orgId: organizationId }))
    : Option.map(
        Option.filter(audienceCircleId(audience), () => !sealed),
        (grantCircleId): StoryReader => circleAgentReader({ orgId: organizationId, grantCircleId }),
      );

export const storyWriterAccess = (options: StoryWriterAccessOptions) => {
  const { audience, pass } = options;
  const reader = StoryPass.$is("Audience")(pass)
    ? audienceReader(options)
    : Option.none<StoryReader>();
  const writesFor = Array.match(storyPassGates(pass), {
    onEmpty: () =>
      StoryAudience.$match(audience, {
        Workspace: () => Array.empty<StoryGate>(),
        Gated: ({ gate }) => [gate],
      }),
    onNonEmpty: (gates) => gates,
  });

  return {
    reader,
    privacy: Array.some(writesFor, (gate) =>
      Array.contains(PRIVATE_GATE_KINDS, parseStoryGate(gate)._tag),
    ),
  };
};

export const evidenceNeedsPrivacy = (entries: Iterable<Pick<StoryEvidenceEntry, "gate">>) =>
  Array.some(Array.fromIterable(entries), ({ gate }) => gate !== null);

export const readerMemoryScopes = ({
  orgId,
  grantCircleId,
}: StoryReader): ReadonlyArray<MemoryScope> => [
  ...Option.toArray(
    Option.map(
      Option.fromNullable(grantCircleId),
      (teamId): MemoryScope => ({ kind: "circle", organizationId: orgId, teamId }),
    ),
  ),
  { kind: "workspace", organizationId: orgId },
];

export const loadWorkspaceCircleGrants = Effect.fn("stories.write.workspaceCircleGrants")(
  function* (organizationId: string) {
    const db = yield* PrismaService;

    const candidates = yield* db.team.findMany({
      where: {
        orgId: organizationId,
        visibility: "public",
        external: false,
        kind: { not: "chat" },
      },
      select: { id: true },
    });
    const ungated = yield* loadUngatedCircleIds({
      organizationId,
      teamIds: Array.map(candidates, ({ id }) => id),
    });

    return Array.sort(HashSet.toValues(ungated), Order.string);
  },
);

const workspaceReader = Effect.fn("stories.write.workspaceReader")(function* (
  organizationId: string,
) {
  const grantCircleIds = yield* loadWorkspaceCircleGrants(organizationId);

  return circleAgentReader({ orgId: organizationId, grantCircleIds }) satisfies StoryReader;
});

export const loadWorkspaceMemoryScopes = Effect.fn("stories.write.workspaceMemoryScopes")(
  function* (organizationId: string) {
    const publicScopes = yield* publicCirclesWithMemory({ organizationId });
    const ungated = yield* loadUngatedCircleIds({
      organizationId,
      teamIds: Array.map(publicScopes, ({ teamId }) => teamId),
    });

    return Array.filter(publicScopes, ({ teamId }) => HashSet.has(ungated, teamId));
  },
);

export interface LoadStoryWriterAccessOptions {
  readonly organizationId: string;
  readonly storyId: string;
  readonly pass: StoryPass;
}

export const loadStoryWriterAccess = Effect.fn("stories.write.access")(function* ({
  organizationId,
  storyId,
  pass,
}: LoadStoryWriterAccessOptions) {
  const db = yield* PrismaService;

  const story = yield* db.story
    .findFirst({ where: { id: storyId, organizationId }, select: STORY_AUDIENCE_SELECT })
    .pipe(
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () =>
        Effect.fail(new StoryPassStoryNotFoundError({ storyId })),
      ),
    );
  const audience = yield* Option.match(audienceOf(story), {
    onNone: () => Effect.dieMessage(`Story ${storyId} has an audience kind without its id`),
    onSome: Effect.succeed,
  });
  const circleId = audienceCircleId(audience);
  const sealed = yield* Option.match(circleId, {
    onNone: () => Effect.succeed(false),
    onSome: (teamId) => circleSealed({ organizationId, teamId }),
  });
  const access = storyWriterAccess({ organizationId, audience, pass, circleSealed: sealed });
  const reader = yield* Effect.transposeMapOption(access.reader, (base) =>
    Effect.if(StoryAudience.$is("Workspace")(audience), {
      onTrue: () => workspaceReader(organizationId),
      onFalse: () => Effect.succeed(base),
    }),
  );
  const memoryScopes = yield* Effect.transposeMapOption(reader, (active) =>
    Effect.gen(function* () {
      const publicScopes: ReadonlyArray<MemoryScope> = yield* Option.match(
        Option.fromNullable(active.grantCircleId),
        {
          onNone: () => loadWorkspaceMemoryScopes(organizationId),
          onSome: (grantCircleId) =>
            publicCircleMemoryScopes({ organizationId, circleId: grantCircleId, connected: false }),
        },
      );

      return { own: readerMemoryScopes(active), public: publicScopes } satisfies StoryMemoryScopes;
    }),
  );

  yield* Effect.annotateCurrentSpan({
    "story.id": storyId,
    "stories.write.pass": pass._tag,
    "stories.write.read_tools": Option.isSome(reader),
    "stories.write.granted_circles": Option.match(reader, {
      onNone: () => 0,
      onSome: ({ grantCircleIds }) => grantCircleIds?.length ?? 0,
    }),
    "stories.write.privacy": access.privacy,
  });

  return { ...access, reader, memoryScopes };
});
