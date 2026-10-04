import type { Headers } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import { Array, Clock, Effect, Either, HashMap, Option } from "effect";
import { DbError } from "#errors/index";
import { bulkInviteMembersCore } from "#routes/member";

export const DISCORD_EMAIL_INVITE_CHUNK_SIZE = 50;

const dbFailure = (message: string) => () => new DbError({ message });

export interface DiscordEmailInvite {
  readonly personId: string;
  readonly email: string;
}

export interface SendDiscordEmailInvitesOptions {
  readonly organizationId: string;
  readonly invites: ReadonlyArray<DiscordEmailInvite>;
  readonly headers: Headers.Headers;
}

export const sendDiscordEmailInvites = Effect.fn("chatImport.discord.sendEmailInvites")(function* ({
  organizationId,
  invites,
  headers,
}: SendDiscordEmailInvitesOptions) {
  const db = yield* PrismaService;

  if (invites.length === 0) return { invited: [], failed: [] };

  yield* db
    .$executeRaw(Prisma.sql`
      INSERT INTO "ChatImportPersonContact" ("personId", "email", "createdAt", "updatedAt")
      SELECT v.person_id, v.email, (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
      FROM unnest(
        ${Array.map(invites, ({ personId }) => personId)}::text[],
        ${Array.map(invites, ({ email }) => email)}::text[]
      ) AS v(person_id, email)
      ON CONFLICT ("personId") DO UPDATE
      SET "email" = EXCLUDED."email", "updatedAt" = (now() AT TIME ZONE 'UTC')
    `)
    .pipe(Effect.mapError(dbFailure("Failed to save the typed emails")));

  const now = new Date(yield* Clock.currentTimeMillis);
  const pendingInvitations = yield* db.invitation
    .findMany({
      where: {
        organizationId,
        email: { in: Array.map(invites, ({ email }) => email) },
        status: "pending",
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: "asc" },
      select: { id: true, email: true },
    })
    .pipe(Effect.mapError(dbFailure("Failed to load the pending invitations")));
  const pendingByEmail = HashMap.fromIterable(
    Array.map(pendingInvitations, ({ email, id }) => [email, id] as const),
  );

  const outcomes = yield* Effect.forEach(
    Array.chunksOf(
      Array.dedupe(
        Array.filterMap(invites, ({ email }) =>
          Option.liftPredicate(email, (address) => !HashMap.has(pendingByEmail, address)),
        ),
      ),
      DISCORD_EMAIL_INVITE_CHUNK_SIZE,
    ),
    (chunk) =>
      bulkInviteMembersCore({
        emails: chunk,
        headers,
        landingPath: "/",
        recreatePendingInvitation: false,
      }),
  );

  const invitationByEmail = HashMap.union(
    pendingByEmail,
    HashMap.fromIterable(
      Array.flatMap(outcomes, ({ invitations }) =>
        Array.map(invitations, ({ email, id }) => [email, id] as const),
      ),
    ),
  );
  const failureByEmail = HashMap.fromIterable(
    Array.flatMap(outcomes, ({ failures }) =>
      Array.map(failures, ({ email, reason }) => [email, reason] as const),
    ),
  );
  const [failed, invited] = Array.partitionMap(invites, ({ personId, email }) =>
    Option.match(HashMap.get(invitationByEmail, email), {
      onNone: () =>
        Either.left({
          personId,
          reason: Option.getOrElse(
            HashMap.get(failureByEmail, email),
            () => "Failed to create invitation",
          ),
        }),
      onSome: (invitationId) => Either.right({ personId, invitationId }),
    }),
  );

  return { invited, failed };
});
