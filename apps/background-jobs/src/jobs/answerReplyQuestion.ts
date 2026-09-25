import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { AgentMemory } from "@reintersect/agent-memory";
import { REPLY_HINT_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import { PrismaService } from "@reintersect/database";
import { questionText } from "@reintersect/effect/questionGrammar";
import { AnalyticsService } from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Effect, Option, Schema } from "effect";
import { createJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { buildReplyHint, REPLY_HINT_MODEL } from "#memory/replyHints";

const ANSWER_REPLY_QUESTION_JOB = "answer-reply-question";

const REPLY_HINT_MEMORY_LIMIT = 8;

const REPLY_HINT_MEMORY_HOPS = 1;

const HINT_REPLY_SELECT = {
  content: true,
  postId: true,
  authorId: true,
  author: { select: { member: { select: { userId: true } } } },
  post: { select: { teamId: true, team: { select: { orgId: true } } } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export const AnswerReplyQuestion = createJob({
  id: ANSWER_REPLY_QUESTION_JOB,
  payload: Schema.Struct({ replyId: Schema.String }),
  concurrency: 2,
  run: Effect.fn("jobs.answerReplyQuestion")(function* ({ replyId }) {
    const db = yield* PrismaService;
    const agentMemory = yield* AgentMemory;
    const analytics = yield* AnalyticsService;

    const loaded = yield* db.teamMessageBoardPostComment
      .findUnique({ where: { id: replyId }, select: HINT_REPLY_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(loaded)) return;

    const reply = loaded.value;
    const organizationId = reply.post.team.orgId;
    const { member } = reply.author;

    if (member === null) return;

    const { userId } = member;
    const extrasOn = yield* memoryExtrasOn({
      job: ANSWER_REPLY_QUESTION_JOB,
      organizationId,
      userId,
    });

    if (!extrasOn) return;

    const plainText = yield* convertToPlainText("comments", reply.content as JSONContent);
    const question = questionText(plainText);

    if (Option.isNone(question)) return;

    const scopes: ReadonlyArray<MemoryScope> = [
      { kind: "circle", organizationId, teamId: reply.post.teamId },
      { kind: "workspace", organizationId },
    ];
    const memories = yield* agentMemory.retrieve({
      entityIndex: false,
      hops: REPLY_HINT_MEMORY_HOPS,
      limit: REPLY_HINT_MEMORY_LIMIT,
      query: question.value,
      scopes,
      subject: { memberId: reply.authorId, orgId: organizationId, userId },
    });
    const hint = yield* buildReplyHint({
      memories,
      orgId: organizationId,
      question: question.value,
      teamId: reply.post.teamId,
    });

    const hintRow = {
      status: hint.status,
      answer: hint.answer,
      citations: hint.citations,
      promptVersion: REPLY_HINT_PROMPT_VERSION,
      modelId: REPLY_HINT_MODEL,
    };

    yield* db.postReplyHint.upsert({
      where: { replyId },
      create: { organizationId, postId: reply.postId, replyId, ...hintRow },
      update: hintRow,
    });
    yield* analytics
      .forSubject({
        circleId: reply.post.teamId,
        memberId: reply.authorId,
        orgId: organizationId,
        userId,
      })
      .capture("post_hint_generated", {
        post_id: reply.postId,
        reply_id: replyId,
        status: hint.status,
        citation_count: hint.citations.length,
        latency_ms: hint.latencyMs,
      });
  }),
});
