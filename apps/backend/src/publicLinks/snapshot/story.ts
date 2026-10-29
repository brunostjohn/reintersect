import type { StoredStoryPayload } from "@reintersect/background-jobs";
import type { Prisma, PublicLink } from "@reintersect/database/generatedClient";
import type { PurgeEvidenceRef } from "@reintersect/story-doc";
import { audienceOf } from "@reintersect/background-jobs/stories/access";
import { PrismaService } from "@reintersect/database";
import {
  PublicLinkNotShareableError,
  type PublicLinkNotShareableReason,
  PublicLinkUnavailableError,
} from "@reintersect/effect/errors";
import { type StoryCitationRef, StoryCitationRefsSchema } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, Schema } from "effect";
import { DbError } from "#errors/index";
import { StoryPassages } from "#mutations/server/stories/passages";
import { pruneStoredStory } from "#publicLinks/readStory";
import { loadStoryLiveness } from "#publicLinks/storyLiveRefs";
import { freezeStoryAgentRuns } from "./storyAgentRuns";
import { cleanStoryProse, storyBlocks } from "./storyBlocks";
import { storyQuoteSources } from "./storyClean";
import { storyOrigins, storyUnits } from "./storyFreeze";
import { freezeStoryLists } from "./storyLists";
import { loadStoryBodyFiles, mergeStoryResources } from "./storyMedia";
import { loadStoryPeople } from "./storyPeople";
import { loadStoryQuoteFacts } from "./storyQuoteFacts";
import { freezeStoryRuns, loadStoryRunRows, storyRunContents } from "./storyRuns";
import { FrozenStoryUnit } from "./types";
import { publicCdnPrefix } from "./viewContext";

const STORY_SNAPSHOT_SELECT = {
  id: true,
  audienceKind: true,
  audienceTeamId: true,
  audiencePairAId: true,
  audiencePairBId: true,
  audienceAgentConversationId: true,
  audienceMemberId: true,
  emoji: true,
  title: true,
  phase: true,
  whereStands: true,
  whereStandsSources: true,
  participantMemberIds: true,
  dismissedAt: true,
  mergedIntoStoryId: true,
  archivedAt: true,
  state: { select: { docRevision: true } },
  organization: { select: { name: true } },
} satisfies Prisma.StorySelect;

const CITATION_EVIDENCE_KINDS = {
  message: "chatMessage",
  reply: "chatMessage",
  chatMessage: "chatMessage",
  dmMessage: "dmMessage",
  decision: "decision",
  call: "call",
  agentMessage: "agentMessage",
  conversation: "conversation",
  codingSession: "codingSession",
} as const satisfies Record<StoryCitationRef["kind"], PurgeEvidenceRef["kind"]>;

const notShareable = (reason: PublicLinkNotShareableReason) =>
  new PublicLinkNotShareableError({ reason });

const whereStandsCites = (sources: unknown) =>
  Option.match(Schema.decodeUnknownOption(StoryCitationRefsSchema)(sources), {
    onNone: () => Array.empty<PurgeEvidenceRef>(),
    onSome: (refs) =>
      Array.filterMap(refs, ({ kind, id }) =>
        Option.map(
          Option.liftPredicate(id, (present) => present.length > 0),
          (present) => ({
            kind: CITATION_EVIDENCE_KINDS[kind],
            id: present,
          }),
        ),
      ),
  });

export interface BuildStorySnapshotOptions {
  readonly link: Pick<PublicLink, "organizationId" | "storyId">;
  readonly token: string;
}

