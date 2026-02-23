import type { Headers as EffectHeaders } from "@effect/platform";
import type { TokenSearchRules } from "meilisearch";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { Drizzle } from "@reintersect/effect-services";
import { Array, Config, Duration, Effect, Layer, Option, pipe, Redacted } from "effect";
import { sign } from "jsonwebtoken";
import { Api } from "@/api";
import { sendOrgInviteEmail } from "@/emails";
import { BetterAuthError, DbError, GenericError, MeilisearchError } from "@/errors";
import { CurrentOrgAndMember, CurrentPaid, PaidMiddlewareLive } from "@/middleware";
import { MemberRPC } from "@/rpc";
import {
  BetterAuth,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  S3Service,
} from "@/services";
import {
  appUrl,
  assert,
  createFeaturebaseHash,
  createIntercomHash,
  generateMeilisearchToken,
  uploadUserImage,
} from "@/utils";

export const MemberApiLive = HttpApiBuilder.group(Api, "Members", (handlers) =>
  handlers
    .handle(
      "featurebaseSSORedirect",
      Effect.fn("member.featurebaseSSORedirect")(
        function* ({ urlParams: { return_to, justReturnToken } }) {
          const { user } = yield* CurrentPaid;
          const auth = yield* BetterAuth;
          const { getFile } = yield* S3Service;
          const posthog = yield* PosthogService;

          const userData = {
            companies: yield* auth.organisation.list().pipe(
              Effect.andThen(
                Array.map(({ id, name, createdAt }) => ({
                  createdAt: createdAt.toISOString(),
                  id,
                  name,
                })),
              ),
            ),
            email: user.email,
            name: `${user.firstName} ${user.lastName}`,
            profilePicture: user.image
              ? yield* getFile({ cdn: "apollo", key: user.image })
              : undefined,
            userId: user.id,
          };

          const jwtSecret = yield* Config.redacted("FEATUREBASE_JWT_SECRET").pipe(
            Effect.mapError(() => new GenericError({ message: "Failed to get JWT secret" })),
          );

          const token = yield* Effect.try({
            catch: () => new GenericError({ message: "Failed to sign JWT" }),
            try: () => sign(userData, Redacted.value(jwtSecret), { algorithm: "HS256" }),
          });

          const hash = yield* createFeaturebaseHash(user.id);

          yield* posthog.capture({
            distinctId: user.id,
            event: "featurebase_sso_login",
            properties: {
              $set_once: {
                featurebase_sso_login: true,
              },
            },
          });

          if (justReturnToken) {
            return { hash, token };
          }

          const redirectUrl = new URL("https://roadmap.reintersect.com/api/v1/auth/access/jwt");

          if (Option.isSome(return_to)) {
            redirectUrl.searchParams.set("return_to", return_to.value);
          }

          redirectUrl.searchParams.set("jwt", token);

          return HttpServerResponse.redirect(redirectUrl.toString());
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.featurebaseSSORedirect", { cause: e }),
        ),
      ),
    )
    .handle(
      "updateMember",
      Effect.fn("member.updateMember")(
        function* ({ payload: { firstName, lastName, email, image, subtitle } }) {
          const { user, member, org } = yield* CurrentPaid;
          const posthog = yield* PosthogService;
          const db = yield* PrismaService;
          const { getFile } = yield* S3Service;
          const meilisearch = yield* MeilisearchService;

          const resolvedImage = yield* image.pipe(
            Option.map(([image]) => image),
            Option.andThen((image) => uploadUserImage(image, user.id)),
            Effect.flatten,
            Effect.tap(() =>
              posthog.capture({
                distinctId: user.id,
                event: "member_image_updated",
                properties: {
                  $set_once: { member_image_updated: true },
                },
              }),
            ),
            Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
          );

          // Trim string fields
          const trimmedFirstName = Option.map(firstName, (v) => v.trim());
          const trimmedLastName = Option.map(lastName, (v) => v.trim());
          const trimmedEmail = Option.map(email, (v) => v.trim());
          const trimmedSubtitle = Option.map(subtitle, (v) => v.trim());

          if (
            Option.isSome(trimmedFirstName) ||
            Option.isSome(trimmedLastName) ||
            Option.isSome(trimmedEmail) ||
            Option.isSome(image)
          ) {
            // Compute the effective first/last name for the full name
            const effectiveFirstName = Option.getOrElse(
              trimmedFirstName,
              () => user.firstName ?? "",
            );
            const effectiveLastName = Option.getOrElse(trimmedLastName, () => user.lastName ?? "");
            const name = `${effectiveFirstName} ${effectiveLastName}`.trim();

            const userUpdated = yield* db.user
              .update({
                data: {
                  email: Option.getOrUndefined(trimmedEmail),
                  firstName: Option.getOrUndefined(trimmedFirstName),
                  image: resolvedImage,
                  lastName: Option.getOrUndefined(trimmedLastName),
                  name,
                },
                where: { id: user.id },
              })
              .pipe(Effect.mapError(() => new DbError({ message: "Failed to update user" })));

            yield* assert(userUpdated.firstName, "User first name is required");
            yield* assert(userUpdated.lastName, "User last name is required");
            yield* assert(userUpdated.email, "User email is required");

            yield* meilisearch.members.addDocument({
              avatar: yield* getFile({ key: userUpdated.image }),
              createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
              email: userUpdated.email,
              firstName: userUpdated.firstName!,
              id: member.id,
              lastName: userUpdated.lastName!,
              name: userUpdated.name,
              orgId: org.id,
              subtitle: member.subtitle ?? undefined,
              userId: userUpdated.id,
            });
          }

          if (Option.isSome(trimmedSubtitle)) {
            const memberUpdated = yield* db.member
              .update({
                data: { subtitle: trimmedSubtitle.value },
                include: { user: true },
                where: { id: member.id },
              })
              .pipe(Effect.mapError(() => new DbError({ message: "Failed to update member" })));

            yield* assert(memberUpdated.user.firstName, "User first name is required");
            yield* assert(memberUpdated.user.lastName, "User last name is required");

            yield* meilisearch.members.addDocument({
              avatar: yield* getFile({ key: memberUpdated.user.image }),
              createdAt: Math.floor(new Date(memberUpdated.createdAt).getTime() / 1000),
              email: memberUpdated.user.email,
              firstName: memberUpdated.user.firstName!,
              id: memberUpdated.id,
              lastName: memberUpdated.user.lastName!,
              name: memberUpdated.user.name,
              orgId: org.id,
              subtitle: memberUpdated.subtitle ?? undefined,
              userId: memberUpdated.user.id,
            });
          }
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.updateMember", { cause: e }),
        ),
      ),
    )
    .handle(
      "updateMemberImage",
      Effect.fn("member.updateMemberImage")(
        function* ({
          payload: {
            image: [image],
          },
        }) {
          const { user, member, org } = yield* CurrentPaid;
          const posthog = yield* PosthogService;
          const db = yield* PrismaService;
          const { getFile } = yield* S3Service;
          const meilisearch = yield* MeilisearchService;

          const resolvedImage = yield* uploadUserImage(image, user.id);

          const userUpdated = yield* db.user
            .update({
              data: { image: resolvedImage },
              where: { id: user.id },
            })
            .pipe(Effect.mapError(() => new DbError({ message: "Failed to update user" })));

          yield* assert(userUpdated.image, "User image is required");

          yield* meilisearch.members.addDocument({
            avatar: yield* getFile({ key: userUpdated.image }),
            createdAt: Math.floor(new Date(member.createdAt).getTime() / 1000),
            email: userUpdated.email,
            firstName: userUpdated.firstName!,
            id: member.id,
            lastName: userUpdated.lastName!,
            name: `${userUpdated.firstName} ${userUpdated.lastName}`,
            orgId: org.id,
            subtitle: member.subtitle ?? undefined,
            userId: userUpdated.id,
          });

          yield* posthog.capture({
            distinctId: member.userId,
            event: "member_image_updated",
            properties: {
              $set_once: { member_image_updated: true },
            },
          });
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.updateMemberImage", { cause: e }),
        ),
      ),
    ),
).pipe(Layer.provide(PaidMiddlewareLive));

