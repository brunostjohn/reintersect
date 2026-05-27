import type { Headers as EffectHeaders } from "@effect/platform";
import type { TokenSearchRules } from "meilisearch";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { sql } from "@reintersect/database/drizzle";
import {
  GenericError,
  MeilisearchError,
  MeilisearchGenericCause,
} from "@reintersect/effect/errors";
import {
  Drizzle,
  MeilisearchService,
  PosthogService,
  RedisClientService,
  S3Service,
} from "@reintersect/effect/services";
import { assert } from "@reintersect/effect/utils";
import { captureException } from "@sentry/bun";
import { Array, Config, Duration, Effect, Layer, Option, pipe, Redacted } from "effect";
import { sign } from "jsonwebtoken";
import { Api } from "@/api";
import { BetterAuthError, DbError } from "@/errors";
import { CurrentOrgAndMember, CurrentPaid, PaidMiddlewareLive } from "@/middleware";
import { MemberRPC } from "@/rpc";
import { BetterAuth } from "@/services";
import {
  createFeaturebaseHash,
  createIntercomHash,
  generateMeilisearchToken,
  uploadUserImage,
} from "@/utils";

// biome-ignore lint/style/noMagicNumbers: org invitations expire after one week.
const INVITATION_EXPIRATION = Duration.days(7);
const EMAIL_REGEX = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const BULK_INVITE_CONCURRENCY = 5;

interface InviteMemberCoreOptions {
  email: string;
  headers?: EffectHeaders.Headers;
  role: "admin" | "member";
}

const inviteMemberCore = Effect.fn("member.inviteMember.core")(function* ({
  email,
  headers,
  role,
}: InviteMemberCoreOptions) {
  const { user, member, org } = yield* CurrentPaid;
  const auth = yield* BetterAuth;
  const posthog = yield* PosthogService;

  return yield* auth.invitation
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
                (existingInvitation) =>
                  existingInvitation.email === email &&
                  existingInvitation.organizationId === org.id,
              ),
              Option.fromNullable,
              Effect.flatten,
              Effect.mapError(() => new GenericError({ message: "Failed to find invitation" })),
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
            Effect.withSpan("member.inviteMember.UserAlreadyInvitedToThisOrganisationError"),
            Effect.mapError(() => new BetterAuthError({ message: "Failed to create invitation" })),
          ),
        UserIsAlreadyAMemberOfThisOrganisationError: () =>
          Effect.gen(function* () {
            const db = yield* PrismaService;
            const redis = yield* RedisClientService;
            const schedule = yield* BackgroundJobs;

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
                organizationId: org.id,
                role,
              },
              {
                expire: INVITATION_EXPIRATION,
              },
            );

            yield* Effect.logDebug("Scheduling org invite email", {
              email,
              orgName: org.name,
              userFirstName: user.firstName,
            });

            yield* schedule("send-org-invite-email", {
              payload: {
                email,
                id: newInviteCode,
                inviterName: [user.firstName, user.lastName].filter(Boolean).join(" "),
                organizationName: org.name,
              },
            }).pipe(
              Effect.mapError(
                () => new GenericError({ message: "Failed to schedule invitation email" }),
              ),
            );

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
            Effect.withSpan("member.inviteMember.UserIsAlreadyAMemberOfThisOrganisationError"),
          ),
      }),
    );
});

const prepareBulkInviteEmails = (emails: readonly string[]) =>
  pipe(
    emails,
    Array.map((email) => email.trim().toLowerCase()),
    Array.filter((email) => email.length > 0),
    (normalizedEmails) => [...new Set(normalizedEmails)],
    Effect.partition((email) =>
      EMAIL_REGEX.test(email) ? Effect.succeed(email) : Effect.fail(email),
    ),
    Effect.map(([invalidEmails, emailsToInvite]) => ({
      emailsToInvite,
      failures: invalidEmails.map((email) => ({ email, reason: "Invalid email address" })),
    })),
  );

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

          if (Option.getOrElse(justReturnToken, () => false)) {
            return { hash, token };
          }

          const redirectUrl = new URL("https://roadmap.reintersect.com/api/v1/auth/access/jwt");

          if (Option.isSome(return_to)) {
            redirectUrl.searchParams.set("return_to", return_to.value);
          }

          redirectUrl.searchParams.set("jwt", token);

          return HttpServerResponse.redirect(redirectUrl.toString(), {
            status: 302,
          });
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

