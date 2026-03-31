import { Headers, HttpApiBuilder, HttpServerResponse, KeyValueStore } from "@effect/platform";
import { Drizzle } from "@reintersect/effect";
import { GenericError } from "@reintersect/effect/errors";
import { RedisClientService } from "@reintersect/effect/services";
import { Duration, Effect, Option, pipe, Schema } from "effect";
import { Api, FullAuthData, PartialAuthData } from "@/api";
import { UnauthorizedError } from "@/errors";
import {
  CurrentOrgAndMember,
  type OrgAndMember,
  OrgMiddlewareImpl,
  SessionAndUser,
} from "@/middleware";
import { GetFeaturebaseJWT, GetIntercomJWT, GetMeilisearchJWT } from "@/routes/member";
import { BetterAuth } from "@/services";

export const UserApiLive = HttpApiBuilder.group(Api, "User", (handlers) =>
  handlers.handle(
    "getAuthData",
    Effect.fn("user.getAuthData")(
      function* () {
        const auth = yield* BetterAuth;
        const db = yield* Drizzle;
        const redis = yield* RedisClientService;
        const kv = yield* KeyValueStore.KeyValueStore;

        // we're doing this bullshit because better auth needs to be able to
        // refresh its token
        const { response, json } = yield* auth.session.getAsResponse().pipe(
          Effect.andThen((r) =>
            Effect.tryPromise({
              try: async () => ({
                response: HttpServerResponse.fromWeb(await r.clone()),
                json: await r.json(),
              }),
              catch: (error) => new GenericError({ message: "Failed to get session" }),
            }),
          ),
        );

        // and yeah you guessed it we getting the token here
        const setCookie = pipe(response.headers, Headers.get("Set-Cookie"));

        yield* Effect.logDebug("Set-Cookie", {
          setCookie,
          headers: response?.headers,
          cookies: response?.cookies,
        });

        if (json === null) {
          return yield* Effect.fail(new UnauthorizedError({ message: "No session found" }));
        }

        const sessionUser = yield* Schema.decodeUnknown(SessionAndUser)(json).pipe(
          Effect.mapError(() => new GenericError({ message: "Failed to decode session" })),
        );

        const orgMemberSessionUser = yield* OrgMiddlewareImpl(db, redis, kv, () =>
          Effect.succeed(sessionUser),
        )().pipe(
          Effect.map(Option.some),
          Effect.catchAll(() => Effect.succeed(Option.none<OrgAndMember>())),
        );

        if (Option.isNone(orgMemberSessionUser)) {
          return yield* HttpServerResponse.schemaJson(PartialAuthData)(
            {
              _tag: "Partial" as const,
              session: sessionUser.session,
              user: sessionUser.user,
            },
            {
              cookies: response?.cookies,
              headers: response?.headers,
              status: 200,
            },
          ).pipe(
            Effect.onError((e) => Effect.logError("Error getting auth data", { cause: e })),
            Effect.mapError(() => new GenericError({ message: "Failed to encode auth data" })),
          );
        }

        const { org, member, session, user } = orgMemberSessionUser.value;

        const subEffect = auth.subscription
          .list({
            customerType: "organization",
            referenceId: org.id,
          })
          .pipe(
            Effect.map((subs) => {
              const activeSub = subs.find((sub) => sub.status === "active");
              const pastDueSub = subs.find((sub) => sub.status === "past_due");
              const sub = activeSub ?? pastDueSub;

              return { subscriptions: subs, activeSubscription: sub };
            }),
          );

        const subsCached = yield* redis
          .get(`reintersect::{sessionData}::subsCached::${org.id}`)
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.map(
              Option.andThen((v) => JSON.parse(v) as Effect.Effect.Success<typeof subEffect>),
            ),
          );

        const featurebaseEffect = GetFeaturebaseJWT().pipe(
          Effect.provideService(CurrentOrgAndMember, orgMemberSessionUser.value),
          Effect.onError((e) => Effect.log("Error getting featurebase", { cause: e })),
        );
        const intercomEffect = GetIntercomJWT().pipe(
          Effect.provideService(CurrentOrgAndMember, orgMemberSessionUser.value),
          Effect.onError((e) => Effect.log("Error getting intercom", { cause: e })),
        );
        const meilisearchEffect = GetMeilisearchJWT().pipe(
          Effect.provideService(CurrentOrgAndMember, orgMemberSessionUser.value),
          Effect.onError((e) => Effect.log("Error getting meilisearch", { cause: e })),
        );

        const [featurebase, intercom, meilisearch, { subscriptions, activeSubscription }] =
          yield* Effect.all(
            [
              featurebaseEffect,
              intercomEffect,
              meilisearchEffect,
              Option.isSome(subsCached) ? Effect.succeed(subsCached.value) : subEffect,
            ],
            {
              concurrency: "unbounded",
            },
          );

        if (Option.isNone(subsCached)) {
          yield* Effect.logDebug("Setting subs cached", { subscriptions, activeSubscription });

          yield* redis.set(
            `reintersect::{sessionData}::subsCached::${org.id}`,
            JSON.stringify({ subscriptions, activeSubscription }),
            {
              expire: Duration.days(1),
            },
          );
        }

        return yield* HttpServerResponse.schemaJson(FullAuthData)(
          {
            _tag: "Full" as const,
            session,
            user,
            org,
            member,
            featurebase,
            intercom,
            meilisearch,
            subscriptions,
            activeSubscription,
          },
          {
            cookies: response?.cookies,
            headers: response?.headers,
            status: 200,
          },
        ).pipe(
          Effect.onError((e) => Effect.log("Error getting auth data", { cause: e })),
          Effect.mapError(() => new GenericError({ message: "Failed to encode auth data" })),
        );
      },
      Effect.onError((e) => Effect.logError("Failed to handle user.getAuthData", { cause: e })),
    ),
  ),
);
