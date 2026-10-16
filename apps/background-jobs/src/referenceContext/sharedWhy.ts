import type { ConnectViewReferenceWhy } from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import { PrismaService } from "@reintersect/database";
import { connectViewReferenceKey } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import {
  REFERENCE_CONTEXT_POST_HOST_KEY,
  SHAREABLE_REFERENCE_CONTEXT_WHERE,
} from "#exports/memorySync";
import { referenceLink } from "#memory/referenceLink";

export interface LoadSharedReferenceWhyOptions {
  readonly commentId: string | null;
  readonly postId: string | null;
  readonly references: ReadonlyArray<ExternalReferenceAttrs>;
}

export const loadSharedReferenceWhy = Effect.fn("referenceContext.sharedWhy")(function* ({
  commentId,
  postId,
  references,
}: LoadSharedReferenceWhyOptions) {
  const db = yield* PrismaService;

  if (!Array.isNonEmptyReadonlyArray(references))
    return Record.empty<string, ConnectViewReferenceWhy>();

  const rows = yield* db.referenceContext.findMany({
    where: {
      ...(commentId === null
        ? { postId, hostKey: REFERENCE_CONTEXT_POST_HOST_KEY }
        : { commentId }),
      ...SHAREABLE_REFERENCE_CONTEXT_WHERE,
    },
    select: { externalRef: true, line: true, provider: true, quote: true },
  });
  const byRef = HashMap.fromIterable(
    Array.filterMap(rows, ({ externalRef, line, provider, quote }) =>
      Option.map(
        Option.fromNullable(line),
        (text) =>
          [
            externalRef,
            {
              line: text,
              quote: provider === "Web" ? quote : null,
            } satisfies ConnectViewReferenceWhy,
          ] as const,
      ),
    ),
  );

  return pipe(
    references,
    Array.filterMap((attrs) =>
      pipe(
        referenceLink({ appOrigins: [appUrl], form: "block", node: attrs, url: attrs.url }),
        Option.flatMap(({ externalRef }) => HashMap.get(byRef, externalRef)),
        Option.map((why) => [connectViewReferenceKey(attrs), why] as const),
      ),
    ),
    Record.fromEntries,
  );
});
