import type {
  SlackCallResource,
  SlackDecisionResource,
  SlackReferenceResource,
  SlackRenderResources,
  ViewerCallTarget,
} from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { Outgoing } from "#connect/slack/render";
import type { SlackScopeContext, SlackScopeDecision } from "#connect/slack/renderScope";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { userDisplayName } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, Record } from "effect";
import { callRecapUrl } from "#connect/calls/links";
import { callStatusLine, slackCallTime } from "#connect/calls/slackCard";
import { loadCallSource, visibleSummary } from "#connect/calls/source";
import { decisionRationale } from "#connect/decisionCard";
import { loadFileResources } from "#connect/slack/renderFiles";
import { loadQuoteResources } from "#connect/slack/renderQuotes";
import {
  externalReferenceAttrsOf,
  loadReferenceResources,
  referenceAttrsOf,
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

const decisionResources = (rows: ReadonlyArray<SlackScopeDecision>) =>
  Record.fromEntries(
    Array.map(
      rows,
      (row) =>
        [
          row.id,
          {
            title: row.titleText.trim(),
            status: row.post.currentDecisionId === row.id ? "current" : "superseded",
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

export interface SlackRenderScope {
  readonly scope: { readonly calls: HashMap.HashMap<string, ViewerCallTarget> };
  readonly decisions: ReadonlyArray<SlackScopeDecision>;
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
  const references = yield* loadReferenceResources({
    context,
    itemId: outgoing.originRowId,
    references: shown,
  });
  const whys = yield* loadSharedReferenceWhy({
    commentId: outgoing.kind === "reply" ? outgoing.originRowId : null,
    postId: outgoing.rootPostId,
    references: externalReferenceAttrsOf(sourceDocuments),
  });
  const quotes = yield* loadQuoteResources({ context, documents, slackLinks: scoped.slackLinks });
  const files = yield* loadFileResources({ context, outgoing, documents, viewUrl });
  const calls = yield* Effect.forEach(
    HashMap.values(scoped.scope.calls),
    (target) => callResource({ context, target }),
    { concurrency: 4 },
  );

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
