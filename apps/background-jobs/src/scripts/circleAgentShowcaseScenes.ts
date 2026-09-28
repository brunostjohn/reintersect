import type { AgentBlockAttrs } from "@reintersect/tiptap/isomorphic";
import type { Scene } from "./circleAgentShowcaseWrites.ts";
import { PrismaService } from "@reintersect/database";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { documentNode, paragraphNode, textDocument } from "@reintersect/tiptap/isomorphic";
import { validateTiptapDocument } from "@reintersect/tiptap/isomorphic/validators";
import { Effect, Option, Schema } from "effect";
import { noModelReply } from "#circleAgent/copy";
import { agentReplyDocument } from "#circleAgent/document";
import { ReplyFooterEntry } from "#circleAgent/replyTypes";
import {
  billingAnswerMarkdown,
  INSUFFICIENT_REASON,
  LINEAR_ISSUE_TITLE,
  LINEAR_ISSUE_URL,
  mentionReplyDocument,
  personMentionReplyDocument,
  REMEMBERED_FACT,
} from "./circleAgentShowcaseDocuments.ts";
import {
  LIVE_RUN_MODEL,
  markRunSettled,
  postAgentReply,
  postMemberReply,
  publishShowcaseDecision,
  STORED_RUN_MODEL,
  scheduleShowcaseGeneration,
  startShowcaseDecision,
  startShowcaseRun,
} from "./circleAgentShowcaseWrites.ts";

export class ShowcaseCitationMissingError extends Schema.TaggedError<ShowcaseCitationMissingError>()(
  "ShowcaseCitationMissingError",
  { teamId: Schema.String },
) {}

const textReply = (markdown: string) =>
  agentReplyDocument({ markdown: Option.some(markdown), block: Option.none(), footer: [] });

const blockReply = (markdown: Option.Option<string>, block: AgentBlockAttrs) =>
  agentReplyDocument({ markdown, block: Option.some(block), footer: [] });

interface AskOwnerOptions {
  readonly scene: Scene;
  readonly question: string;
  readonly slot: number;
}

const askOwner = ({ scene, question, slot }: AskOwnerOptions) =>
  postMemberReply({
    scene,
    author: scene.owner,
    repliesToId: null,
    document: mentionReplyDocument(question),
    slot,
  });

export const seedAnswers = Effect.fn("circleAgentShowcase.seedAnswers")(function* (scene: Scene) {
  const db = yield* PrismaService;

  const { owner, second } = scene;
  const cited = yield* db.teamMessageBoardPost.findFirst({
    where: { teamId: scene.team.id, id: { not: scene.postId }, appStreamId: null },
    orderBy: { createdAt: "desc" },
    select: { id: true },
  });
  const citedId = yield* Option.match(Option.fromNullable(cited), {
    onNone: () => Effect.fail(new ShowcaseCitationMissingError({ teamId: scene.team.id })),
    onSome: ({ id }) => Effect.succeed(id),
  });
  const citedUrl = getConversationPermalink({
    origin: appUrl,
    postId: citedId,
    teamSlug: scene.team.slug,
  });
  const billing = yield* askOwner({
    scene,
    question: "what did we settle on for the billing migration?",
    slot: 1,
  });
  const billingAnswer = yield* textReply(
    billingAnswerMarkdown({ citedUrl, rollbackOwner: second.reply }),
  );

  yield* postAgentReply({
    scene,
    trigger: owner,
    repliesToId: billing,
    content: billingAnswer,
    slot: 2,
  });
  yield* postMemberReply({
    scene,
    author: second,
    repliesToId: billing,
    document: textDocument("Is the flag already in staging?"),
    slot: 3,
  });

  const stagingAnswer = yield* textReply(
    "It's been in staging since Tuesday, switched off for every workspace.",
  );

  yield* postAgentReply({
    scene,
    trigger: second,
    repliesToId: billing,
    content: stagingAnswer,
    slot: 4,
  });
  yield* postMemberReply({
    scene,
    author: owner,
    repliesToId: billing,
    document: personMentionReplyDocument(second.reply, "can you pair with me after lunch?"),
    slot: 5,
  });

  return billing;
});

