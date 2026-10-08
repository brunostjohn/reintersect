import { HttpApiBuilder, HttpServerResponse, KeyValueStore } from "@effect/platform";
import { GenericError } from "@reintersect/effect/errors";
import { buildScopedKey, Drizzle, RedisClientService } from "@reintersect/effect/services";
import { usesPublicEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Duration, Effect, Option, Schema } from "effect";
import { parse, stringify } from "superjson";
import { Api, FullAuthData, PartialAuthData } from "#api";
import { UnauthorizedError } from "#errors/index";
import {
  CurrentOrgAndMember,
  makeOrgAndMemberResolver,
  type OrgAndMember,
  OrgMiddlewareImpl,
  SessionAndUser,
} from "#middleware/index";
import { GetFeaturebaseJWT, GetIntercomJWT, GetMeilisearchJWT } from "#routes/member";
import {
  getTrialAwareCacheExpiry,
  SubscriptionSchema,
  selectUsableSubscription,
} from "#schema/index";
import { BetterAuth } from "#services/index";
import { workspaceAccess } from "#workspaceAccess/index";
import { findDismissedDomainJoinOffer, findDomainJoinOffer } from "#workspaceDomains/joinOffer";

const SubsCachedSchema = Schema.Struct({
  subscriptions: Schema.Array(SubscriptionSchema),
  activeSubscription: Schema.optional(SubscriptionSchema),
});
type SubsCached = typeof SubsCachedSchema.Type;

const AUTH_SUBS_CACHE_EXPIRY = Duration.days(1);

const getAuthSubsCacheExpiry = (activeSubscription: SubsCached["activeSubscription"]) =>
  activeSubscription
    ? getTrialAwareCacheExpiry(activeSubscription, AUTH_SUBS_CACHE_EXPIRY)
    : Option.none<Duration.Duration>();

