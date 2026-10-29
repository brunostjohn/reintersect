import type { ProcessBackfillOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { connectionKindLock } from "@reintersect/database/circleChat";
import { CHAT_CAPABLE_PEER_SELECT } from "@reintersect/database/circleChat/prisma";
import { Effect, Option } from "effect";
import { requestRegateQuietly } from "#stories/regate/requests";
import { workspaceFilter } from "./mediaDiscovery";

export const processConnectedCircleKind = Effect.fn("backfills.connectCircleKindAlign.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("teamId", request.target.id);

    const circle = yield* db.team
      .findFirst({
        where: { AND: [{ id: request.target.id }, { orgId: workspaceFilter(request.scope) }] },
        select: {
          id: true,
          orgId: true,
          kind: true,
          connectPeer: { select: CHAT_CAPABLE_PEER_SELECT },
        },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(circle)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    const lock = connectionKindLock(circle.value);

    if (Option.isNone(lock)) return { status: "skipped", reason: "not_connected" } as const;
    if (lock.value === circle.value.kind) {
      return { status: "skipped", reason: "already_aligned" } as const;
    }

    const { count } = yield* db.team.updateMany({
      where: { id: circle.value.id, kind: circle.value.kind },
      data: { kind: lock.value },
    });

    if (count === 0) return { status: "skipped", reason: "changed_concurrently" } as const;

    yield* requestRegateQuietly({
      organizationId: circle.value.orgId,
      scope: { _tag: "circle", teamId: circle.value.id },
    });

    return {
      status: "succeeded",
      metrics: { toChat: lock.value === "chat" ? 1 : 0, toPosts: lock.value === "posts" ? 1 : 0 },
    } as const;
  },
);
