import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { Paid } from "#middleware/paid/definition";

export interface WorkspaceMemberPaidOptions {
  readonly organizationId: string;
  readonly member: { readonly id: string } | { readonly userId: string };
}

export const workspaceMemberPaid = Effect.fn("connect.workspaceMemberPaid")(function* ({
  organizationId,
  member,
}: WorkspaceMemberPaidOptions) {
  const db = yield* PrismaService;

  const row = yield* db.member
    .findFirst({
      where: { ...member, organizationId, deactivated: false },
      select: {
        id: true,
        role: true,
        userId: true,
        createdAt: true,
        organization: { select: { name: true } },
        user: { select: { id: true, email: true, firstName: true, lastName: true, image: true } },
      },
    })
    .pipe(Effect.mapError(() => new DbError({ message: "Failed to load the workspace member" })));

  return Option.map(
    Option.fromNullable(row),
    ({ organization, user, ...found }) =>
      new Paid({
        paid: true,
        org: { id: organizationId, name: organization.name },
        member: { ...found, organizationId },
        session: { userId: user.id, activeOrganizationId: organizationId },
        user,
      }),
  );
});
