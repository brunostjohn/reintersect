import type { Headers as EffectHeaders } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { decodeApiKeyMetadata } from "@reintersect/effect/schema";
import { Effect, Layer, Match, Option } from "effect";
import { UnauthorizedError } from "#errors/index";
import {
  ReadWriteApiKeyMiddleware,
  ReadWriteApiKeyRpcMiddleware,
} from "#middleware/apiKey/readWrite/definition";
import { assertApiKeyAccess } from "#middleware/apiKey/shared";
import { BILLABLE_SUBSCRIPTION_STATUSES } from "#schema/index";
import { BetterAuth } from "#services/index";
import { extractHeaders } from "#utils";

export const ReadWriteApiKeyMiddlewareImpl = (auth: BetterAuth, db: PrismaService) =>
  Effect.fn("readWriteApiKey.middleware.impl")(function* ({
    headers: headersMaybe,
  }: {
    headers?: EffectHeaders.Headers;
  } = {}) {
    const headers = yield* extractHeaders(headersMaybe);
    const apiKey = headers.get("x-reintersect-api-key");

    if (!apiKey) {
      return yield* Effect.fail(new UnauthorizedError({ message: "API key is required" }));
    }

    const { valid, error, key } = yield* auth.apiKey.verify({ key: apiKey }).pipe(
      Effect.catchTags({
        BetterAuthError: () =>
          Effect.fail(new GenericError({ message: "An unexpected error occurred" })),
      }),
    );

    if (!valid && error) {
      const errorToUse = Match.value(error).pipe(
        Match.when(
          { code: "INVALID_API_KEY" },
          () => new UnauthorizedError({ message: "Your API key is invalid" }),
        ),
        Match.when(
          { code: "KEY_NOT_FOUND" },
          () => new UnauthorizedError({ message: "We couldn't find your API key" }),
        ),
        Match.orElse(() => new GenericError({ message: "An unexpected error occurred" })),
      );

      return yield* Effect.fail(errorToUse);
    }

    if (!(valid || error)) {
      return yield* Effect.fail(new GenericError({ message: "An unexpected error occurred" }));
    }

    if (!key) {
      return yield* Effect.fail(new GenericError({ message: "An unexpected error occurred" }));
    }

    const { metadata, id, referenceId } = key;

    const { access, memberId } = yield* decodeApiKeyMetadata(metadata).pipe(
      Effect.catchTag(
        "ParseError",
        () => new GenericError({ message: "An unexpected error occurred" }),
      ),
    );

    yield* assertApiKeyAccess(access, "readWrite");

    const user = yield* db.user
      .findUnique({
        where: {
          id: referenceId,
          apikeys: {
            some: {
              id: id,
            },
          },
          members: {
            some: {
              id: memberId,
            },
          },
        },
      })
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.catchTags({
          NoSuchElementException: () =>
            Effect.fail(new UnauthorizedError({ message: "We couldn't find your API key" })),
          PrismaConnectionError: () =>
            Effect.fail(new GenericError({ message: "An unexpected error occurred" })),
        }),
      );

    const { organization, ...member } = yield* db.member
      .findUnique({
        where: {
          id: memberId,
        },
        include: {
          organization: true,
        },
      })
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.catchTags({
          NoSuchElementException: () =>
            Effect.fail(new UnauthorizedError({ message: "We couldn't find your member" })),
          PrismaConnectionError: () =>
            Effect.fail(new GenericError({ message: "An unexpected error occurred" })),
        }),
      );

    yield* db.subscription
      .findFirst({
        where: {
          referenceId: organization.id,
          OR: [
            {
              status: { in: [...BILLABLE_SUBSCRIPTION_STATUSES] },
            },
            {
              status: "trialing",
              trialEnd: {
                gt: new Date(),
              },
            },
          ],
        },
      })
      .pipe(
        Effect.andThen(Option.fromNullable),
        Effect.catchTags({
          NoSuchElementException: () =>
            Effect.fail(
              new UnauthorizedError({
                message: "You need a paid subscription to access this resource",
              }),
            ),
          PrismaConnectionError: () =>
            Effect.fail(new GenericError({ message: "An unexpected error occurred" })),
        }),
      );

    return yield* Effect.succeed({
      paid: true,
      access,
      user,
      member,
      org: organization,
    });
  });

export const ReadWriteApiKeyMiddlewareLive = Layer.effect(
  ReadWriteApiKeyMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const db = yield* PrismaService;

    const middleware = ReadWriteApiKeyMiddlewareImpl(auth, db);

    return middleware();
  }),
);

export const ReadWriteApiKeyRpcMiddlewareLive = Layer.effect(
  ReadWriteApiKeyRpcMiddleware,
  Effect.gen(function* () {
    const auth = yield* BetterAuth;
    const db = yield* PrismaService;

    const middleware = ReadWriteApiKeyMiddlewareImpl(auth, db);

    return ReadWriteApiKeyRpcMiddleware.of(middleware);
  }),
);
