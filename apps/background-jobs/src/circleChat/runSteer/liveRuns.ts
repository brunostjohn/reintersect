import type { CircleAgentLiveRun } from "#circleAgent/contextTypes";
import { PrismaService } from "@reintersect/database";
import { conversationTurnStateSelect } from "@reintersect/database/turnState";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { personLabel } from "#ai/execute/text";
import { isRunLive } from "#circleAgent/runReport/liveness";
import { runLink, runTask } from "#circleAgent/runReport/material";

export const LIVE_RUNS_PER_POST = 5;

export const liveRunsForPost = Effect.fn("circleChat.runSteer.liveRuns")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const nowMs = yield* Clock.currentTimeMillis;
  const runs = yield* db.memberAgentConversation.findMany({
    where: {
      initiatedFromPostId: postId,
      purpose: "execute",
      parentId: null,
      deletedAt: null,
      sharedWithCircles: { some: { team: { posts: { some: { id: postId } } } } },
    },
    orderBy: { createdAt: "desc" },
    take: LIVE_RUNS_PER_POST,
    select: {
      id: true,
      memberId: true,
      title: true,
      createdAt: true,
      member: { select: { user: { select: { firstName: true, lastName: true } } } },
      ...conversationTurnStateSelect,
    },
  });

  return pipe(
    Array.filter(runs, (run) => isRunLive(run, nowMs)),
    Array.map((run) => ({
      runId: run.id,
      ownerMemberId: run.memberId,
      ownerName: personLabel(run.member.user),
      task: Option.getOrElse(runTask(run.title), () => ""),
      link: runLink(run.id),
      startedAt: run.createdAt,
    })),
  );
});

export type LiveRun = Effect.Effect.Success<ReturnType<typeof liveRunsForPost>>[number];

export const newestLiveRun = (postId: string) =>
  liveRunsForPost(postId).pipe(
    Effect.map((runs) => Option.map(Array.head(runs), (run): CircleAgentLiveRun => run)),
  );
