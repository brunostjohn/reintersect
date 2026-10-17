import type { ListUsableHostedRepositoriesOptions } from "./types";
import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { isAdminRole } from "#services/apps/registry/adminRoles";
import { HOSTED_REPOSITORY_SELECT, toHostedRepositoryRecord } from "./records";

export const listUsableHostedRepositories = Effect.fn("hostedRepositories.listUsable")(function* ({
  workspaceId,
  memberId,
  kind,
  appId,
  limit,
}: ListUsableHostedRepositoriesOptions) {
  const db = yield* PrismaService;

  const member = yield* db.member
    .findFirst({
      where: { id: memberId, organizationId: workspaceId, deactivated: false },
      select: { role: true },
    })
    .pipe(Effect.map(Option.fromNullable));

  if (Option.isNone(member)) return [];

  const ownOnly = !isAdminRole(member.value.role);
  const rows = yield* db.hostedRepository.findMany({
    where: {
      organizationId: workspaceId,
      status: { in: ["Active", "Moving"] },
      ...Option.match(kind, { onNone: () => ({}), onSome: (value) => ({ kind: value }) }),
      ...Option.match(appId, { onNone: () => ({}), onSome: (id) => ({ app: { id } }) }),
      ...(ownOnly && {
        OR: [{ createdByMemberId: memberId }, { app: { ownerMemberId: memberId } }],
      }),
    },
    select: HOSTED_REPOSITORY_SELECT,
    orderBy: [{ lastPushedAt: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }],
    take: limit,
  });

  yield* Effect.annotateCurrentSpan({
    "hosted_repository.list_own_only": ownOnly,
    "hosted_repository.list_count": rows.length,
  });

  return yield* Effect.forEach(rows, toHostedRepositoryRecord);
});