interface GetFeaturebaseJWTOptions {
  headers?: EffectHeaders.Headers;
}

export const GetFeaturebaseJWT = Effect.fn("member.getFeaturebaseJWT")(
  function* (_?: unknown, { headers }: GetFeaturebaseJWTOptions = {}) {
    const { user } = yield* CurrentOrgAndMember;
    const { getFile } = yield* S3Service;
    const db = yield* Drizzle;
    const redis = yield* RedisClientService;

    const featurebaseCached = yield* redis.get(`reintersect::{featurebaseTokens}::${user.id}`).pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to get featurebase token" })),
    );

    if (Option.isSome(featurebaseCached)) {
      const { hash, token } = yield* Effect.sync(() => JSON.parse(featurebaseCached.value));

      return { hash, token };
    }

    const prepared = yield* Effect.cached(
      Effect.succeed(
        db.query.Member.findMany({
          where: {
            userId: sql.placeholder("userId"),
            deactivated: false,
          },
          with: {
            organization: true,
          },
        }),
      ),
    ).pipe(Effect.flatten);

    const members = yield* prepared
      .execute({
        userId: user.id,
      })
      .pipe(
        Effect.andThen(Array.map(({ organization }) => Option.fromNullable(organization))),
        Effect.andThen(Array.filter(Option.isSome)),
        Effect.andThen(Array.map(({ value }) => value)),
        Effect.mapError(() => new DbError({ message: "Failed to get companies" })),
      );

    const userData = {
      companies: members,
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

    yield* redis
      .set(`reintersect::{featurebaseTokens}::${user.id}`, JSON.stringify({ hash, token }), {
        expire: Duration.days(30),
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to set featurebase token" })));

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
    const redis = yield* RedisClientService;

    const tokenCached = yield* redis.get(`reintersect::{meilisearchTokens}::${member.id}`).pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to get meilisearch token" })),
    );

    if (Option.isSome(tokenCached)) {
      return { token: tokenCached.value };
    }

    const prepared = yield* Effect.cached(
      Effect.succeed(
        db.query.TeamMember.findMany({
          where: {
            memberId: sql.placeholder("memberId"),
            disabled: false,
          },
        }),
      ),
    ).pipe(Effect.flatten);

    const circlesIds = yield* prepared
      .execute({
        memberId: member.id,
      })
      .pipe(
        Effect.andThen(Array.map(({ teamId }) => teamId)),
        Effect.mapError(() => new DbError({ message: "Failed to get circles" })),
      );

    const searchRules = {
      circles: {
        filter: `orgId = "${org.id}" AND id IN [${circlesIds.join(", ")}]`,
      },
      comments: {
        filter: `orgId = "${org.id}" AND teamId IN [${circlesIds.join(", ")}]`,
      },
      members: {
        filter: `orgId = "${org.id}"`,
      },
      posts: {
        filter: `orgId = "${org.id}" AND teamId IN [${circlesIds.join(", ")}]`,
      },
    } satisfies TokenSearchRules;

    const cachedKeys = yield* Effect.cached(
      meilisearch.getKeys({
        limit: 20,
        offset: 0,
      }),
    );

    const { results: keys } = yield* cachedKeys;

    const searchKey = keys.find(
      ({ name, actions }) =>
        name === "Default Chat API Key" &&
        actions.length === 2 &&
        actions.some((action) => action === "search") &&
        actions.some((action) => action === "chatCompletions"),
    );

    if (!searchKey) {
      return yield* Effect.fail(
        new MeilisearchError({
          cause: new MeilisearchGenericCause({
            message: "Search key not found",
            originalError: Option.none(),
          }),
        }),
      );
    }

    const token = yield* generateMeilisearchToken({
      apiKey: searchKey.key,
      apiKeyUid: searchKey.uid,
      expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 30),
      searchRules,
    });

    yield* redis
      .set(`reintersect::{meilisearchTokens}::${member.id}`, token, {
        expire: Duration.days(30),
      })
      .pipe(Effect.mapError(() => new DbError({ message: "Failed to set meilisearch token" })));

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
          const auth = yield* BetterAuth;

          yield* auth.hasPermission(
            {
              permissions: { member: ["create"] },
            },
            headers,
          );

          return yield* inviteMemberCore({ email, headers, role });
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.inviteMember", { cause: e }),
        ),
      ),
      BulkInviteMembers: Effect.fn("member.bulkInviteMembers")(
        function* ({ emails }, { headers }) {
          const { user, org } = yield* CurrentPaid;
          const auth = yield* BetterAuth;
          const posthog = yield* PosthogService;

          yield* auth.hasPermission(
            {
              permissions: { member: ["create"] },
            },
            headers,
          );

          const { emailsToInvite, failures: validationFailures } =
            yield* prepareBulkInviteEmails(emails);

          const results = yield* Effect.forEach(
            emailsToInvite,
            (email) =>
              inviteMemberCore({ email, headers, role: "member" }).pipe(
                Effect.match({
                  onFailure: () => ({
                    _tag: "Failure" as const,
                    email,
                    reason: "Failed to create invitation",
                  }),
                  onSuccess: (invitation) => ({
                    _tag: "Created" as const,
                    email,
                    id: invitation.id,
                  }),
                }),
              ),
            { concurrency: BULK_INVITE_CONCURRENCY },
          );

          const created: { email: string; id: string }[] = [];
          const failures = [...validationFailures];

          for (const result of results) {
            if (result._tag === "Created") {
              created.push({ email: result.email, id: result.id });
              continue;
            }

            failures.push({ email: result.email, reason: result.reason });
          }

          yield* posthog
            .capture({
              distinctId: user.id,
              event: "member_invited",
              groups: {
                company: org.id,
              },
              properties: {
                action: "bulk_invite",
                count: created.length,
                failedCount: failures.length,
                orgId: org.id,
                role: "member",
              },
            })
            .pipe(
              Effect.catchAll((e) =>
                Effect.gen(function* () {
                  yield* Effect.logWarning("Failed to capture bulk invite analytics", { cause: e });
                  yield* Effect.sync(() => captureException(e));
                }),
              ),
            );

          return { failures, invitations: created };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.bulkInviteMembers", { cause: e }),
        ),
      ),
      CancelInvitation: Effect.fn("member.cancelInvitation")(
        function* ({ invitationId }, { headers }) {
          const { org } = yield* CurrentPaid;
          const auth = yield* BetterAuth;
          const db = yield* PrismaService;

          yield* auth.hasPermission(
            {
              permissions: { member: ["create"] },
            },
            headers,
          );

          yield* db.invitation
            .findFirst({
              where: { id: invitationId, organizationId: org.id, status: "pending" },
              select: { id: true },
            })
            .pipe(
              Effect.andThen(Option.fromNullable),
              Effect.mapError(() => new DbError({ message: "Invitation not found" })),
            );

          yield* auth.invitation.cancel({ invitationId }, headers);

          return { id: invitationId };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.cancelInvitation", { cause: e }),
        ),
      ),
      ResendInvitation: Effect.fn("member.resendInvitation")(
        function* ({ invitationId }, { headers }) {
          const { user, org } = yield* CurrentPaid;
          const auth = yield* BetterAuth;
          const db = yield* PrismaService;
          const schedule = yield* BackgroundJobs;

          yield* auth.hasPermission(
            {
              permissions: { member: ["create"] },
            },
            headers,
          );

          const existingInvitation = yield* db.invitation
            .findFirst({
              where: { id: invitationId, organizationId: org.id, status: "pending" },
              select: { id: true },
            })
            .pipe(
              Effect.andThen(Option.fromNullable),
              Effect.mapError(() => new DbError({ message: "Invitation not found" })),
            );

          const invitation = yield* db.invitation
            .update({
              where: { id: existingInvitation.id },
              data: { expiresAt: new Date(Date.now() + Duration.toMillis(INVITATION_EXPIRATION)) },
              select: { id: true, email: true },
            })
            .pipe(Effect.mapError(() => new DbError({ message: "Failed to update invitation" })));

          yield* schedule("send-org-invite-email", {
            payload: {
              email: invitation.email,
              id: invitation.id,
              inviterName: [user.firstName, user.lastName].filter(Boolean).join(" "),
              organizationName: org.name,
            },
          }).pipe(
            Effect.mapError(
              () => new GenericError({ message: "Failed to schedule invitation email" }),
            ),
          );

          return { id: invitationId };
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.resendInvitation", { cause: e }),
        ),
      ),
    };
  }),
);
