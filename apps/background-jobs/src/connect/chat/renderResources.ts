import type { ViewerCallTarget } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { ChatScopeDecision } from "#connect/chat/renderScope";
import type {
  ChatCallResource,
  ChatDecisionResource,
  ChatRenderResources,
  ChatScopeContext,
} from "#connect/chat/types";
import type { Outgoing } from "#connect/slack/render";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, Record } from "effect";
import { loadFileResources } from "#connect/chat/renderFiles";
import { loadWebReferenceResources, referenceAttrsOf } from "#connect/chat/renderReferences";

export const chatDecisionResource = (row: ChatScopeDecision) =>
  ({
    title: row.titleText.trim(),
    status: row.post.currentDecisionId === row.id ? "current" : "superseded",
  }) satisfies ChatDecisionResource;

const loadCallResources = Effect.fn("connect.chat.callResources")(function* (
  targets: ReadonlyArray<ViewerCallTarget>,
) {
  const db = yield* PrismaService;

  const untitled = Array.filterMap(targets, ({ callId, title }) =>
    Option.liftPredicate(callId, () => title === null),
  );
  const sources = yield* Effect.if(Array.isNonEmptyReadonlyArray(untitled), {
    onTrue: () =>
      db.call.findMany({ where: { id: { in: [...untitled] } }, select: { id: true, title: true } }),
    onFalse: () => Effect.succeed([]),
  });

  const titles = HashMap.fromIterable(Array.map(sources, ({ id, title }) => [id, title] as const));

  return Record.fromEntries(
    Array.map(
      targets,
      ({ callId, title }) =>
        [
          callId,
          {
            title:
              title ??
              Option.getOrNull(Option.flatMap(HashMap.get(titles, callId), Option.fromNullable)),
          } satisfies ChatCallResource,
        ] as const,
    ),
  );
});

export interface ChatRenderScope {
  readonly scope: { readonly calls: HashMap.HashMap<string, ViewerCallTarget> };
  readonly decisions: ReadonlyArray<ChatScopeDecision>;
}

export interface ChatRenderResourcesOptions {
  readonly context: ChatScopeContext;
  readonly outgoing: Pick<Outgoing, "kind" | "originRowId">;
  readonly documents: ReadonlyArray<JSONContent>;
  readonly scoped: ChatRenderScope;
  readonly viewUrl: string;
  readonly cardUrl: (url: string) => string;
}

export const loadChatRenderResources = Effect.fn("connect.chat.renderResources")(function* ({
  context,
  outgoing,
  documents,
  scoped,
  viewUrl,
  cardUrl,
}: ChatRenderResourcesOptions) {
  const references = yield* loadWebReferenceResources({
    context,
    itemId: outgoing.originRowId,
    references: referenceAttrsOf(documents),
  });
  const files = yield* loadFileResources({ context, outgoing, documents, viewUrl, cardUrl });
  const calls = yield* loadCallResources(Array.fromIterable(HashMap.values(scoped.scope.calls)));

  return {
    references,
    decisions: Record.fromEntries(
      Array.map(scoped.decisions, (row) => [row.id, chatDecisionResource(row)] as const),
    ),
    calls,
    files,
  } satisfies ChatRenderResources;
});