export const seedRuns = Effect.fn("circleAgentShowcase.seedRuns")(function* (scene: Scene) {
  const timeline = yield* askOwner({
    scene,
    question: "can you draft the incident timeline from this thread?",
    slot: 6,
  });
  const live = yield* startShowcaseRun({
    scene,
    focusReplyId: timeline,
    brief: "Draft the incident timeline from this thread.",
    title: "Draft incident timeline",
    model: LIVE_RUN_MODEL,
    slot: 7,
  });
  const liveReply = yield* blockReply(
    Option.some("Starting a run to draft the incident timeline."),
    { kind: "run", id: live.conversationId },
  );

  yield* postAgentReply({
    scene,
    trigger: scene.owner,
    repliesToId: timeline,
    content: liveReply,
    slot: 7,
  });
  yield* scheduleShowcaseGeneration(scene, live);

  const outage = yield* askOwner({
    scene,
    question: "summarise the outage for the status page",
    slot: 8,
  });
  const settled = yield* startShowcaseRun({
    scene,
    focusReplyId: outage,
    brief: "Summarise the outage for the status page.",
    title: "Summarise the outage for the status page",
    model: STORED_RUN_MODEL,
    slot: 9,
  });

  yield* markRunSettled(settled, scene.at(9.5));

  const settledReply = yield* blockReply(Option.some("Starting a run to summarise the outage."), {
    kind: "run",
    id: settled.conversationId,
  });

  yield* postAgentReply({
    scene,
    trigger: scene.owner,
    repliesToId: outage,
    content: settledReply,
    slot: 9,
  });
});

const decisionPair = Effect.fn("circleAgentShowcase.decisionPair")(function* ({
  scene,
  question,
  slot,
}: AskOwnerOptions) {
  const replyId = yield* askOwner({ scene, question, slot });
  const run = yield* startShowcaseDecision(scene);
  const content = yield* blockReply(Option.none(), { kind: "decision", id: run.decisionRunId });

  yield* postAgentReply({
    scene,
    trigger: scene.owner,
    repliesToId: replyId,
    content,
    slot: slot + 1,
  });

  return run;
});

export const seedDecisions = Effect.fn("circleAgentShowcase.seedDecisions")(function* (
  scene: Scene,
) {
  const db = yield* PrismaService;

  const published = yield* decisionPair({
    scene,
    question: "write up a decision for the rollout.",
    slot: 10,
  });

  yield* publishShowcaseDecision({ scene, ...published, slot: 11.5 });

  const insufficient = yield* decisionPair({
    scene,
    question: "can we decide who owns the rollback?",
    slot: 12,
  });

  yield* db.teamMessageBoardPostDecisionRun.update({
    where: { id: insufficient.decisionRunId },
    data: {
      status: "insufficient",
      failureReason: INSUFFICIENT_REASON,
      completedAt: new Date(scene.at(13.5)),
    },
    select: { id: true },
  });

  const drafting = yield* decisionPair({
    scene,
    question: "draft a decision on the EU freeze window.",
    slot: 14,
  });

  yield* db.teamMessageBoardPostDecisionRun.update({
    where: { id: drafting.decisionRunId },
    data: { status: "extracting" },
    select: { id: true },
  });
});

export const seedActions = Effect.fn("circleAgentShowcase.seedActions")(function* (
  scene: Scene,
  billingThreadId: string,
) {
  const { owner, second } = scene;
  const circle = { id: scene.team.id, name: scene.team.name };
  const linear = yield* askOwner({
    scene,
    question: "file a Linear issue for the rollback runbook",
    slot: 16,
  });
  const filed = yield* agentReplyDocument({
    markdown: Option.some("Filed the rollback runbook in Linear."),
    block: Option.none(),
    footer: [
      ReplyFooterEntry.action({
        toolkitSlug: "linear",
        state: "succeeded",
        targetUrl: LINEAR_ISSUE_URL,
        targetRef: LINEAR_ISSUE_TITLE,
        failureCategory: null,
        member: owner.reply,
      }),
    ],
  });

  yield* postAgentReply({ scene, trigger: owner, repliesToId: linear, content: filed, slot: 17 });

  const memory = yield* askOwner({
    scene,
    question: "remember that billing migrations ship behind a flag and never during the EU freeze.",
    slot: 18,
  });
  const remembered = yield* agentReplyDocument({
    markdown: Option.none(),
    block: Option.none(),
    footer: [ReplyFooterEntry.remembered({ circle, fact: REMEMBERED_FACT })],
  });

  yield* postAgentReply({
    scene,
    trigger: owner,
    repliesToId: memory,
    content: remembered,
    slot: 19,
  });
  yield* postMemberReply({
    scene,
    author: owner,
    repliesToId: memory,
    document: mentionReplyDocument("forget that."),
    slot: 20,
  });

  const forgot = yield* agentReplyDocument({
    markdown: Option.none(),
    block: Option.none(),
    footer: [ReplyFooterEntry.forgot({ circle, fact: REMEMBERED_FACT })],
  });

  yield* postAgentReply({ scene, trigger: owner, repliesToId: memory, content: forgot, slot: 21 });
  yield* postMemberReply({
    scene,
    author: second,
    repliesToId: billingThreadId,
    document: mentionReplyDocument("summarise this thread"),
    slot: 22,
  });

  const noModel = yield* validateTiptapDocument({
    type: "comments",
    document: documentNode([paragraphNode(noModelReply(second.reply))]),
  });

  yield* postAgentReply({
    scene,
    trigger: second,
    repliesToId: billingThreadId,
    content: noModel,
    slot: 23,
  });
});