export const GetFeaturebaseJWT = Effect.fn("member.getFeaturebaseJWT")(
  function* (_?: unknown, { headers }: { headers?: EffectHeaders.Headers } = {}) {
    const { user } = yield* CurrentOrgAndMember;
    const auth = yield* BetterAuth;
    const { getFile } = yield* S3Service;

    const userData = {
      companies: yield* auth.organisation.list(headers).pipe(
        Effect.andThen(
          Array.map(({ id, name, createdAt }) => ({
            createdAt: createdAt.toISOString(),
            id,
            name,
          })),
        ),
      ),
      email: user.email,
      name: `${user.firstName} ${user.lastName}`,
      profilePicture: user.image ? yield* getFile({ cdn: "apollo", key: user.image }) : undefined,
      userId: user.id,
    };

    const jwtSecret = yield* Config.redacted("FEATUREBASE_JWT_SECRET").pipe(
      Effect.mapError(() => new GenericError({ message: "Failed to get JWT secret" })),
    );

    const token = yield* Effect.try({
      catch: () => new GenericError({ message: "Failed to sign JWT" }),
      try: () => sign(userData, Redacted.value(jwtSecret), { algorithm: "HS256" }),
    });

    const hash = yield* createFeaturebaseHash(user.id);

    return { hash, token };
  },
  Effect.onError((e) => Effect.logError("Failed to handle member.getFeaturebaseJWT", { cause: e })),
);

