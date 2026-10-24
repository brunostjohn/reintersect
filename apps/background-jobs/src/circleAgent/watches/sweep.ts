import type { SweptWatch, WatchCandidate } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { CIRCLE_AGENT_FLAG } from "@reintersect/effect/schema";
import {
  Array,
  Cause,
  Clock,
  Effect,
  Exit,
  type HashMap,
  HashSet,
  Option,
  Order,
  pipe,
} from "effect";
import { circleAgentProactiveEnabled, jevCallAllowed } from "#circleChat/proactive/spend";
import { BackgroundJobs } from "#exports/services/backgroundJobs";
import { scanKeyset } from "#lib/jobs/keysetScan";
import { evaluateOrganizationFlag } from "#memory/flag";
import { selectWatchCandidates } from "./candidates.ts";
import { WATCH_FIRE_JOB_OPTIONS, WATCH_ORG_CONCURRENCY, WATCH_ORG_PAGE_SIZE } from "./config.ts";
import { loadLivePosts, loadPriorHits, loadSeenHits, saveWatchHit } from "./hits.ts";
import { judgeWatchConversation } from "./jev.ts";
import { loadWatchScope } from "./scope.ts";
import { searchWatches } from "./search.ts";
import { loadWatchConversation, watchJevState } from "./state.ts";

interface JudgeCandidateOptions {
  readonly organizationId: string;
  readonly watch: SweptWatch;
  readonly candidate: WatchCandidate;
  readonly now: number;
}

const judgeCandidate = Effect.fn("circleAgent.watches.judgeCandidate")(function* ({
  organizationId,
  watch,
  candidate,
  now,
}: JudgeCandidateOptions) {
  const conversation = yield* loadWatchConversation(candidate.postId);
  const judgement = yield* judgeWatchConversation({
    organizationId,
    state: watchJevState({ watch, conversation }),
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_post_id": candidate.postId,
    "circle_agent.watch_verdict": judgement.verdict,
  });

  return yield* saveWatchHit({ candidate, judgement, now });
});

interface WatchHitRef {
  readonly watchId: string;
}

interface SweepWatchOptions {
  readonly organizationId: string;
  readonly watch: SweptWatch;
  readonly searched: ReadonlyArray<WatchCandidate>;
  readonly retries: ReadonlyArray<WatchCandidate>;
  readonly unfired: ReadonlyArray<WatchHitRef & { readonly id: string }>;
  readonly seen: ReadonlyArray<WatchHitRef & { readonly postId: string }>;
  readonly livePosts: HashMap.HashMap<string, string>;
  readonly audience: HashSet.HashSet<string>;
  readonly sweepTick: number;
  readonly now: number;
}

const sweepWatch = Effect.fn("circleAgent.watches.sweepWatch")(function* ({
  organizationId,
  watch,
  searched,
  retries,
  unfired,
  seen,
  livePosts,
  audience,
  sweepTick,
  now,
}: SweepWatchOptions) {
  const schedule = yield* BackgroundJobs;

  const ofWatch = <A extends WatchHitRef>(rows: ReadonlyArray<A>) =>
    Array.filter(rows, ({ watchId }) => watchId === watch.id);
  const selection = selectWatchCandidates({
    searched: ofWatch(searched),
    retries: ofWatch(retries),
    alreadyHit: HashSet.fromIterable(Array.map(ofWatch(seen), ({ postId }) => postId)),
    livePosts,
    audience,
  });
  const judged = yield* Effect.forEach(selection.asked, (candidate) =>
    judgeCandidate({ organizationId, watch, candidate, now }),
  );
  const hitIds = pipe(
    Array.filterMap(judged, ({ id, verdict }) =>
      Option.liftPredicate(id, () => verdict === "match"),
    ),
    Array.appendAll(Array.map(ofWatch(unfired), ({ id }) => id)),
    Array.dedupe,
    Array.sort(Order.string),
  );

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_id": watch.id,
    "circle_agent.watch_asked": selection.asked.length,
    "circle_agent.watch_outside_audience": selection.outsideAudience,
    "circle_agent.watch_over_cap": selection.overCap,
    "circle_agent.watch_gone": selection.gone,
    "circle_agent.watch_fired_hits": hitIds.length,
  });

  yield* schedule("circle-agent-watch-fire", {
    payload: { watchId: watch.id, hitIds },
    idempotencyKey: `${watch.id}-${sweepTick}`,
    ...WATCH_FIRE_JOB_OPTIONS,
  }).pipe(Effect.when(() => Array.isNonEmptyReadonlyArray(hitIds)));

  return selection.asked.length;
});

