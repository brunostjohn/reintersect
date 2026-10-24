import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { PrismaService } from "@reintersect/database";
import { InvocationStatus } from "@reintersect/effect/ai";
import {
  CIRCLE_WATCH_CAP,
  WATCH_DESCRIPTION_MAX,
  WATCH_TERMS_MAX,
  WATCH_TOPIC_MAX,
  WORKSPACE_WATCH_CAP,
} from "@reintersect/effect/schema";
import { AnalyticsService } from "@reintersect/effect/services";
import { Array, Clock, Effect, Either, identity, Option, pipe, Schema } from "effect";
import { ToolExecutionFailedError, withSafeToolFailure } from "#ai/tools/lib";
import { CircleAgentWriteLedger } from "#circleAgent/ledgerTypes";
import { watchedCircleWhere } from "./audience";
import { WATCH_FAILED_MESSAGE, WATCH_LIMIT_MESSAGE } from "./scheduleMessages";
import { ledgerWrite, notepadSession, refused } from "./toolFlow";
import { CircleAgentNotepadTurn } from "./types";

export const WATCHED_CIRCLES_MAX = 200;

const WATCH_TERM_MAX = 80;

const TERM_DESCRIPTION = `One word or short phrase people would use, at most ${WATCH_TERM_MAX} characters.`;

export const CIRCLE_WATCH_CAP_MESSAGE = `This circle already has ${CIRCLE_WATCH_CAP} watches. Stop one with CancelWatch before setting up another.`;

export const WORKSPACE_WATCH_CAP_MESSAGE = `The workspace already has ${WORKSPACE_WATCH_CAP} watches, the most it can keep, so nothing was set up. Say so in your reply.`;

const boundedText = (maxLength: number) =>
  Schema.Trim.pipe(Schema.minLength(1), Schema.maxLength(maxLength));

export const CreateWatch = Tool.make("CreateWatch", {
  description:
    "Set up a watch: keep an eye on the public circles in this workspace for a topic, and come back to this circle when it comes up. Use it only when the person asking wants to hear when something gets discussed. Your reply must say what you're watching for. People in the circle can see and stop it. Watches already set up here are listed in your notepad with their ids.",
  parameters: {
    topic: Schema.propertySignature(boundedText(WATCH_TOPIC_MAX)).annotations({
      description: `A short name for what to watch, at most ${WATCH_TOPIC_MAX} characters, such as Pricing page redesign.`,
    }),
    description: Schema.propertySignature(boundedText(WATCH_DESCRIPTION_MAX)).annotations({
      description: `What counts as a match, in plain sentences of at most ${WATCH_DESCRIPTION_MAX} characters, so a real match can be told apart from a passing mention.`,
    }),
    terms: Schema.propertySignature(
      Schema.Array(
        boundedText(WATCH_TERM_MAX).annotations({
          description: TERM_DESCRIPTION,
          jsonSchema: { type: "string", description: TERM_DESCRIPTION },
        }),
      ).pipe(Schema.minItems(1), Schema.maxItems(WATCH_TERMS_MAX)),
    ).annotations({
      description: `1 to ${WATCH_TERMS_MAX} words or short phrases people would use when they talk about it, such as pricing page and plans table.`,
    }),
  },
  success: Schema.Struct({
    watching: Schema.Literal(true).annotations({ description: "The watch is set up." }),
    watchId: Schema.String.annotations({ description: "The new watch's id." }),
    circleCount: Schema.Number.annotations({
      description: "How many public circles the watch covers.",
    }),
  }),
  failure: ToolExecutionFailedError,
  dependencies: [PrismaService, AnalyticsService, CircleAgentNotepadTurn, CircleAgentWriteLedger],
})
  .annotate(Tool.Title, "Set up a watch")
  .annotate(InvocationStatus, { invoking: "Setting up a watch", invoked: "Set up a watch" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false);

type CreateWatchParams = Tool.Parameters<typeof CreateWatch>;

const checkCreateWatch = Effect.gen(function* () {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;

  const inCircle = yield* db.circleAgentWatch.count({ where: { teamId: turn.circleId } });
  const inWorkspace = yield* db.circleAgentWatch.count({
    where: { organizationId: turn.organizationId },
  });
  const cap = Array.head(
    Array.getSomes([
      Option.liftPredicate(CIRCLE_WATCH_CAP_MESSAGE, () => inCircle >= CIRCLE_WATCH_CAP),
      Option.liftPredicate(WORKSPACE_WATCH_CAP_MESSAGE, () => inWorkspace >= WORKSPACE_WATCH_CAP),
    ]),
  );

  if (Option.isSome(cap)) return Either.left(cap.value);

  const circleCount = yield* db.team.count({
    where: watchedCircleWhere(turn.organizationId),
    take: WATCHED_CIRCLES_MAX,
  });

  return Either.right(circleCount);
});

interface WriteWatchOptions {
  readonly params: CreateWatchParams;
  readonly now: number;
}

const writeWatch = Effect.fn("circleAgent.notepad.writeWatch")(function* ({
  params,
  now,
}: WriteWatchOptions) {
  const db = yield* PrismaService;
  const turn = yield* CircleAgentNotepadTurn;
  const analytics = yield* AnalyticsService;

  const terms = pipe(
    params.terms,
    Array.dedupeWith((left, right) => left.toLowerCase() === right.toLowerCase()),
  );
  const watch = yield* db.circleAgentWatch.create({
    data: {
      organizationId: turn.organizationId,
      teamId: turn.circleId,
      topic: params.topic,
      description: params.description,
      terms,
      createdByMemberId: Option.getOrNull(Option.map(turn.asker, ({ memberId }) => memberId)),
      sourceTurnId: turn.turnId,
      sourcePostId: Option.getOrNull(turn.postId),
      createdAt: new Date(now),
    },
    select: { id: true },
  });

  yield* notepadSession(analytics, turn).capture("circle_agent_watch_created", {
    term_count: Array.length(terms),
    $insert_id: `circle-agent-watch-created-${watch.id}`,
  });

  return watch.id;
});

export const CreateWatchLive = Effect.fn("circleAgent.CreateWatchLive")(function* (
  params: CreateWatchParams,
): EffectToolFn<typeof CreateWatch> {
  const now = yield* Clock.currentTimeMillis;

  const checked = yield* withSafeToolFailure(checkCreateWatch);

  if (Either.isLeft(checked)) return yield* refused(checked.left);

  const watchId = yield* ledgerWrite({
    kind: "watch",
    toolName: CreateWatch.name,
    limitMessage: WATCH_LIMIT_MESSAGE,
    failedMessage: WATCH_FAILED_MESSAGE,
    write: writeWatch({ params, now }),
    targetRef: identity,
  });

  return { watching: true as const, watchId, circleCount: checked.right };
});