export const buildStorySnapshot = Effect.fn("publicLinks.snapshot.story")(function* ({
  link,
  token,
}: BuildStorySnapshotOptions) {
  const db = yield* PrismaService;
  const passages = yield* StoryPassages;

  const { organizationId } = link;
  const storyId = yield* Option.fromNullable(link.storyId).pipe(
    Effect.orElseFail(() => notShareable("no_story")),
  );
  const story = yield* db.story
    .findFirst({ where: { id: storyId, organizationId }, select: STORY_SNAPSHOT_SELECT })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared story" })),
      Effect.flatMap(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(notShareable("no_story"))),
    );

  if (story.dismissedAt !== null || story.mergedIntoStoryId !== null || story.archivedAt !== null)
    return yield* notShareable("story_closed");

  if (story.audienceKind === "pair") return yield* notShareable("pair_story");

  const read = yield* passages.ungatedStory(storyId).pipe(
    Effect.tapErrorTag("StoryPassagesUnavailableError", () =>
      Effect.logWarning("Couldn't read a story to share it", { storyId }),
    ),
    Effect.catchTag("StoryPassagesUnavailableError", () =>
      Effect.fail(new PublicLinkUnavailableError()),
    ),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(notShareable("no_story")),
        onSome: Effect.succeed,
      }),
    ),
  );
  const { title, units } = storyUnits({
    read,
    fallbackTitle: { emoji: story.emoji, text: story.title },
  });
  const apollo = yield* publicCdnPrefix;
  const authors = { apollo, workspaceName: story.organization.name };
  const audience = audienceOf(story);
  const runs = Array.filter(units, FrozenStoryUnit.$is("Run"));

  const runRows = yield* loadStoryRunRows({ organizationId, runs });
  const facts = yield* loadStoryQuoteFacts({
    organizationId,
    authors,
    sources: storyQuoteSources([
      ...Array.map(Array.filter(units, FrozenStoryUnit.$is("Prose")), ({ node }) => node),
      ...storyRunContents(runRows),
    ]),
  });
  const origins = storyOrigins(read);
  const prose = cleanStoryProse({
    units,
    context: { machine: false, deletable: false, origins, facts },
  });

  const { agentRuns, lists, people, bodyFiles } = yield* Effect.all(
    {
      agentRuns: freezeStoryAgentRuns({
        organizationId,
        token,
        runs: Array.filter(units, FrozenStoryUnit.$is("AgentRun")),
      }),
      lists: freezeStoryLists({
        scope: { storyId, organizationId, audience },
        kinds: Array.map(Array.filter(units, FrozenStoryUnit.$is("Live")), ({ kind }) => kind),
      }),
      people: loadStoryPeople({
        organizationId,
        memberIds: story.participantMemberIds,
        context: authors,
      }),
      bodyFiles: loadStoryBodyFiles({
        organizationId,
        token,
        fileIds: Array.flatMap([...HashMap.values(prose)], ({ fileIds }) => fileIds),
      }),
    },
    { concurrency: 4 },
  );
  const frozenRuns = freezeStoryRuns({ runs, loaded: runRows, token, authors, facts });

  const stored = {
    masthead: {
      emoji: title.emoji,
      title: title.text,
      phase: story.phase,
      whereStands: story.whereStands,
      people,
    },
    blocks: storyBlocks({
      units,
      prose,
      runs: frozenRuns.runs,
      agentRuns: Array.map(agentRuns, ({ block }) => block),
      lists,
      origins,
      teamId: story.audienceTeamId,
    }),
    resources: mergeStoryResources([
      bodyFiles,
      frozenRuns.resources,
      ...Array.map(agentRuns, ({ resources }) => resources),
    ]),
    mastheadCites: whereStandsCites(story.whereStandsSources),
  } satisfies StoredStoryPayload;
  const liveness = yield* loadStoryLiveness({ payload: stored, organizationId, audience });
  const payload = pruneStoredStory(stored, liveness);

  yield* Effect.annotateCurrentSpan({
    "publicLink.story.id": storyId,
    "publicLink.story.blocks": payload.blocks.length,
    "publicLink.story.files": Object.keys(payload.resources.files).length,
  });

  return { payload, docRevision: story.state?.docRevision ?? 0, title: title.text };
});