export const UserApiLive = HttpApiBuilder.group(Api, "User", (handlers) =>
  handlers.handle(
    "getAuthData",
    Effect.fn("user.getAuthData")(
      function* ({ request }) {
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
              catch: (error) =>
                new GenericError({ message: "Failed to get session", cause: error }),
            }),
          ),
        );

        if (json === null) {
          return yield* new UnauthorizedError({ message: "No session found" });
        }

        const sessionUser = yield* Schema.decodeUnknown(SessionAndUser)(json).pipe(
          Effect.mapError(
            (e) => new GenericError({ message: "Failed to decode session", cause: e }),
          ),
        );
        const publicEmailDomain = usesPublicEmailDomain(sessionUser.user.email);

        const joinOfferEffect = findDomainJoinOffer({
          userId: sessionUser.user.id,
          email: sessionUser.user.email,
        }).pipe(
          Effect.map(Option.getOrNull),
          Effect.tapError((e) =>
            Effect.logWarning("Failed to look up the domain join offer", { cause: e }),
          ),
          Effect.orElseSucceed(() => null),
        );
        const dismissedJoinOfferEffect = findDismissedDomainJoinOffer({
          userId: sessionUser.user.id,
          email: sessionUser.user.email,
        }).pipe(
          Effect.map(Option.getOrNull),
          Effect.tapError((e) =>
            Effect.logWarning("Failed to look up the dismissed domain join offer", { cause: e }),
          ),
          Effect.orElseSucceed(() => null),
        );
        const workspaceAccessEffect = workspaceAccess({
          userId: sessionUser.user.id,
          email: sessionUser.user.email,
          cookieHeader: request.headers.cookie,
        }).pipe(
          Effect.map(Option.isSome),
          Effect.catchAll((cause) =>
            Effect.logWarning("Failed to check workspace access", { cause }).pipe(Effect.as(false)),
          ),
          Effect.catchAllDefect((cause) =>
            Effect.logError("Checking workspace access died", { cause }).pipe(Effect.as(false)),
          ),
        );

        const [domainJoinOffer, dismissedDomainJoinOffer, hasWorkspaceAccess] = yield* Effect.all(
          [joinOfferEffect, dismissedJoinOfferEffect, workspaceAccessEffect],
          { concurrency: "unbounded" },
        );

        const orgMemberSessionUser = yield* OrgMiddlewareImpl(
          () => Effect.succeed(sessionUser),
          makeOrgAndMemberResolver({ db, kv, redis }),
        )().pipe(
          Effect.map(Option.some),
          Effect.orElseSucceed(() => Option.none<OrgAndMember>()),
        );

        if (Option.isNone(orgMemberSessionUser)) {
          const hasOrganizations = yield* db.query.Member.findFirst({
            where: { deactivated: false, userId: sessionUser.user.id },
          }).pipe(
            Effect.map((existingMember) => !!existingMember),
            Effect.tapError((e) =>
              Effect.logError("Failed to check user organizations", { cause: e }),
            ),
            Effect.orElseSucceed(() => false),
          );

          return yield* HttpServerResponse.schemaJson(PartialAuthData)(
            PartialAuthData.make({
              hasOrganizations,
              domainJoinOffer,
              dismissedDomainJoinOffer,
              usesPublicEmailDomain: publicEmailDomain,
              workspaceAccess: hasWorkspaceAccess,
              session: sessionUser.session,
              user: sessionUser.user,
            }),
            {
              cookies: response?.cookies,
              headers: response?.headers,
              status: 200,
            },
          ).pipe(
            Effect.onError((e) => Effect.logError("Error getting auth data", { cause: e })),
            Effect.mapError(
              (e) => new GenericError({ message: "Failed to encode auth data", cause: e }),
            ),
          );
        }

        const { org, member, session, user } = orgMemberSessionUser.value;

        const subEffect = auth.subscription
          .list({
            customerType: "organization",
            referenceId: org.id,
          })
          .pipe(
            Effect.map((subs) => ({
              subscriptions: subs,
              activeSubscription: selectUsableSubscription(subs),
            })),
          );

        const subsCached = yield* redis
          .get(`${buildScopedKey("reintersect::{sessionData}::subsCached")}::${org.id}`)
          .pipe(
            Effect.withSpan("getCachedSubs"),
            Effect.map((v) => (v ? parse(v) : null)),
            Effect.map(Option.fromNullable),
            Effect.andThen(
              Option.match({
                onNone: () => Effect.succeed(Option.none<SubsCached>()),
                onSome: (v) =>
                  Schema.decodeUnknown(SubsCachedSchema)(v).pipe(
                    Effect.map(Option.some),
                    Effect.tapError((e) =>
                      Effect.logError("Failed to decode subs cached", { cause: e }),
                    ),
                    Effect.catchTag("ParseError", () => Effect.succeed(Option.none<SubsCached>())),
                  ),
              }),
            ),
            Effect.mapError(
              (e) => new GenericError({ message: "Failed to decode subs cached", cause: e }),
            ),
            Effect.tapError((e) => Effect.logError("Failed to decode subs cached", { cause: e })),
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

        if (Option.isNone(subsCached) && activeSubscription) {
          yield* Effect.logDebug("Setting subs cached", { subscriptions, activeSubscription });

          yield* getAuthSubsCacheExpiry(activeSubscription).pipe(
            Option.match({
              onNone: () => Effect.void,
              onSome: (expire) =>
                redis.set(
                  `${buildScopedKey("reintersect::{sessionData}::subsCached")}::${org.id}`,
                  stringify({ subscriptions, activeSubscription }),
                  { expire },
                ),
            }),
          );
        }

        return yield* HttpServerResponse.schemaJson(FullAuthData)(
          FullAuthData.make({
            session,
            user,
            org,
            member,
            domainJoinOffer,
            dismissedDomainJoinOffer,
            usesPublicEmailDomain: publicEmailDomain,
            workspaceAccess: hasWorkspaceAccess,
            featurebase,
            intercom,
            meilisearch,
            subscriptions,
            activeSubscription,
          }),
          {
            cookies: response?.cookies,
            headers: response?.headers,
            status: 200,
          },
        ).pipe(
          Effect.onError((e) => Effect.log("Error getting auth data", { cause: e })),
          Effect.mapError(
            (e) => new GenericError({ message: "Failed to encode auth data", cause: e }),
          ),
        );
      },
      Effect.onError((e) => Effect.logError("Failed to handle user.getAuthData", { cause: e })),
    ),
  ),
);
