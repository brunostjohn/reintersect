import type { ConnectViewReferenceWhy, ConnectViewResources } from "@reintersect/effect/schema";
import type { ViewLinkResourcesOptions } from "./viewLinks";
import {
  REFERENCE_CONTEXT_POST_HOST_KEY,
  SHAREABLE_REFERENCE_CONTEXT_WHERE,
} from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import { DbError } from "#errors/index";
import { webLinksOf } from "./viewNodes";

type ViewItemReferenceWhy = ConnectViewResources["referenceWhy"][string];

interface HostLineKeyOptions {
  readonly externalRef: string;
  readonly itemId: string;
}

const hostLineKey = ({ externalRef, itemId }: HostLineKeyOptions) => `${itemId} ${externalRef}`;

export const loadViewReferenceWhy = Effect.fn("connect.view.referenceWhy")(function* ({
  context,
  items,
}: ViewLinkResourcesOptions) {
  const db = yield* PrismaService;

  const links = Array.flatMap(items, ({ id, content }) =>
    Array.map(webLinksOf(content), (link) => ({ ...link, itemId: id })),
  );

  if (!Array.isNonEmptyReadonlyArray(links)) return Record.empty<string, ViewItemReferenceWhy>();

  const itemIds = Array.dedupe(Array.map(items, ({ id }) => id));
  const rows = yield* db.referenceContext
    .findMany({
      where: {
        organizationId: context.circle.orgId,
        provider: "Web",
        externalRef: { in: Array.dedupe(Array.map(links, ({ externalRef }) => externalRef)) },
        OR: [
          { hostKey: REFERENCE_CONTEXT_POST_HOST_KEY, postId: { in: itemIds } },
          { hostKey: { in: itemIds } },
        ],
        ...SHAREABLE_REFERENCE_CONTEXT_WHERE,
      },
      select: { externalRef: true, hostKey: true, line: true, postId: true, quote: true },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared reference lines" })),
    );
  const lines = HashMap.fromIterable(
    Array.filterMap(rows, ({ externalRef, hostKey, line, postId, quote }) =>
      Option.map(
        Option.all({
          itemId: Option.fromNullable(
            hostKey === REFERENCE_CONTEXT_POST_HOST_KEY ? postId : hostKey,
          ),
          text: Option.fromNullable(line),
        }),
        ({ itemId, text }) =>
          [
            hostLineKey({ externalRef, itemId }),
            { line: text, quote } satisfies ConnectViewReferenceWhy,
          ] as const,
      ),
    ),
  );

  return pipe(
    links,
    Array.filterMap(({ attrs, externalRef, itemId }) =>
      Option.map(HashMap.get(lines, hostLineKey({ externalRef, itemId })), (why) => ({
        itemId,
        refKey: connectViewReferenceKey(attrs),
        why,
      })),
    ),
    Array.groupBy(({ itemId }) => itemId),
    Record.map(
      (itemLines): ViewItemReferenceWhy =>
        Record.fromEntries(Array.map(itemLines, ({ refKey, why }) => [refKey, why] as const)),
    ),
  );
});