const watchesOpen = Effect.fn("circleAgent.watches.open")(function* (organizationId: string) {
  const agentOn = yield* evaluateOrganizationFlag({ flag: CIRCLE_AGENT_FLAG, organizationId });

  if (!agentOn) return false;

  return yield* jevCallAllowed(organizationId);
});

interface SweepWatchOrganizationOptions {
  readonly organizationId: string;
  readonly now: number;
}

const sweepWatchOrganization = Effect.fn("circleAgent.watches.sweepOrganization")(function* ({
  organizationId,
  now,
}: SweepWatchOrganizationOptions) {
  const db = yield* PrismaService;

  const open = yield* watchesOpen(organizationId);

  yield* Effect.annotateCurrentSpan({ "circle_agent.watch_org_open": open });

  if (!open) return;

  const scope = yield* loadWatchScope({ organizationId, now });
  const watchIds = Array.map(scope.watches, ({ id }) => id);
  const searched = yield* searchWatches({ organizationId, plans: scope.plans });
  const { retries, unfired } = yield* loadPriorHits({ watchIds, now });
  const searchedPostIds = Array.dedupe(Array.map(searched, ({ postId }) => postId));
  const seen = yield* loadSeenHits({ watchIds, postIds: searchedPostIds });
  const livePosts = yield* loadLivePosts({
    postIds: Array.dedupe(
      Array.appendAll(
        searchedPostIds,
        Array.map(retries, (hit) => hit.postId),
      ),
    ),
    circleIds: scope.watchedIds,
  });
  const asked = yield* Effect.forEach(scope.watches, (watch) =>
    sweepWatch({
      organizationId,
      watch,
      searched,
      retries,
      unfired,
      seen,
      livePosts,
      audience: scope.audienceOf(watch.teamId),
      sweepTick: scope.windowEnd,
      now,
    }),
  );

  yield* db.circleAgentWatchSweep.upsert({
    where: { organizationId },
    create: { organizationId, checkedThroughAt: new Date(scope.windowEnd) },
    update: { checkedThroughAt: new Date(scope.windowEnd) },
  });

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_org_id": organizationId,
    "circle_agent.watch_org_asked": Array.reduce(asked, 0, (total, count) => total + count),
  });
});

export const sweepCircleAgentWatches = Effect.gen(function* () {
  const db = yield* PrismaService;

  if (!(yield* circleAgentProactiveEnabled)) return;

  const now = yield* Clock.currentTimeMillis;
  const organizations = yield* scanKeyset({
    cursorOf: ({ organizationId }) => organizationId,
    pageSize: WATCH_ORG_PAGE_SIZE,
    loadPage: (after: string | null) =>
      db.circleAgentWatch.findMany({
        distinct: ["organizationId"],
        where: {
          status: "active",
          ...(after === null ? {} : { organizationId: { gt: after } }),
        },
        orderBy: { organizationId: "asc" },
        select: { organizationId: true },
        take: WATCH_ORG_PAGE_SIZE,
      }),
  });
  const exits = yield* Effect.forEach(
    organizations.rows,
    ({ organizationId }) =>
      sweepWatchOrganization({ organizationId, now }).pipe(
        Effect.tapErrorCause((cause) =>
          Effect.logWarning("Failed to sweep a workspace's circle agent watches", {
            organizationId,
            cause,
          }),
        ),
        Effect.exit,
      ),
    { concurrency: WATCH_ORG_CONCURRENCY },
  );
  const causes = Array.getSomes(Array.map(exits, Exit.causeOption));

  yield* Effect.annotateCurrentSpan({
    "circle_agent.watch_orgs": organizations.rows.length,
    "circle_agent.watch_orgs_failed": causes.length,
  });

  if (causes.length === 0) return;

  return yield* Effect.failCause(causes.reduce(Cause.parallel));
}).pipe(Effect.withSpan("circleAgent.watches.sweep"));
