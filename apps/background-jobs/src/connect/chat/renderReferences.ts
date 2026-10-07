import type { Prisma } from "@reintersect/database/generatedClient";
import type { ExternalReferenceDetails, WebReferenceDetails } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ChatReferenceResource, ChatScopeContext } from "#connect/chat/types";
import { PrismaService } from "@reintersect/database";
import { modelInputWidth } from "@reintersect/effect/imageVariants";
import {
  connectViewReferenceKey,
  parseWebReferenceUrl,
  referenceDetailsOfRecord,
  webRef,
} from "@reintersect/effect/schema";
import { backendUrl, viewAssetVariantPath, viewItemMediaPath } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Record, Schema } from "effect";

const ReferenceNodeAttrsSchema = Schema.Struct({
  provider: Schema.String,
  identifier: Schema.String,
  url: Schema.String,
});

export type ReferenceNodeAttrs = typeof ReferenceNodeAttrsSchema.Type;

const REFERENCE_NODE_TYPES: ReadonlyArray<unknown> = ["externalReference", "referenceBlock"];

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

export const documentNodes = (node: JSONContent): ReadonlyArray<JSONContent> => [
  node,
  ...Array.flatMap(node.content ?? [], documentNodes),
];

export const referenceNodes = (documents: ReadonlyArray<JSONContent>) =>
  Array.filter(Array.flatMap(documents, documentNodes), ({ type }) =>
    Array.contains(REFERENCE_NODE_TYPES, type),
  );

export const referenceAttrsOf = (documents: ReadonlyArray<JSONContent>) =>
  Array.filterMap(referenceNodes(documents), ({ attrs }) =>
    Schema.decodeUnknownOption(ReferenceNodeAttrsSchema)(attrs),
  );

const isWebDetails = (details: ExternalReferenceDetails): details is WebReferenceDetails =>
  details.provider === "web";

export interface WebReferenceResourcesOptions {
  readonly context: ChatScopeContext;
  readonly itemId: string;
  readonly references: ReadonlyArray<ReferenceNodeAttrs>;
}

interface LinkImageOptions extends Omit<WebReferenceResourcesOptions, "references"> {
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

export const loadWebReferenceResources = Effect.fn("connect.chat.webReferenceResources")(
  function* ({ context, itemId, references }: WebReferenceResourcesOptions) {
    const db = yield* PrismaService;

    const links = Array.filterMap(references, (attrs) =>
      pipe(
        Option.liftPredicate(attrs, ({ provider }) => provider === "web"),
        Option.flatMap(({ url }) => Option.fromNullable(parseWebReferenceUrl(url))),
        Option.map(({ identifier }) => ({ attrs, externalRef: webRef(identifier) })),
      ),
    );
    const orgId = context.sourcePeer.organizationId;

    if (!Array.isNonEmptyReadonlyArray(links) || orgId === null) {
      return Record.empty<string, ChatReferenceResource>();
    }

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

    return Record.fromEntries(
      Array.filterMap(links, ({ attrs, externalRef }) =>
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
              } satisfies ChatReferenceResource,
            ] as const,
        ),
      ),
    );
  },
);