export const GetIntercomJWT = Effect.fn("member.getIntercomJWT")(
  function* () {
    const { user } = yield* CurrentOrgAndMember;

    const intercomJwt = {
      user_email: user.email,
      user_id: user.id,
    };

    const intercomApiSecret = yield* Config.redacted("INTERCOM_API_SECRET").pipe(
      Effect.mapError(() => new GenericError({ message: "Failed to get Intercom API secret" })),
    );

    const token = yield* Effect.try({
      catch: () => new GenericError({ message: "Failed to sign Intercom JWT" }),
      try: () =>
        sign(intercomJwt, Redacted.value(intercomApiSecret), {
          expiresIn: "1h",
        }),
    });

    const hash = yield* createIntercomHash(user.id);

    return { hash, token };
  },
  Effect.onError((e) => Effect.logError("Failed to handle member.getIntercomJWT", { cause: e })),
);

export const GetMeilisearchJWT = Effect.fn("member.getMeilisearchJWT")(
  function* () {
    const { member, org } = yield* CurrentOrgAndMember;
    const db = yield* Drizzle;
    const meilisearch = yield* MeilisearchService;

    const circles = yield* db.query.TeamMember.findMany({
      where: {
        memberId: member.id,
      },
    }).pipe(Effect.mapError(() => new DbError({ message: "Failed to get circles" })));

    const searchRules = {
      circles: {
        filter: `orgId = "${org.id}" AND id IN [${circles.map(({ teamId }) => teamId).join(", ")}]`,
      },
      comments: {
        filter: `orgId = "${org.id}" AND teamId IN [${circles.map(({ teamId }) => teamId).join(", ")}]`,
      },
      members: {
        filter: `orgId = "${org.id}"`,
      },
      posts: {
        filter: `orgId = "${org.id}" AND teamId IN [${circles.map(({ teamId }) => teamId).join(", ")}]`,
      },
    } satisfies TokenSearchRules;

    const { results: keys } = yield* meilisearch
      .getKeys({
        limit: 20,
        offset: 0,
      })
      .pipe(Effect.cached, Effect.flatten);

    const searchKey = keys.find(
      ({ name, actions }) =>
        name === "Default Chat API Key" &&
        actions.length === 2 &&
        actions.some((action) => action === "search") &&
        actions.some((action) => action === "chatCompletions"),
    );

    if (!searchKey) {
      return yield* Effect.fail(
        new MeilisearchError({ originalError: Option.some(new Error("Search key not found")) }),
      );
    }

    const token = yield* generateMeilisearchToken({
      apiKey: searchKey.key,
      apiKeyUid: searchKey.uid,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
      searchRules,
    });

    return { token };
  },
  Effect.onError((e) => Effect.logError("Failed to handle member.getMeilisearchJWT", { cause: e })),
);

