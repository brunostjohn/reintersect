import { PrismaService } from "@reintersect/database";
import { Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { BetterAuth } from "#services/index";

export interface EnsuredMember {
  readonly memberId: string;
  readonly created: boolean;
}

interface MembershipLookupOptions {
  readonly organizationId: string;
  readonly userId: string;
}

export const findActiveMembership = Effect.fn("workspaceDomains.findActiveMembership")(function* ({
  organizationId,
  userId,
}: MembershipLookupOptions) {
  const db = yield* PrismaService;

  return yield* db.member
    .findFirst({
      where: { organizationId, userId, deactivated: false },
      select: { id: true },
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to check workspace membership" })),
      Effect.map(Option.fromNullable),
      Effect.map(Option.map((row) => row.id)),
    );
});

interface EnsureOrganizationMemberOptions extends MembershipLookupOptions {
  readonly role: "member" | "admin" | "owner";
}

export const ensureOrganizationMember = Effect.fn("workspaceDomains.ensureOrganizationMember")(
  function* ({ organizationId, role, userId }: EnsureOrganizationMemberOptions) {
    const db = yield* PrismaService;
    const auth = yield* BetterAuth;

    const existing = yield* db.member
      .findFirst({
        where: { organizationId, userId },
        select: { id: true, deactivated: true },
      })
      .pipe(
        Effect.mapError(() => new DbError({ message: "Failed to check workspace membership" })),
        Effect.map(Option.fromNullable),
      );

    return yield* Option.match(existing, {
      onSome: (member) =>
        Effect.if(member.deactivated, {
          onTrue: () =>
            db.member.update({ where: { id: member.id }, data: { deactivated: false } }).pipe(
              Effect.mapError(
                () => new DbError({ message: "Failed to restore the workspace membership" }),
              ),
              Effect.as<EnsuredMember>({ memberId: member.id, created: true }),
            ),
          onFalse: () => Effect.succeed<EnsuredMember>({ memberId: member.id, created: false }),
        }),
      onNone: () =>
        auth.organisation.addMember({ organizationId, role, userId }).pipe(
          Effect.map((member): EnsuredMember => ({ memberId: member.id, created: true })),
          Effect.catchTag("BetterAuthError", (cause) =>
            Effect.gen(function* () {
              const adopted = yield* findActiveMembership({ organizationId, userId });

              return yield* Option.match(adopted, {
                onSome: (memberId) => Effect.succeed<EnsuredMember>({ memberId, created: false }),
                onNone: () => Effect.fail(cause),
              });
            }),
          ),
        ),
    });
  },
);
