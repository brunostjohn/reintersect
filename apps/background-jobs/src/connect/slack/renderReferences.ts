import type { Prisma } from "@reintersect/database/generatedClient";
import type { ExternalReferenceDetails, WebReferenceDetails } from "@reintersect/effect/schema";
import type { SlackReferenceResource } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import type { SlackScopeContext } from "#connect/slack/renderScope";
import { PrismaService } from "@reintersect/database";
import { modelInputWidth } from "@reintersect/effect/imageVariants";
import {
  connectViewReferenceKey,
  parseWebReferenceUrl,
  referenceDetailsOfRecord,
  webRef,
} from "@reintersect/effect/schema";
import { backendUrl, viewAssetVariantPath, viewItemMediaPath } from "@reintersect/effect/utils";
import { ExternalReferenceAttrsSchema } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, pipe, Record, Schema } from "effect";

const ReferenceNodeAttrsSchema = Schema.Struct({
  provider: Schema.String,
  identifier: Schema.String,
  url: Schema.String,
});

type ReferenceNodeAttrs = typeof ReferenceNodeAttrsSchema.Type;

const REFERENCE_NODE_TYPES: ReadonlyArray<unknown> = ["externalReference", "referenceBlock"];

const CONVERSATION_PREFIX = "post:";

const LINK_RESOURCE_SELECT = {
  provider: true,
  externalRef: true,
  url: true,
  title: true,
  description: true,
  state: true,
  authorLogin: true,
  authorName: true,
  authorAvatarUrl: true,
  externalCreatedAt: true,
  externalUpdatedAt: true,
  details: true,
  syncedAt: true,
} satisfies Prisma.ConnectorResourceSelect;

const MS_PER_SECOND = 1000;

export const documentNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], documentNodes),
];

const referenceNodes = (documents: ReadonlyArray<JSONContent>) =>
  Array.filter(Array.flatMap(documents, documentNodes), ({ type }) =>
    Array.contains(REFERENCE_NODE_TYPES, type),
  );

export const referenceAttrsOf = (documents: ReadonlyArray<JSONContent>) =>
  Array.filterMap(referenceNodes(documents), ({ attrs }) =>
    Schema.decodeUnknownOption(ReferenceNodeAttrsSchema)(attrs),
  );

export const externalReferenceAttrsOf = (documents: ReadonlyArray<JSONContent>) =>
  Array.filterMap(referenceNodes(documents), ({ attrs }) =>
    Schema.decodeUnknownOption(ExternalReferenceAttrsSchema)(attrs),
  );

const isWebDetails = (details: ExternalReferenceDetails): details is WebReferenceDetails =>
  details.provider === "web";

interface WebResourcesOptions {
  readonly context: SlackScopeContext;
  readonly itemId: string;
  readonly references: ReadonlyArray<ReferenceNodeAttrs>;
}

interface LinkImageOptions extends Omit<WebResourcesOptions, "references"> {
  readonly origin: string;
}

const linkImageUrl = ({ context, itemId, origin }: LinkImageOptions, page: WebReferenceDetails) =>
  pipe(
    Option.fromNullable(page.image),
    Option.filter(() => context.sourcePeer.id === context.connection.hostPeerId),
    Option.map(({ width }) => {
      const base = viewItemMediaPath({
        connectionId: context.connection.id,
        linkNonce: context.connection.linkNonce,
        kind: "link-image",
        itemId,
        mediaId: page.webPageId,
      });

      return new URL(
        viewAssetVariantPath({ base, width: modelInputWidth(width), format: "jpeg" }),
        origin,
      ).toString();
    }),
    Option.getOrNull,
  );

const webResources = Effect.fn("connect.slack.webResources")(function* ({
  context,
  itemId,
  references,
}: WebResourcesOptions) {
  const db = yield* PrismaService;

  const links = Array.filterMap(references, (attrs) =>
    pipe(
      Option.liftPredicate(attrs, ({ provider }) => provider === "web"),
      Option.flatMap(({ url }) => Option.fromNullable(parseWebReferenceUrl(url))),
      Option.map(({ identifier }) => ({ attrs, externalRef: webRef(identifier) })),
    ),
  );
  const orgId = context.sourcePeer.organizationId;

  if (!Array.isNonEmptyReadonlyArray(links) || orgId === null) return [];

  const rows = yield* db.connectorResource.findMany({
    where: {
      organizationId: orgId,
      provider: "Web",
      goneAt: null,
      externalRef: { in: Array.dedupe(Array.map(links, ({ externalRef }) => externalRef)) },
    },
    select: LINK_RESOURCE_SELECT,
  });
  const pages = HashMap.fromIterable(
    Array.filterMap(rows, (row) =>
      pipe(
        referenceDetailsOfRecord(row),
        Option.filter(isWebDetails),
        Option.filter(({ crawlStatus }) => crawlStatus === "ready"),
        Option.map((page) => [row.externalRef, page] as const),
      ),
    ),
  );

  return Array.filterMap(links, ({ attrs, externalRef }) =>
    Option.map(
      HashMap.get(pages, externalRef),
      (page) =>
        [
          connectViewReferenceKey(attrs),
          {
            title: page.title,
            description: page.description,
            siteName: page.siteName,
            imageUrl: linkImageUrl({ context, itemId, origin: backendUrl }, page),
            settledAt: null,
          } satisfies SlackReferenceResource,
        ] as const,
    ),
  );
});

const conversationResources = Effect.fn("connect.slack.conversationResources")(function* (
  references: ReadonlyArray<ReferenceNodeAttrs>,
) {
  const db = yield* PrismaService;

  const conversations = Array.filterMap(references, (attrs) =>
    Option.map(
      Option.liftPredicate(
        attrs,
        ({ provider, identifier }) =>
          provider === "reintersect" && identifier.startsWith(CONVERSATION_PREFIX),
      ),
      ({ identifier }) => ({ attrs, postId: identifier.slice(CONVERSATION_PREFIX.length) }),
    ),
  );

  if (!Array.isNonEmptyReadonlyArray(conversations)) return [];

  const posts = yield* db.teamMessageBoardPost.findMany({
    where: { id: { in: Array.dedupe(Array.map(conversations, ({ postId }) => postId)) } },
    select: { id: true, currentDecision: { select: { createdAt: true } } },
  });
  const settled = HashMap.fromIterable(
    Array.filterMap(posts, ({ id, currentDecision }) =>
      Option.map(
        Option.fromNullable(currentDecision),
        ({ createdAt }) => [id, Math.floor(createdAt.getTime() / MS_PER_SECOND)] as const,
      ),
    ),
  );

  return Array.map(
    conversations,
    ({ attrs, postId }) =>
      [
        connectViewReferenceKey(attrs),
        {
          title: null,
          description: null,
          siteName: null,
          imageUrl: null,
          settledAt: Option.getOrNull(HashMap.get(settled, postId)),
        } satisfies SlackReferenceResource,
      ] as const,
  );
});

export const loadReferenceResources = Effect.fn("connect.slack.referenceResources")(function* (
  options: WebResourcesOptions,
) {
  const web = yield* webResources(options);
  const conversations = yield* conversationResources(options.references);

  return Record.fromEntries([...web, ...conversations]);
});
