import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ContextFixture, ContextThread } from "#evals/links/types";
import type {
  ReferenceContextDecisionInput,
  ReferenceContextRecord,
} from "#referenceContext/pipeline";
import type { ReferenceContextBody } from "#referenceContext/types";
import { stateLineOf } from "@reintersect/effect/referenceLines";
import { replyQuestionParts } from "@reintersect/effect/utils";
import { proseText } from "@reintersect/tiptap/isomorphic/contentHelpers";
import { Array, Effect, Option, pipe } from "effect";
import { referenceContextDailyCap } from "#referenceContext/config";
import { recordProjectionOf } from "#referenceContext/projection";
import { buildContextTranscript } from "#referenceContext/transcript";

export const CONTEXT_EVAL_NOW = new Date("2026-09-25T14:00:00.000Z");

const CONTEXT_EVAL_TODAY = CONTEXT_EVAL_NOW.toISOString().slice(0, 10);

const CONTEXT_EVAL_REVISION = "links-eval";

const EVAL_ORGANIZATION_ID = "links-eval-organization";

const EVAL_TEAM_ID = "links-eval-team";

const POST_HOST_KEY = "post";

const PARAGRAPH_BREAK = /\n{2,}/u;

const PROVIDER_VALUES = {
  github: "Github",
  linear: "Linear",
  granola: "Granola",
  web: "Web",
  reintersect: "Reintersect",
  integration: "Integration",
} as const satisfies Record<ContextFixture["record"]["provider"], ConnectorResourceProviderValue>;

const hostIndexOf = ({ host }: ContextThread) => (host === "post" ? 0 : host.replyIndex);

const documentOf = (body: string): JSONContent => ({
  type: "doc",
  content: Array.map(body.split(PARAGRAPH_BREAK), (paragraph) => ({
    type: "paragraph",
    content: [{ type: "text", text: paragraph }],
  })),
});

const openingOf = ({ messages }: ContextThread) => messages[0];

const hostReplyOf = (thread: ContextThread) =>
  pipe(
    Option.liftPredicate(hostIndexOf(thread), (index) => index > 0),
    Option.flatMap((index) => Array.get(thread.messages, index)),
  );

export const contextTranscriptOf = ({ thread }: ContextFixture) => {
  const hostIndex = hostIndexOf(thread);

  return buildContextTranscript({
    opening: { ...openingOf(thread), sharesLink: hostIndex === 0 },
    replies: Array.map(thread.messages.slice(1, hostIndex + 1), (message, index) => ({
      author: message.author,
      body: message.body,
      sharesLink: index + 1 === hostIndex,
    })),
    title: thread.title,
  });
};

export const contextProseOf = ({ thread }: ContextFixture) =>
  replyQuestionParts(
    proseText(
      Option.getOrNull(Option.map(hostReplyOf(thread), ({ body }) => documentOf(body))),
      documentOf(openingOf(thread).body),
    ),
  ).body;

export const contextRecordOf = ({ record }: ContextFixture): ReferenceContextRecord => ({
  provider: PROVIDER_VALUES[record.provider],
  externalRef: record.externalRef,
  url: record.url,
  title: record.title,
  description: record.description ?? "",
  state: record.state,
  authorLogin: null,
  authorName: record.authorName,
  authorAvatarUrl: null,
  externalCreatedAt: null,
  externalUpdatedAt: null,
  details: record.details ?? {},
  syncedAt: CONTEXT_EVAL_NOW,
  goneAt: null,
});

const contextBodyOf = ({ record }: ContextFixture) =>
  Option.map(
    Option.fromNullable(record.body),
    (text): ReferenceContextBody => ({ source: "readability", text }),
  );

const linkedOf = ({ record }: ContextFixture) =>
  record.provider === "reintersect"
    ? { sharedWithTeamIds: Array.empty<string>(), teamId: EVAL_TEAM_ID }
    : undefined;

export const contextProjectionOf = (fixture: ContextFixture) =>
  recordProjectionOf({
    body: contextBodyOf(fixture),
    details: fixture.record.details ?? undefined,
    host: { connected: false, teamId: EVAL_TEAM_ID },
    linked: linkedOf(fixture),
    nodeTitle: null,
    record: contextRecordOf(fixture),
  });

export const contextStateLineOf = ({ record }: ContextFixture) =>
  pipe(
    Option.fromNullable(record.details),
    Option.flatMapNullable((details) => stateLineOf(details, CONTEXT_EVAL_NOW)),
  );

export const contextDecisionInput = Effect.fn("evals.links.context.decisionInput")(function* (
  fixture: ContextFixture,
) {
  const dailyCap = yield* referenceContextDailyCap;

  const { memory, record, thread } = fixture;
  const hostKey = Option.match(hostReplyOf(thread), {
    onNone: () => POST_HOST_KEY,
    onSome: () => `${fixture.name}-reply`,
  });

  return {
    body: contextBodyOf(fixture),
    currentRevision: CONTEXT_EVAL_REVISION,
    dailyCap,
    details: record.details ?? undefined,
    generatedCount: 0,
    generatedLast24h: 0,
    host: {
      authorMemberId: `${fixture.name}-member`,
      authorUserId: `${fixture.name}-user`,
      circleName: thread.circle,
      commentId: hostKey === POST_HOST_KEY ? null : hostKey,
      connected: false,
      hostKey,
      organizationId: EVAL_ORGANIZATION_ID,
      postId: fixture.name,
      teamId: EVAL_TEAM_ID,
    },
    linked: linkedOf(fixture),
    memory: {
      memories: Array.map(memory.memories, (entry) => ({ ...entry, id: entry.key })),
      decisions: Array.map(memory.decisions, (entry) => ({ ...entry, decisionId: entry.key })),
    },
    nodeTitle: null,
    prior: null,
    prose: contextProseOf(fixture),
    record: contextRecordOf(fixture),
    today: CONTEXT_EVAL_TODAY,
    transcript: contextTranscriptOf(fixture),
  } satisfies ReferenceContextDecisionInput;
});
