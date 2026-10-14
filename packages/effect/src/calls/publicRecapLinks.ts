import { PrismaService } from "@reintersect/database";
import { Array, Clock, Effect, Option, pipe } from "effect";
import { parsePublicRecapUrl } from "#schema/externalReferences/reintersectCall";
import { verifyRecapToken } from "./recap";

export const PUBLIC_RECAP_LINKS_RESOLVED_MAX = 20;

const TOKEN_LOOKUP_CONCURRENCY = 4;

export interface PublicRecapLinkPostIdsOptions {
  readonly links: ReadonlyArray<string>;
  readonly shareOrigin: string;
  readonly organizationId?: string;
}

export const resolvePublicRecapLinkPostIds = Effect.fn("calls.publicRecapLinks.postIds")(
  function* ({ links, shareOrigin, organizationId }: PublicRecapLinkPostIdsOptions) {
    const db = yield* PrismaService;

    const nowMs = yield* Clock.currentTimeMillis;
    const tokens = pipe(
      links,
      Array.filterMap((link) =>
        Option.fromNullable(parsePublicRecapUrl(link, { extraOrigins: [shareOrigin] })),
      ),
      Array.map(({ token }) => token),
      Array.dedupe,
      Array.take(PUBLIC_RECAP_LINKS_RESOLVED_MAX),
    );
    const callIds = yield* Effect.forEach(
      tokens,
      (token) =>
        verifyRecapToken({ token, nowMs }).pipe(
          Effect.map(({ callId }) => Option.some(callId)),
          Effect.catchTag("CallRecapUnavailableError", () => Effect.succeedNone),
        ),
      { concurrency: TOKEN_LOOKUP_CONCURRENCY },
    ).pipe(Effect.map(Array.getSomes));

    if (Array.isEmptyReadonlyArray(callIds)) return Array.empty<string>();

    const calls = yield* db.call.findMany({
      where: {
        id: { in: callIds },
        ...(organizationId === undefined ? {} : { organizationId }),
      },
      select: { postId: true },
    });

    return Array.dedupe(Array.filterMap(calls, ({ postId }) => Option.fromNullable(postId)));
  },
);
