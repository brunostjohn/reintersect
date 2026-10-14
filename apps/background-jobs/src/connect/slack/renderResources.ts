import type {
  SlackCallResource,
  SlackDecisionResource,
  SlackReferenceResource,
  SlackRenderResources,
  ViewerCallTarget,
} from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ChatRenderScope } from "#connect/chat/renderResources";
import type { ChatScopeDecision } from "#connect/chat/renderScope";
import type { Outgoing } from "#connect/slack/render";
import type { SlackScopeContext } from "#connect/slack/renderScope";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, Record } from "effect";
import { callRecapUrl } from "#connect/calls/links";
import { callStatusLine, slackCallTime } from "#connect/calls/slackCard";
import { loadCallSource, visibleSummary } from "#connect/calls/source";
import { loadFileResources } from "#connect/chat/renderFiles";
import { loadWebReferenceResources, referenceAttrsOf } from "#connect/chat/renderReferences";
import { chatDecisionResource } from "#connect/chat/renderResources";
import { decisionRationale } from "#connect/decisionCard";
import { loadQuoteResources } from "#connect/slack/renderQuotes";
import {
  externalReferenceAttrsOf,
  loadConversationReferenceResources,
} from "#connect/slack/renderReferences";
import { slackCardUrl } from "#connect/slack/renderScope";
import { loadSharedReferenceWhy } from "#referenceContext/sharedWhy";

const MS_PER_SECOND = 1000;

const EMPTY_REFERENCE: SlackReferenceResource = {
  title: null,
  description: null,
  siteName: null,
  imageUrl: null,
  settledAt: null,
};

const decisionResources = (rows: ReadonlyArray<ChatScopeDecision>) =>
  Record.fromEntries(
    Array.map(
      rows,
      (row) =>
        [
          row.id,
          {
            ...chatDecisionResource(row),
            outcome: decisionRationale(row.summaryText),
            owners: Array.map(row.participants, ({ member }) => userDisplayName(member.user)),
            decidedAt: Math.floor(row.createdAt.getTime() / MS_PER_SECOND),
          } satisfies SlackDecisionResource,
        ] as const,
    ),
  );

interface CallResourceOptions {
  readonly context: SlackScopeContext;
  readonly target: ViewerCallTarget;
}

const callResource = Effect.fn("connect.slack.callResource")(function* ({
  context,
  target,
}: CallResourceOptions) {
  const source = yield* loadCallSource(target.callId);
  const summaryUrl = yield* Effect.transposeMapOption(
    Option.flatMap(source, (call) => Option.as(visibleSummary(call), call)),
    (call) =>
      callRecapUrl({ connection: context.connection, sourcePeerId: context.sourcePeer.id, call }),
  );

  return [
    target.callId,
    {
      title:
        target.title ??
        Option.getOrNull(Option.flatMap(source, ({ title }) => Option.fromNullable(title))),
      statusLine: Option.match(source, {
        onNone: () => "",
        onSome: (call) => callStatusLine(call, slackCallTime),
      }),
      url: target.url,
      summaryUrl: Option.getOrNull(Option.map(summaryUrl, slackCardUrl)),
    } satisfies SlackCallResource,
  ] as const;
});

export interface SlackRenderScope extends ChatRenderScope {
  readonly slackLinks: HashMap.HashMap<string, string>;
}

export interface SlackRenderResourcesOptions {
  readonly context: SlackScopeContext;
  readonly outgoing: Pick<Outgoing, "kind" | "originRowId" | "rootPostId">;
  readonly sourceDocuments: ReadonlyArray<JSONContent>;
  readonly documents: ReadonlyArray<JSONContent>;
  readonly scoped: SlackRenderScope;
  readonly viewUrl: string;
}

export const loadSlackRenderResources = Effect.fn("connect.slack.renderResources")(function* ({
  context,
  outgoing,
  sourceDocuments,
  documents,
  scoped,
  viewUrl,
}: SlackRenderResourcesOptions) {
  const shown = referenceAttrsOf(documents);
  const web = yield* loadWebReferenceResources({
    context,
    itemId: outgoing.originRowId,
    references: shown,
  });
  const conversations = yield* loadConversationReferenceResources(shown);
  const whys = yield* loadSharedReferenceWhy({
    commentId: outgoing.kind === "post" ? null : outgoing.originRowId,
    postId: outgoing.rootPostId,
    references: externalReferenceAttrsOf(sourceDocuments),
  });
  const quotes = yield* loadQuoteResources({
    context,
    documents,
    links: scoped.slackLinks,
    cardUrl: slackCardUrl,
  });
  const files = yield* loadFileResources({
    context,
    outgoing,
    documents,
    viewUrl,
    cardUrl: slackCardUrl,
  });
  const calls = yield* Effect.forEach(
    HashMap.values(scoped.scope.calls),
    (target) => callResource({ context, target }),
    { concurrency: 4 },
  );

  const references = {
    ...Record.map(web, (preview) => ({ ...preview, settledAt: null })),
    ...conversations,
  };
  const withWhy = Record.fromEntries(
    Array.filterMap(shown, (attrs) => {
      const key = connectViewReferenceKey(attrs);

      return Option.map(
        Record.get(whys, key),
        (why) =>
          [
            key,
            { ...Option.getOrElse(Record.get(references, key), () => EMPTY_REFERENCE), why },
          ] as const,
      );
    }),
  );

  return {
    references: { ...references, ...withWhy },
    decisions: decisionResources(scoped.decisions),
    calls: Record.fromEntries(calls),
    quotes,
    files,
  } satisfies SlackRenderResources;
});