export const MemberRPCLive = MemberRPC.toLayer(
  Effect.gen(function* () {
    yield* Effect.logTrace("Initializing MemberRPC");

    return {
      GetAllTokens: Effect.fn("member.getAllTokens")(
        function* (_, { headers }) {
          const auth = yield* BetterAuth;
          const { org } = yield* CurrentOrgAndMember;

          const featurebase = yield* GetFeaturebaseJWT(_, { headers });
          const intercom = yield* GetIntercomJWT();
          const meilisearch = yield* GetMeilisearchJWT();
          const subscriptions = yield* auth.subscription
            .list(
              {
                customerType: "organization",
                referenceId: org.id,
              },
              headers,
            )
            .pipe(
              Effect.map((subs) => {
                const activeSub = subs.find((sub) => sub.status === "active");
                const pastDueSub = subs.find((sub) => sub.status === "past_due");
                const sub = activeSub ?? pastDueSub;
                return { subscriptions: subs, activeSubscription: sub };
              }),
            );

          return {
            featurebase,
            intercom,
            meilisearch,
            ...subscriptions,
          };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.getAllTokens", { cause: e }),
        ),
      ),
      GetFeaturebaseJWT,
      GetIntercomJWT,
      GetMeilisearchJWT,
      InviteMember: Effect.fn("member.inviteMember")(
        function* ({ email, role }, { headers }) {
          const { user, member, org } = yield* CurrentPaid;
          const auth = yield* BetterAuth;
          const posthog = yield* PosthogService;
          const db = yield* PrismaService;
          const redis = yield* RedisClientService;

          yield* auth.hasPermission(
            {
              permission: { member: ["create"] },
            },
            headers,
          );

          const invite = yield* auth.invitation
            .create(
              {
                email,
                organizationId: org.id,
                role: [role],
              },
              headers,
            )
            .pipe(
              Effect.tap(() =>
                posthog.capture({
                  distinctId: user.id,
                  event: "member_invited",
                  groups: {
                    company: org.id,
                  },
                  properties: {
                    action: "initial_invite",
                    email,
                    orgId: org.id,
                    role,
                  },
                }),
              ),
              Effect.map((invitation) => ({
                id: invitation.id,
                inviterId: member.id,
                organizationId: org.id,
                role: invitation.role,
              })),
              Effect.catchTags({
                UserAlreadyInvitedToThisOrganisationError: () =>
                  Effect.gen(function* () {
                    const invitations = yield* auth.invitation.list(headers);
                    const invitation = yield* pipe(
                      invitations,
                      Array.findFirst(
                        (invitation) =>
                          invitation.email === email && invitation.organizationId === org.id,
                      ),
                      Option.fromNullable,
                      Effect.flatten,
                      Effect.mapError(
                        () => new GenericError({ message: "Failed to find invitation" }),
                      ),
                    );

                    yield* auth.invitation.cancel({
                      invitationId: invitation.id,
                    });

                    yield* posthog.capture({
                      distinctId: user.id,
                      event: "member_invited",
                      groups: {
                        company: org.id,
                      },
                      properties: {
                        action: "invite_recreated",
                        email,
                        orgId: org.id,
                        role,
                      },
                    });

                    const invitationNew = yield* auth.invitation.create(
                      {
                        email,
                        organizationId: org.id,
                        role: [role],
                      },
                      headers,
                    );

                    return {
                      id: invitationNew.id,
                      inviterId: member.id,
                      organizationId: org.id,
                      role: invitationNew.role,
                    };
                  }).pipe(
                    Effect.withSpan(
                      "member.inviteMember.UserAlreadyInvitedToThisOrganisationError",
                    ),
                    Effect.mapError(
                      () => new BetterAuthError({ message: "Failed to create invitation" }),
                    ),
                  ),
                UserIsAlreadyAMemberOfThisOrganisationError: () =>
                  Effect.gen(function* () {
                    const memberInvited = yield* db.member
                      .findFirst({
                        where: {
                          deactivated: true,
                          organizationId: org.id,
                          user: {
                            email,
                          },
                        },
                      })
                      .pipe(
                        Effect.andThen(Option.fromNullable),
                        Effect.mapError(() => new DbError({ message: "Member isn't deactivated" })),
                      );

                    const newInviteCode = `${createId()}rein`;

                    yield* redis.set(
                      `reintersect::invite::${newInviteCode}`,
                      {
                        inviterId: member.id,
                        memberId: memberInvited.id,
                        role,
                      },
                      {
                        expire: Duration.days(7),
                      },
                    );

                    const url = `${appUrl}/auth/accept-invite?id=${encodeURIComponent(newInviteCode)}`;

                    yield* Effect.logDebug("Sending org invite email", {
                      email,
                      url,
                      orgName: org.name,
                      userFirstName: user.firstName,
                    });

                    yield* sendOrgInviteEmail({
                      email,
                      url,
                      inviterName: user.firstName!,
                      organizationName: org.name,
                    });

                    yield* posthog.capture({
                      distinctId: user.id,
                      event: "member_invited",
                      properties: {
                        email,
                        orgId: org.id,
                        role,
                      },
                    });

                    return {
                      id: newInviteCode,
                      inviterId: member.id,
                      organizationId: org.id,
                      role,
                    };
                  }).pipe(
                    Effect.withSpan(
                      "member.inviteMember.UserIsAlreadyAMemberOfThisOrganisationError",
                    ),
                  ),
              }),
            );

          return invite;
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.inviteMember", { cause: e }),
        ),
      ),
    };
  }),
);
