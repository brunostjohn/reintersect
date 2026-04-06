import { HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Duration, Effect, Option } from "effect";
import { Api } from "@/api";
import { UnauthorizedError } from "@/errors/auth";

const guardPlaywright = !process.env.IN_PLAYWRIGHT
  ? Effect.fail(new UnauthorizedError({ message: "Test API is only available inside E2E tests" }))
  : Effect.void;

const DEFAULT_INVITE_EXPIRY_DAYS = 7;

export const TestApiLive = HttpApiBuilder.group(Api, "Test", (handlers) =>
  handlers
    .handle(
      "createTestMember",
      Effect.fn("test.createTestMember")(function* ({
        payload: { email, firstName, lastName, organizationId },
      }) {
        yield* guardPlaywright;
        const db = yield* PrismaService;

        const id = createId();

        yield* db.user
          .create({
            data: {
              id,
              email,
              normalizedEmail: email.toLowerCase(),
              emailVerified: true,
              name: `${firstName} ${lastName}`,
              firstName,
              lastName,
            },
          })
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to create test user" })));

        yield* db.member
          .create({
            data: {
              id: createId(),
              organizationId,
              userId: id,
              role: "member",
            },
          })
          .pipe(
            Effect.mapError(() => new GenericError({ message: "Failed to create test member" })),
          );

        return { email };
      }),
    )
    .handle(
      "createTestBareUser",
      Effect.fn("test.createTestBareUser")(function* ({ payload: { email } }) {
        yield* guardPlaywright;
        const db = yield* PrismaService;

        yield* db.user
          .create({
            data: {
              id: createId(),
              email,
              normalizedEmail: email.toLowerCase(),
              emailVerified: true,
              name: "",
            },
          })
          .pipe(
            Effect.mapError(() => new GenericError({ message: "Failed to create test bare user" })),
          );

        return { email };
      }),
    )
    .handle(
      "createTestInvite",
      Effect.fn("test.createTestInvite")(function* ({
        payload: { email, organizationId, inviterId, expiresAt },
      }) {
        yield* guardPlaywright;
        const db = yield* PrismaService;

        const id = createId();
        const expiresAtDate = expiresAt
          ? new Date(expiresAt)
          : new Date(Date.now() + Duration.toMillis(Duration.days(DEFAULT_INVITE_EXPIRY_DAYS)));

        yield* db.invitation
          .create({
            data: {
              id,
              organizationId,
              email,
              role: "member",
              status: "pending",
              expiresAt: expiresAtDate,
              inviterId,
            },
          })
          .pipe(
            Effect.mapError(
              () => new GenericError({ message: "Failed to create test invitation" }),
            ),
          );

        return { id, email, organizationId, expiresAt: expiresAtDate.getTime() };
      }),
    )
    .handle(
      "expireTestInvite",
      Effect.fn("test.expireTestInvite")(function* ({ payload: { id } }) {
        yield* guardPlaywright;
        const db = yield* PrismaService;

        yield* db.invitation
          .update({
            where: { id },
            data: { expiresAt: new Date(0) },
          })
          .pipe(
            Effect.mapError(
              () => new GenericError({ message: "Failed to expire test invitation" }),
            ),
          );

        return { id };
      }),
    )
    .handle(
      "acceptTestWaitlist",
      Effect.fn("test.acceptTestWaitlist")(function* ({ payload: { email } }) {
        yield* guardPlaywright;
        const db = yield* PrismaService;

        const waitlist = yield* db.waitlist.findFirst({ where: { email } }).pipe(
          Effect.andThen(Option.fromNullable),
          Effect.mapError(() => new GenericError({ message: "Failed to find waitlist entry" })),
        );

        yield* db.waitlist
          .update({
            where: { id: waitlist.id },
            data: { accepted: true, acceptedAt: new Date(), updatedAt: new Date() },
          })
          .pipe(
            Effect.mapError(() => new GenericError({ message: "Failed to accept waitlist entry" })),
          );

        return { email };
      }),
    )
    .handle(
      "getTestInviteByEmail",
      Effect.fn("test.getTestInviteByEmail")(function* ({ payload: { email } }) {
        yield* guardPlaywright;
        const db = yield* PrismaService;

        const invitation = yield* db.invitation
          .findFirst({ where: { email }, orderBy: { expiresAt: "desc" } })
          .pipe(
            Effect.andThen(Option.fromNullable),
            Effect.mapError(
              () => new GenericError({ message: "No invitation found for this email" }),
            ),
          );

        return {
          id: invitation.id,
          email: invitation.email,
          organizationId: invitation.organizationId,
          expiresAt: invitation.expiresAt.getTime(),
        };
      }),
    ),
);
