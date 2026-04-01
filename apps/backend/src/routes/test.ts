import { HttpApiBuilder } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { Api } from "@/api";
import { UnauthorizedError } from "@/errors/auth";

export const TestApiLive = HttpApiBuilder.group(Api, "Test", (handlers) =>
  handlers.handle(
    "createTestMember",
    Effect.fn("test.createTestMember")(function* ({
      payload: { email, firstName, lastName, organizationId },
    }) {
      if (!process.env.IN_PLAYWRIGHT) {
        return yield* Effect.fail(
          new UnauthorizedError({ message: "Test API is only available inside E2E tests" }),
        );
      }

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
        .pipe(Effect.mapError(() => new GenericError({ message: "Failed to create test member" })));

      return { email };
    }),
  ),
);
