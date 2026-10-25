import type { MemoryScope } from "@reintersect/agent-memory";
import type { Prisma } from "@reintersect/database";
import type { JSONContent } from "@tiptap/core";
import { REPLY_HINT_PROMPT_VERSION } from "@reintersect/agent-memory/prompts";
import { PrismaService } from "@reintersect/database";
import { questionText } from "@reintersect/effect/questionGrammar";
import { AnalyticsService } from "@reintersect/effect/services";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Clock, Effect, HashSet, Option, pipe } from "effect";
import { documentVoiceMemoTexts } from "#ai/voiceMemoTexts";
import {
  annotateVoiceHeld,
  messageVoiceUnits,
  voiceFree,
  withVoice,
} from "#circleChat/voice/claim";
import { voiceSpoke } from "#circleChat/voice/types";
import {
  ANSWER_REPLY_QUESTION_JOB,
  AnswerReplyQuestionDefinition,
} from "#jobDefinitions/answerReplyQuestion";
import { implementJob } from "#lib/jobs/index";
import { memoryExtrasOn } from "#memory/extrasFlag";
import { publicCircleMemoryScopes } from "#memory/publicCircleScopes";
import { loadReplyHintContext } from "#memory/replyHintContext";
import { replyHintSources } from "#memory/replyHintSources";
import { buildReplyHint, REPLY_HINT_MODEL } from "#memory/replyHints";
import { retrieveCircleFirst } from "#memory/retrieveCircleFirst";
import { connectedCircleIds } from "#services/connectedCircles";

const REPLY_HINT_MEMORY_LIMIT = 8;

const REPLY_HINT_MEMORY_HOPS = 1;

const HINT_CIRCLE_SELECT = { select: { id: true, orgId: true } } as const;

const HINT_REPLY_SELECT = {
  content: true,
  postId: true,
  authorId: true,
  author: { select: { member: { select: { userId: true } } } },
  team: HINT_CIRCLE_SELECT,
  post: { select: { team: HINT_CIRCLE_SELECT } },
  hint: { select: { id: true } },
} satisfies Prisma.TeamMessageBoardPostCommentSelect;

export const AnswerReplyQuestion = implementJob(AnswerReplyQuestionDefinition, {
  run: Effect.fn("jobs.answerReplyQuestion")(function* ({ replyId }) {
    const db = yield* PrismaService;
    const analytics = yield* AnalyticsService;

    const loaded = yield* db.teamMessageBoardPostComment
      .findFirst({ where: { id: replyId, internal: false }, select: HINT_REPLY_SELECT })
      .pipe(
        Effect.map((row) =>
          Option.flatMap(Option.fromNullable(row), ({ team, post, ...message }) =>
            pipe(
              Option.fromNullable(team),
              Option.orElse(() => Option.fromNullable(post?.team)),
              Option.map((circle) => ({ ...message, circle })),
            ),
          ),
        ),
      );

    if (Option.isNone(loaded)) return;

    const reply = loaded.value;
    const { id: teamId, orgId: organizationId } = reply.circle;
    const { member } = reply.author;

    if (member === null) return;

    const { userId } = member;
    const extrasOn = yield* memoryExtrasOn({
      job: ANSWER_REPLY_QUESTION_JOB,
      organizationId,
      userId,
    });

    if (!extrasOn) return;

    const voiceMemos = yield* documentVoiceMemoTexts({
      organizationId,
      documents: [reply.content as JSONContent],
    });
    const plainText = yield* convertToPlainText("comments", reply.content as JSONContent, {
      voiceMemos,
    });
    const question = questionText(plainText);

    if (Option.isNone(question)) return;

    const own = Option.fromNullable(reply.hint).pipe(
      Option.map(({ id }) => ({ by: "hint" as const, id })),
      Option.getOrUndefined,
    );
    const voice = yield* voiceFree({
      units: messageVoiceUnits({ messageId: replyId, postId: reply.postId }),
      speaker: "hint",
      now: new Date(yield* Clock.currentTimeMillis),
      own,
    });

    if (voice._tag === "VoiceHeld") return yield* annotateVoiceHeld(voice);

    const context = yield* loadReplyHintContext({ replyId, teamId });
    const connected = HashSet.has(yield* connectedCircleIds([teamId]), teamId);
    const publicScopes = yield* publicCircleMemoryScopes({
      organizationId,
      circleId: teamId,
      connected,
    });
    const circleScope: MemoryScope = { kind: "circle", organizationId, teamId };
    const memories = yield* retrieveCircleFirst({
      entityIndex: false,
      hops: REPLY_HINT_MEMORY_HOPS,
      limit: REPLY_HINT_MEMORY_LIMIT,
      query: [context.searchText, question.value].filter(Boolean).join("\n"),
      ownScopes: connected ? [circleScope] : [circleScope, { kind: "workspace", organizationId }],
      publicScopes,
      subject: { memberId: reply.authorId, orgId: organizationId, userId },
    });
    const hint = yield* buildReplyHint({
      context: context.text,
      groundingText: context.searchText,
      memories,
      orgId: organizationId,
      question: question.value,
      teamId,
    });

    const postId = yield* db.teamMessageBoardPostComment
      .findUnique({ where: { id: replyId }, select: { postId: true } })
      .pipe(Effect.map((filed) => filed?.postId ?? null));
    const sources = yield* replyHintSources(hint.citations);
    const hintRow = {
      postId,
      status: hint.status,
      answer: hint.answer,
      citations: hint.citations,
      promptVersion: REPLY_HINT_PROMPT_VERSION,
      modelId: REPLY_HINT_MODEL,
    };

    const upsertHint = db.postReplyHint.upsert({
      where: { replyId },
      create: { organizationId, replyId, ...hintRow, sources: { createMany: { data: sources } } },
      update: { ...hintRow, sources: { deleteMany: {}, createMany: { data: sources } } },
    });
    const claim = yield* Effect.if(hint.status === "answered", {
      onTrue: () =>
        withVoice({
          units: messageVoiceUnits({ messageId: replyId, postId }),
          speaker: "hint",
          write: upsertHint,
          own,
        }),
      onFalse: () => Effect.map(upsertHint, voiceSpoke),
    });

    if (claim._tag === "VoiceHeld") return yield* annotateVoiceHeld(claim);

    yield* analytics
      .forSubject({
        circleId: teamId,
        memberId: reply.authorId,
        orgId: organizationId,
        userId,
      })
      .capture("post_hint_generated", {
        post_id: postId,
        reply_id: replyId,
        status: hint.status,
        citation_count: hint.citations.length,
        latency_ms: hint.latencyMs,
      });
  }),
});
