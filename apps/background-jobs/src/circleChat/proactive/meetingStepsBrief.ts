import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { personLabel } from "#ai/execute/text";
import { runLink, runTask } from "#circleAgent/runReport/material";
import { cited, excerpt, kept } from "./briefLines.ts";

export const MEETING_RUNS_LISTED = 5;

const runName = (title: string | null) =>
  Option.match(runTask(title), {
    onNone: () => "an untitled run",
    onSome: (task) => `"${excerpt(task)}"`,
  });

export interface MeetingStepsEvidenceOptions {
  readonly teamId: string;
  readonly postId: string;
  readonly endedAt: Date;
}

export const meetingStepsEvidence = Effect.fn("circleChat.proactive.meetingSteps.evidence")(
  function* ({ teamId, postId, endedAt }: MeetingStepsEvidenceOptions) {
    const db = yield* PrismaService;

    const runs = yield* db.memberAgentConversation.findMany({
      where: {
        initiatedFromPostId: postId,
        purpose: "execute",
        parentId: null,
        deletedAt: null,
        createdAt: { gte: endedAt },
        sharedWithCircles: { some: { teamId } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: MEETING_RUNS_LISTED,
      select: {
        id: true,
        title: true,
        createdAt: true,
        member: { select: { user: { select: { firstName: true, lastName: true } } } },
      },
    });
    const ended = kept(
      cited(
        `Meeting ended: ${endedAt.toISOString()}. The conversation's messages after that time came after the meeting.`,
        Option.none(),
      ),
    );
    const started = Array.match(runs, {
      onEmpty: () => [
        cited("Runs started from this conversation since the meeting: none.", Option.none()),
      ],
      onNonEmpty: (found) =>
        Array.map(found, ({ id, title, createdAt, member }) =>
          cited(
            `Run started from this conversation since the meeting: ${runName(title)} by ${personLabel(member.user)} at ${createdAt.toISOString()}`,
            Option.some(runLink(id)),
          ),
        ),
    });

    return [ended, ...started];
  },
);
