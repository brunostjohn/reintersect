import type { Prisma } from "@reintersect/database/generatedClient";
import type {
  AdjustTeamHeadCountersOptions,
  AdvanceReadStateOptions,
  AdvanceTeamHeadOptions,
} from "#turnState/circleStatePrisma";
import { PrismaService } from "@reintersect/database/effect";
import { Array, Effect, Schema } from "effect";
import {
  adjustTeamHeadCountersSql,
  advanceReadStateSql,
  advanceTeamHeadSql,
  ensureMemberPresenceSql,
  ensureTeamHeadSql,
  ensureTeamMemberReadStateSql,
} from "#turnState/circleStatePrisma";
import { CreatedRowsSchema } from "#turnState/prisma";

export const ensureTeamHeadMany = Effect.fn("turnState.ensureTeamHeadMany")(function* (
  teamIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(teamIds)) return 0;

  const rows = yield* db.$queryRaw(ensureTeamHeadSql(teamIds));

  return Schema.decodeUnknownSync(CreatedRowsSchema)(rows)[0].created;
});

export const ensureTeamHead = Effect.fn("turnState.ensureTeamHead")(function* (teamId: string) {
  const created = yield* ensureTeamHeadMany([teamId]);

  return created > 0;
});

export const advanceTeamHead = Effect.fn("turnState.advanceTeamHead")(function* (
  options: AdvanceTeamHeadOptions,
) {
  const db = yield* PrismaService;

  yield* ensureTeamHead(options.teamId);

  const advanced = yield* db.$executeRaw(advanceTeamHeadSql(options));

  return advanced > 0;
});

export const adjustTeamHeadCounters = Effect.fn("turnState.adjustTeamHeadCounters")(function* (
  options: AdjustTeamHeadCountersOptions,
) {
  const db = yield* PrismaService;

  yield* ensureTeamHead(options.teamId);

  const adjusted = yield* db.$executeRaw(adjustTeamHeadCountersSql(options));

  return adjusted > 0;
});

export interface UpdateTeamHeadOptions {
  readonly teamId: string;
  readonly where?: Omit<Prisma.TeamHeadWhereInput, "id">;
  readonly data: Omit<Prisma.TeamHeadUncheckedUpdateManyInput, "id" | "createdAt" | "updatedAt">;
}

export const updateTeamHead = Effect.fn("turnState.updateTeamHead")(function* ({
  teamId,
  where,
  data,
}: UpdateTeamHeadOptions) {
  const db = yield* PrismaService;

  yield* ensureTeamHead(teamId);

  const updated = yield* db.teamHead.updateMany({ where: { ...where, id: teamId }, data });

  return updated.count;
});

export const ensureTeamMemberReadStateMany = Effect.fn("turnState.ensureTeamMemberReadStateMany")(
  function* (teamMemberIds: ReadonlyArray<string>) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(teamMemberIds)) return 0;

    const rows = yield* db.$queryRaw(ensureTeamMemberReadStateSql(teamMemberIds));

    return Schema.decodeUnknownSync(CreatedRowsSchema)(rows)[0].created;
  },
);

export const ensureTeamMemberReadState = Effect.fn("turnState.ensureTeamMemberReadState")(
  function* (teamMemberId: string) {
    const created = yield* ensureTeamMemberReadStateMany([teamMemberId]);

    return created > 0;
  },
);

export const advanceReadState = Effect.fn("turnState.advanceReadState")(function* (
  options: AdvanceReadStateOptions,
) {
  const db = yield* PrismaService;

  yield* ensureTeamMemberReadState(options.teamMemberId);

  const advanced = yield* db.$executeRaw(advanceReadStateSql(options));

  return advanced > 0;
});

export interface UpdateTeamMemberReadStateManyOptions {
  readonly teamMemberIds: ReadonlyArray<string>;
  readonly where?: Omit<Prisma.TeamMemberReadStateWhereInput, "id">;
  readonly data: Omit<Prisma.TeamMemberReadStateUncheckedUpdateManyInput, "id" | "updatedAt">;
}

export const updateTeamMemberReadStateMany = Effect.fn("turnState.updateTeamMemberReadStateMany")(
  function* ({ teamMemberIds, where, data }: UpdateTeamMemberReadStateManyOptions) {
    const db = yield* PrismaService;

    if (Array.isEmptyReadonlyArray(teamMemberIds)) return 0;

    yield* ensureTeamMemberReadStateMany(teamMemberIds);

    const updated = yield* db.teamMemberReadState.updateMany({
      where: { ...where, id: { in: [...teamMemberIds] } },
      data,
    });

    return updated.count;
  },
);

export const ensureMemberPresenceMany = Effect.fn("turnState.ensureMemberPresenceMany")(function* (
  memberIds: ReadonlyArray<string>,
) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(memberIds)) return 0;

  const rows = yield* db.$queryRaw(ensureMemberPresenceSql(memberIds));

  return Schema.decodeUnknownSync(CreatedRowsSchema)(rows)[0].created;
});

export const ensureMemberPresence = Effect.fn("turnState.ensureMemberPresence")(function* (
  memberId: string,
) {
  const created = yield* ensureMemberPresenceMany([memberId]);

  return created > 0;
});

export interface UpdateMemberPresenceManyOptions {
  readonly memberIds: ReadonlyArray<string>;
  readonly where?: Omit<Prisma.MemberPresenceWhereInput, "id">;
  readonly data: Omit<Prisma.MemberPresenceUncheckedUpdateManyInput, "id" | "updatedAt">;
}

export const updateMemberPresenceMany = Effect.fn("turnState.updateMemberPresenceMany")(function* ({
  memberIds,
  where,
  data,
}: UpdateMemberPresenceManyOptions) {
  const db = yield* PrismaService;

  if (Array.isEmptyReadonlyArray(memberIds)) return 0;

  yield* ensureMemberPresenceMany(memberIds);

  const updated = yield* db.memberPresence.updateMany({
    where: { ...where, id: { in: [...memberIds] } },
    data,
  });

  return updated.count;
});
