import type { ShowcaseMember, ShowcaseTeam } from "./circleAgentShowcaseWrites.ts";
import { BunRuntime } from "@effect/platform-bun";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { createUlid, decodeUlidTime, isUlid } from "@reintersect/database/ulid";
import { conversationPath } from "@reintersect/effect/schema";
import { LivePrismaLayer, RedisClientService } from "@reintersect/effect/services";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { postClientMutators } from "@reintersect/zero/mutations";
import { ServerZero, ServerZeroDatabaseLive } from "@reintersect/zero/server";
import { Array, Clock, Console, Duration, Effect, Layer, Option, Schema } from "effect";
import { ensureAgentActor } from "#circleAgent/actor";
import { CircleAgentSchedulerLive } from "#circleAgent/scheduler";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { SHOWCASE_BODY, SHOWCASE_TITLE } from "./circleAgentShowcaseDocuments.ts";
import { seedActions, seedAnswers, seedDecisions, seedRuns } from "./circleAgentShowcaseScenes.ts";

const CIRCLE_SLUG = "frens";
const OWNER_EMAIL = "brunost.john@icloud.com";
const PREFERRED_SECOND_EMAIL = "austin@reintersect.com";
const STEP_COUNT = 24;
const STEP_MS = Duration.toMillis(Duration.minutes(3));
const MIN_STEP_MS = Duration.toMillis(Duration.seconds(1));

class ShowcaseCircleNotFoundError extends Schema.TaggedError<ShowcaseCircleNotFoundError>()(
  "ShowcaseCircleNotFoundError",
  { slug: Schema.String, ownerEmail: Schema.String },
) {}

class ShowcaseMemberNotFoundError extends Schema.TaggedError<ShowcaseMemberNotFoundError>()(
  "ShowcaseMemberNotFoundError",
  { teamId: Schema.String, role: Schema.Literal("owner", "second") },
) {}

interface TeamMemberRow {
  readonly member: {
    readonly id: string;
    readonly userId: string;
    readonly organizationId: string;
    readonly user: { readonly name: string; readonly email: string };
  };
}

const toShowcaseMember = ({ member }: TeamMemberRow): ShowcaseMember => ({
  ctx: { memberId: member.id, userId: member.userId, orgId: member.organizationId },
  reply: { id: member.id, name: member.user.name },
  email: member.user.email,
});

const resolveCast = Effect.gen(function* () {
  const db = yield* PrismaService;

  const found = yield* db.team.findFirst({
    where: {
      slug: CIRCLE_SLUG,
      teamMembers: { some: { disabled: false, member: { user: { email: OWNER_EMAIL } } } },
    },
    select: { id: true, name: true, slug: true, ...teamHeadSelect },
  });
  const team = yield* Option.match(Option.fromNullable(found), {
    onNone: () =>
      Effect.fail(new ShowcaseCircleNotFoundError({ slug: CIRCLE_SLUG, ownerEmail: OWNER_EMAIL })),
    onSome: (row) =>
      Effect.succeed({
        id: row.id,
        name: row.name,
        slug: row.slug,
        latestActivityId: teamHead(row).latestActivityId,
      }),
  });
  const rows = yield* db.teamMember.findMany({
    where: { teamId: team.id, disabled: false, member: { deactivated: false } },
    select: {
      member: {
        select: {
          id: true,
          userId: true,
          organizationId: true,
          user: { select: { name: true, email: true } },
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });
  const members = Array.map(rows, toShowcaseMember);
  const others = Array.filter(members, ({ email }) => email !== OWNER_EMAIL);
  const owner = yield* Option.match(
    Array.findFirst(members, ({ email }) => email === OWNER_EMAIL),
    {
      onNone: () =>
        Effect.fail(new ShowcaseMemberNotFoundError({ teamId: team.id, role: "owner" })),
      onSome: Effect.succeed,
    },
  );
  const second = yield* Option.match(
    Option.orElse(
      Array.findFirst(others, ({ email }) => email === PREFERRED_SECOND_EMAIL),
      () => Array.head(others),
    ),
    {
      onNone: () =>
        Effect.fail(new ShowcaseMemberNotFoundError({ teamId: team.id, role: "second" })),
      onSome: Effect.succeed,
    },
  );

  return { team, owner, second };
});

interface RemoveShowcasesOptions {
  readonly team: ShowcaseTeam;
  readonly owner: ShowcaseMember;
}

const removePreviousShowcases = Effect.fn("circleAgentShowcase.removePrevious")(function* ({
  team,
  owner,
}: RemoveShowcasesOptions) {
  const db = yield* PrismaService;
  const zero = yield* ServerZero;

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { teamId: team.id, authorId: owner.ctx.memberId },
    select: { id: true, title: true },
  });
  const showcases = Array.filter(posts, ({ title }) => proseText(title) === SHOWCASE_TITLE);

  yield* Effect.forEach(
    showcases,
    ({ id }) =>
      db.memberAgentConversation.deleteMany({ where: { initiatedFromPostId: id } }).pipe(
        Effect.zipRight(
          zero.runMutator(postClientMutators.delete, {
            args: { postId: id, teamSlug: team.slug },
            ctx: owner.ctx,
          }),
        ),
      ),
    { discard: true },
  );

  return showcases.length;
});

const timelineFor = (latestActivityId: string | null, now: number) => {
  const afterLatest = Option.fromNullable(latestActivityId).pipe(
    Option.filter(isUlid),
    Option.map((id) => decodeUlidTime(id) + MIN_STEP_MS),
  );
  const start = Math.max(now - STEP_COUNT * STEP_MS, ...Option.toArray(afterLatest));
  const gap = Math.max(MIN_STEP_MS, Math.floor((now - start) / STEP_COUNT));

  return (slot: number) => start + Math.floor(slot * gap);
};

const showcase = Effect.gen(function* () {
  const zero = yield* ServerZero;

  const { team, owner, second } = yield* resolveCast;
  const removed = yield* removePreviousShowcases({ team, owner });

  yield* Console.log(`Removed ${removed} earlier showcase conversation(s)`);
  yield* ensureAgentActor;

  const now = yield* Clock.currentTimeMillis;
  const at = timelineFor(team.latestActivityId, now);
  const postId = createId();
  const title = yield* validateTiptapDocument({
    type: "title",
    document: textDocument(SHOWCASE_TITLE),
  });
  const content = yield* validateTiptapDocument({
    type: "posts",
    document: textDocument(SHOWCASE_BODY),
  });

  yield* zero.runMutator(postClientMutators.create, {
    args: {
      id: postId,
      teamSlug: team.slug,
      title,
      content,
      createdAt: at(0),
      eventId: createUlid(at(0)),
    },
    ctx: owner.ctx,
  });

  const scene = { postId, team, owner, second, at };
  const billingThreadId = yield* seedAnswers(scene);

  yield* seedRuns(scene);
  yield* seedDecisions(scene);
  yield* seedActions(scene, billingThreadId);
  yield* Console.log(conversationPath({ teamSlug: team.slug, postId }));
});

const PrismaLive = PrismaService.Default.pipe(Layer.provide(LivePrismaLayer));

const ShowcaseLive = Layer.mergeAll(
  PrismaLive,
  ServerZero.Default.pipe(Layer.provide(ServerZeroDatabaseLive)),
  RedisClientService.Default,
  CircleAgentSchedulerLive.pipe(
    Layer.provide(Layer.mergeAll(BackgroundJobs.Default, RedisClientService.Default)),
  ),
);

showcase.pipe(Effect.provide(ShowcaseLive), Effect.scoped, BunRuntime.runMain);
