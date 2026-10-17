import type { ProcessBackfillOptions } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { teamHead, teamHeadSelect } from "@reintersect/database/turnState";
import { Array, Effect, Option } from "effect";
import { workspaceFilter } from "./mediaDiscovery";

export const processCircleMissingPeeks = Effect.fn("backfills.publicCirclePeekRows.process")(
  function* (request: ProcessBackfillOptions) {
    const db = yield* PrismaService;

    yield* Effect.annotateCurrentSpan("teamId", request.target.id);

    const circle = yield* db.team
      .findFirst({
        where: { AND: [{ id: request.target.id }, { orgId: workspaceFilter(request.scope) }] },
        select: { id: true, orgId: true, visibility: true, ...teamHeadSelect },
      })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(circle)) {
      return { status: "skipped", reason: "missing_or_out_of_scope" } as const;
    }

    if (circle.value.visibility !== "public") {
      return { status: "skipped", reason: "not_public" } as const;
    }

    const missing = yield* db.member.findMany({
      where: {
        organizationId: circle.value.orgId,
        deactivated: false,
        createdAt: { lte: request.cutoff },
        teamMember: { none: { teamId: circle.value.id } },
      },
      select: { id: true },
    });

    if (missing.length === 0) return { status: "skipped", reason: "already_complete" } as const;

    const head = teamHead(circle.value);
    const created = yield* db.$transaction(
      Effect.gen(function* () {
        const memberships = yield* db.teamMember.createManyAndReturn({
          data: Array.map(missing, ({ id }) => ({
            id: createId(),
            teamId: circle.value.id,
            memberId: id,
            role: "member" as const,
            disabled: false,
            notificationMode: "all" as const,
            joinedAt: null,
          })),
          skipDuplicates: true,
          select: { id: true },
        });

        yield* db.teamMemberReadState.createMany({
          data: Array.map(memberships, ({ id }) => ({
            id,
            chatReadEntryId: head.latestStreamEntryId,
            lastSeenActivityId: head.latestActivityId,
          })),
        });

        return memberships.length;
      }),
    );

    return { status: "succeeded", metrics: { rowsCreated: created } } as const;
  },
);
