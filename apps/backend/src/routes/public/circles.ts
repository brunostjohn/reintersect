import { HttpApiBuilder } from "@effect/platform";
import { ReintersectApi } from "@reintersect/api";
import { CurrentReintersectApiPrincipal } from "@reintersect/api/server";
import { PrismaService } from "@reintersect/database";
import { Effect, Option, pipe } from "effect";
import { loadAccessibleCircle, requireCursor } from "@/public/access";
import { toReintersectCircle } from "@/public/dto";
import { internalError } from "@/public/errors";
import {
  nextPageCursor,
  pageRows,
  prismaCursor,
  REINTERSECT_API_DEFAULT_PAGE_SIZE,
} from "@/public/pagination";

export const ReintersectCirclesApiLive = HttpApiBuilder.group(
  ReintersectApi,
  "circles",
  (handlers) =>
    handlers
      .handle(
        "list",
        Effect.fn("reintersectApi.circles.list")(function* ({ urlParams }) {
          const principal = yield* CurrentReintersectApiPrincipal;
          const db = yield* PrismaService;

          const limit = urlParams.limit ?? REINTERSECT_API_DEFAULT_PAGE_SIZE;
          const access = {
            orgId: principal.workspaceId,
            teamMembers: { some: { memberId: principal.memberId, disabled: false } },
          } as const;

          yield* pipe(
            Option.fromNullable(urlParams.cursor),
            Option.map((cursor) =>
              requireCursor(
                cursor,
                db.team
                  .findFirst({ where: { ...access, id: cursor }, select: { id: true } })
                  .pipe(
                    Effect.catchTag("PrismaConnectionError", () =>
                      Effect.fail(internalError("The circle cursor could not be validated.")),
                    ),
                  ),
              ),
            ),
            Effect.transposeOption,
            Effect.asVoid,
          );

          const rows = yield* db.team
            .findMany({
              where: access,
              orderBy: { id: "desc" },
              take: limit + 1,
              ...prismaCursor(urlParams.cursor),
            })
            .pipe(
              Effect.catchTag("PrismaConnectionError", () =>
                Effect.fail(internalError("The circles could not be loaded.")),
              ),
            );
          const items = yield* Effect.forEach(pageRows(rows, limit), toReintersectCircle, {
            concurrency: 8,
          });

          return { items, nextCursor: nextPageCursor(rows, limit) };
        }),
      )
      .handle(
        "get",
        Effect.fn("reintersectApi.circles.get")(function* ({ path }) {
          const principal = yield* CurrentReintersectApiPrincipal;

          const circle = yield* loadAccessibleCircle(path.slug, principal);

          return yield* toReintersectCircle(circle);
        }),
      ),
);
