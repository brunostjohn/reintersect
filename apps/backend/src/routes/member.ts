import type { Headers as EffectHeaders } from "@effect/platform";
import type { ActivitySession } from "@reintersect/database";
import type { TokenSearchRules } from "meilisearch";
import { HttpApiBuilder, HttpServerResponse } from "@effect/platform";
import { createId } from "@paralleldrive/cuid2";
import { BackgroundJobs, invalidateUserPublicPages } from "@reintersect/background-jobs";
import { PrismaService, teamAccessibleBy } from "@reintersect/database";
import { sql } from "@reintersect/database/drizzle";
import {
  GenericError,
  MeilisearchError,
  MeilisearchGenericCause,
} from "@reintersect/effect/errors";
import {
  AnalyticsService,
  appObjectsAccessFilter,
  buildScopedKey,
  Drizzle,
  MeilisearchService,
  makeRedisKeyValueStoreKey,
  meilisearchTokenKey,
  RedisClientService,
  S3Service,
} from "@reintersect/effect/services";
import {
  appUrl,
  assert,
  logAndIgnoreFailure,
  profileName,
  userDisplayName,
} from "@reintersect/effect/utils";
import {
  Array,
  Clock,
  Config,
  Duration,
  Effect,
  Either,
  Layer,
  Option,
  pipe,
  Redacted,
  Schema,
} from "effect";
import { sign } from "jsonwebtoken";
import { Api } from "#api";
import { BetterAuthError, DbError, UnauthorizedError } from "#errors/index";
import {
  clearImageTransformStamp,
  previousUserImage,
  scheduleImageTransform,
} from "#imageTransforms";
import { scheduleActivation } from "#marketing/scheduling";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { CurrentOrgAndMember, CurrentPaid, PaidMiddlewareLive } from "#middleware/index";
import { orgAndMemberCacheKey } from "#middleware/org/cache";
import { updateMemberBanner } from "#routes/memberBanner";
import { MemberRPC } from "#rpc";
import { selectUsableSubscription, TokenHashSchema } from "#schema/index";
import { BetterAuth } from "#services/index";
import {
  createFeaturebaseHash,
  createIntercomHash,
  generateMeilisearchToken,
  uploadUserImage,
} from "#utils";

const INVITATION_EXPIRATION = Duration.days(7);
const MEILISEARCH_TOKEN_EXPIRATION = Duration.days(3);
const MEILISEARCH_TOKEN_CACHE_EXPIRATION = Duration.days(2);
const EMAIL_REGEX = /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/;
const BULK_INVITE_CONCURRENCY = 5;
const INVITE_LANDING_PATH_MAX_LENGTH = 512;

export const inviteLandingPathKey = (invitationId: string) =>
  `reintersect::inviteLanding::${invitationId}`;

export const isUsableInviteLandingPath = (landingPath: string) =>
  landingPath.length <= INVITE_LANDING_PATH_MAX_LENGTH &&
  landingPath.startsWith("/") &&
  !landingPath.startsWith("//") &&
  !landingPath.startsWith("/\\") &&
  !landingPath.includes("://");

const storeInviteLandingPath = Effect.fn("member.inviteMember.storeLandingPath")(
  function* (invitationId: string, landingPath: string | undefined) {
    const redis = yield* RedisClientService;

    const usablePath = Option.fromNullable(landingPath).pipe(
      Option.filter(isUsableInviteLandingPath),
    );

    if (Option.isNone(usablePath)) {
      return;
    }

    const key = makeRedisKeyValueStoreKey(inviteLandingPathKey(invitationId));

    yield* redis.set(key, usablePath.value, { expire: INVITATION_EXPIRATION });
  },
  logAndIgnoreFailure({ label: "Failed to store the invite landing path" }),
);

interface InviteMemberCoreOptions {
  email: string;
  headers?: EffectHeaders.Headers;
  landingPath?: string;
  recreatePendingInvitation?: boolean;
  role: "admin" | "member";
  teamId?: string;
}

class InviteConflictError extends Schema.TaggedError<InviteConflictError>()("InviteConflictError", {
  email: Schema.String,
  reason: Schema.String,
}) {}

const inviteConflict = (email: string, reason: string) =>
  new InviteConflictError({
    email,
    reason,
  });

const isInviteConflictError = (error: unknown): error is InviteConflictError =>
  error instanceof InviteConflictError;

interface AssertInvitableTeamOptions {
  readonly email: string;
  readonly session: ActivitySession;
  readonly teamId: string | undefined;
}

const assertInvitableTeam = Effect.fn("member.inviteMember.assertInvitableTeam")(function* ({
  email,
  session,
  teamId,
}: AssertInvitableTeamOptions) {
  const db = yield* PrismaService;

  if (teamId === undefined) return;

  const team = yield* db.team
    .findFirst({ where: { id: teamId, ...teamAccessibleBy(session) }, select: { id: true } })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to check the circle" })),
      Effect.map(Option.fromNullable),
    );

  if (Option.isNone(team)) {
    return yield* inviteConflict(email, "This circle is not available to you");
  }
});

const storeInviteTeam = Effect.fn("member.inviteMember.storeTeam")(function* (
  invitationId: string,
  teamId: string | undefined,
) {
  const db = yield* PrismaService;

  if (teamId === undefined) return;

  yield* db.invitation
    .update({ where: { id: invitationId }, data: { teamId } })
    .pipe(
      Effect.mapError(
        () => new DbError({ message: "Failed to attach the circle to the invitation" }),
      ),
    );
});

const inviteMemberCore = Effect.fn("member.inviteMember.core")(function* ({
  email,
  headers,
  landingPath,
  recreatePendingInvitation = true,
  role,
  teamId,
}: InviteMemberCoreOptions) {
  const { user, member, org } = yield* CurrentPaid;
  const auth = yield* BetterAuth;
  const analytics = yield* AnalyticsService;

  const session = analytics.sessionFromAuth({ user, member, org });
  const normalizedEmail = email.trim().toLowerCase();

  if (normalizedEmail === user.email.trim().toLowerCase()) {
    return yield* inviteConflict(normalizedEmail, "You cannot invite yourself");
  }

  yield* assertInvitableTeam({
    email: normalizedEmail,
    session: { memberId: member.id, orgId: org.id, userId: user.id },
    teamId,
  });

  return yield* auth.invitation
    .create(
      {
        email: normalizedEmail,
        organizationId: org.id,
        role: [role],
      },
      headers,
    )
    .pipe(
      Effect.tap((invitation) =>
        session.capture("workspace_member_invited", {
          invitation_id: invitation.id,
          invite_kind: "new_member",
          invitee_email: normalizedEmail,
          role,
          $set_once: { first_workspace_invite_sent_at: new Date() },
        }),
      ),
      Effect.tap(() => scheduleActivation("invitedMember", user.id)),
      Effect.tap((invitation) => storeInviteLandingPath(invitation.id, landingPath)),
      Effect.tap((invitation) => storeInviteTeam(invitation.id, teamId)),
      Effect.map((invitation) => ({
        id: invitation.id,
        inviterId: member.id,
        organizationId: org.id,
        role: invitation.role,
      })),
      Effect.catchTags({
        UserAlreadyInvitedToThisOrganisationError: () =>
          Effect.gen(function* () {
            if (!recreatePendingInvitation) {
              return yield* inviteConflict(
                normalizedEmail,
                "This person already has a pending invite",
              );
            }

            const invitations = yield* auth.invitation.list(headers);
            const invitation = yield* pipe(
              invitations,
              Array.findFirst(
                (existingInvitation) =>
                  existingInvitation.email === normalizedEmail &&
                  existingInvitation.organizationId === org.id,
              ),
              Option.fromNullable,
              Effect.flatten,
              Effect.mapError(() => new GenericError({ message: "Failed to find invitation" })),
            );

            yield* auth.invitation.cancel({
              invitationId: invitation.id,
            });

            const invitationNew = yield* auth.invitation.create(
              {
                email: normalizedEmail,
                organizationId: org.id,
                role: [role],
              },
              headers,
            );

            yield* session.capture("workspace_member_invited", {
              invite_kind: "recreated_invite",
              invitation_id: invitationNew.id,
              invitee_email: normalizedEmail,
              role,
              $set_once: { first_workspace_invite_sent_at: new Date() },
            });

            yield* storeInviteLandingPath(invitationNew.id, landingPath);
            yield* storeInviteTeam(invitationNew.id, teamId);

            return {
              id: invitationNew.id,
              inviterId: member.id,
              organizationId: org.id,
              role: invitationNew.role,
            };
          }).pipe(
            Effect.withSpan("member.inviteMember.UserAlreadyInvitedToThisOrganisationError"),
            Effect.mapError((error) =>
              isInviteConflictError(error)
                ? error
                : new BetterAuthError({ message: "Failed to create invitation" }),
            ),
          ),
        UserIsAlreadyAMemberOfThisOrganisationError: () =>
          Effect.gen(function* () {
            const db = yield* PrismaService;
            const redis = yield* RedisClientService;
            const schedule = yield* BackgroundJobs;

            const existingMember = yield* db.member
              .findFirst({
                where: {
                  organizationId: org.id,
                  user: {
                    email: normalizedEmail,
                  },
                },
              })
              .pipe(Effect.mapError(() => new DbError({ message: "Failed to find member" })));

            if (!existingMember?.deactivated) {
              return yield* inviteConflict(
                normalizedEmail,
                "This person is already in this workspace",
              );
            }

            const newInviteCode = `${createId()}rein`;

            yield* redis.set(
              `reintersect::invite::${newInviteCode}`,
              {
                inviterId: member.id,
                memberId: existingMember.id,
                organizationId: org.id,
                role,
                teamId,
              },
              {
                expire: INVITATION_EXPIRATION,
              },
            );

            yield* Effect.logDebug("Scheduling org invite email", {
              invitationId: newInviteCode,
              organizationId: org.id,
            });

            yield* schedule("send-org-invite-email", {
              payload: {
                email,
                id: newInviteCode,
                inviterName: userDisplayName(user),
                organizationName: org.name,
                organizationId: org.id,
                inviterMemberId: member.id,
              },
            }).pipe(
              Effect.mapError(
                () => new GenericError({ message: "Failed to schedule invitation email" }),
              ),
            );

            yield* session.capture("workspace_member_invited", {
              invite_kind: "reactivation",
              invitation_id: newInviteCode,
              invitee_email: normalizedEmail,
              role,
              target_member_id: existingMember.id,
              $set_once: { first_workspace_invite_sent_at: new Date() },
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

export interface BulkInviteMembersCoreOptions {
  readonly emails: readonly string[];
  readonly headers: EffectHeaders.Headers;
  readonly landingPath?: string;
  readonly teamId?: string;
  readonly recreatePendingInvitation: boolean;
}

export const bulkInviteMembersCore = Effect.fn("member.bulkInviteMembers.core")(function* ({
  emails,
  headers,
  landingPath,
  teamId,
  recreatePendingInvitation,
}: BulkInviteMembersCoreOptions) {
  const auth = yield* BetterAuth;

  yield* auth.hasPermission(
    {
      permissions: { member: ["create"] },
    },
    headers,
  );

  const { emailsToInvite, failures: validationFailures } = yield* prepareBulkInviteEmails(emails);

  const results = yield* Effect.forEach(
    emailsToInvite,
    (email) =>
      inviteMemberCore({
        email,
        headers,
        landingPath,
        recreatePendingInvitation,
        role: "member",
        teamId,
      }).pipe(
        Effect.match({
          onFailure: (error) =>
            Either.left({
              email,
              reason: isInviteConflictError(error) ? error.reason : "Failed to create invitation",
            }),
          onSuccess: (invitation) => Either.right({ email, id: invitation.id }),
        }),
      ),
    { concurrency: BULK_INVITE_CONCURRENCY },
  );

  const [inviteFailures, invitations] = Array.separate(results);

  return { failures: [...validationFailures, ...inviteFailures], invitations };
});

export const MemberApiLive = HttpApiBuilder.group(Api, "Members", (handlers) =>
  handlers
    .handle(
      "featurebaseSSORedirect",
      Effect.fn("member.featurebaseSSORedirect")(
        function* ({ urlParams: { return_to, justReturnToken } }) {
          const auth = yield* BetterAuth;
          const { getFileIfKey } = yield* S3Service;

          const maybeSession = yield* auth.session.get().pipe(
            Effect.map(({ user }) => Option.fromNullable(user)),
            Effect.orElse(() => Effect.succeed(Option.none())),
          );

          if (Option.isNone(maybeSession)) {
            return HttpServerResponse.redirect(
              `${appUrl}/auth?reason=featurebase-sso-redirect-failed`,
              {
                status: 302,
              },
            );
          }

          const { value: user } = maybeSession;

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
            name: userDisplayName(user),
            profilePicture: yield* getFileIfKey({ cdn: "apollo", key: user.image }),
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
          const analytics = yield* AnalyticsService;
          const db = yield* PrismaService;

          const session = analytics.sessionFromAuth({ user, member, org });

          const previousImage = yield* previousUserImage(user.id).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to load user image" })),
          );
          const resolvedImage = yield* image.pipe(
            Option.map(([image]) => image),
            Option.andThen((image) => uploadUserImage(image, user.id)),
            Effect.flatten,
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
            const name = profileName({
              firstName: effectiveFirstName,
              lastName: effectiveLastName,
            });

            const userUpdated = yield* db.user
              .update({
                data: {
                  email: Option.getOrUndefined(trimmedEmail),
                  firstName: Option.getOrUndefined(trimmedFirstName),
                  image: resolvedImage,
                  lastName: Option.getOrUndefined(trimmedLastName),
                  name,
                  ...clearImageTransformStamp(resolvedImage),
                },
                where: { id: user.id },
              })
              .pipe(Effect.mapError(() => new DbError({ message: "Failed to update user" })));

            yield* assert(userUpdated.firstName, "User first name is required");
            yield* assert(userUpdated.lastName, "User last name is required");
            yield* assert(userUpdated.email, "User email is required");

            yield* invalidateUserPublicPages(user.id).pipe(
              Effect.when(
                () =>
                  Option.isSome(trimmedFirstName) ||
                  Option.isSome(trimmedLastName) ||
                  resolvedImage !== undefined,
              ),
            );

            if (resolvedImage !== undefined) {
              yield* scheduleImageTransform(
                { _tag: "user", id: user.id, previousImageKey: previousImage },
                resolvedImage,
              );

              yield* session.capture("workspace_member_image_updated", {
                $set_once: { first_workspace_member_image_updated_at: new Date() },
              });
            }
          }

          if (Option.isSome(trimmedSubtitle)) {
            yield* db.member
              .update({
                data: { subtitle: trimmedSubtitle.value },
                where: { id: member.id },
              })
              .pipe(Effect.mapError(() => new DbError({ message: "Failed to update member" })));
          }

          yield* scheduleUserMembersSync(user.id);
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
          const analytics = yield* AnalyticsService;
          const db = yield* PrismaService;

          const session = analytics.sessionFromAuth({ user, member, org });

          const previousImage = yield* previousUserImage(user.id).pipe(
            Effect.mapError(() => new DbError({ message: "Failed to load user image" })),
          );
          const resolvedImage = yield* uploadUserImage(image, user.id);

          const userUpdated = yield* db.user
            .update({
              data: { image: resolvedImage, imageTransformedAt: null },
              where: { id: user.id },
            })
            .pipe(Effect.mapError(() => new DbError({ message: "Failed to update user" })));

          yield* assert(userUpdated.image, "User image is required");

          yield* scheduleImageTransform(
            { _tag: "user", id: user.id, previousImageKey: previousImage },
            resolvedImage,
          );
          yield* scheduleUserMembersSync(user.id);
          yield* invalidateUserPublicPages(user.id);

          yield* session.capture("workspace_member_image_updated", {
            $set_once: { first_workspace_member_image_updated_at: new Date() },
          });
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.updateMemberImage", { cause: e }),
        ),
      ),
    )
    .handle("updateMemberBanner", updateMemberBanner),
).pipe(Layer.provide(PaidMiddlewareLive));

interface GetFeaturebaseJWTOptions {
  headers?: EffectHeaders.Headers;
}

export const GetFeaturebaseJWT = Effect.fn("member.getFeaturebaseJWT")(
  function* (_?: unknown, { headers }: GetFeaturebaseJWTOptions = {}) {
    const { user } = yield* CurrentOrgAndMember;
    const { getFileIfKey } = yield* S3Service;
    const db = yield* Drizzle;
    const redis = yield* RedisClientService;

    const cacheKey = `${buildScopedKey("reintersect::{featurebaseTokens}")}::${user.id}`;

    const featurebaseCached = yield* redis.get(cacheKey).pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to get featurebase token" })),
    );

    if (Option.isSome(featurebaseCached)) {
      const cachedToken = yield* Schema.decodeUnknown(Schema.parseJson(TokenHashSchema))(
        featurebaseCached.value,
      ).pipe(
        Effect.mapError(
          (cause) =>
            new DbError({
              message: "Failed to parse cached featurebase token",
              originalError: cause,
            }),
        ),
        Effect.tapError((cause) =>
          Effect.logWarning("Ignoring invalid cached featurebase token", { cause }),
        ),
        Effect.option,
      );

      if (Option.isSome(cachedToken)) {
        return cachedToken.value;
      }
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
        Effect.andThen(Array.filterMap(({ organization }) => Option.fromNullable(organization))),
        Effect.mapError(() => new DbError({ message: "Failed to get companies" })),
      );

    const userData = {
      companies: members,
      email: user.email,
      name: userDisplayName(user),
      profilePicture: yield* getFileIfKey({ cdn: "apollo", key: user.image }),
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
      .set(cacheKey, JSON.stringify({ hash, token }), {
        expire: Duration.days(15),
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
    const now = yield* Clock.currentTimeMillis;

    const activeMember = yield* db.query.Member.findFirst({
      columns: { id: true },
      where: { id: member.id, organizationId: org.id, deactivated: false },
    }).pipe(
      Effect.map(Option.fromNullable),
      Effect.mapError(() => new DbError({ message: "Failed to check the member's status" })),
    );

    if (Option.isNone(activeMember)) {
      yield* redis
        .unlink([
          meilisearchTokenKey(member.id),
          makeRedisKeyValueStoreKey(orgAndMemberCacheKey(org.id, member.userId)),
        ])
        .pipe(
          Effect.catchTag("RedisError", (cause) =>
            Effect.logWarning("Failed to evict a removed member's cached access", { cause }),
          ),
        );

      return yield* new UnauthorizedError({ message: "No active membership in the organization" });
    }

    const tokenCached = yield* redis.get(meilisearchTokenKey(member.id)).pipe(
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

    const circleIdsFilter = JSON.stringify(circlesIds);

    const searchRules = {
      agentConversations: {
        filter: `orgId = "${org.id}" AND (memberIds = "${member.id}" OR circleIds IN ${circleIdsFilter})`,
      },
      agentMessages: {
        filter: `orgId = "${org.id}" AND (memberIds = "${member.id}" OR circleIds IN ${circleIdsFilter})`,
      },
      appObjects: {
        filter: appObjectsAccessFilter({
          circleIds: circlesIds,
          devMemberId: member.id,
          orgId: org.id,
        }),
      },
      assets: {
        filter: `orgId = "${org.id}" AND (teamId IN ${circleIdsFilter} OR ownerMemberId = "${member.id}" OR sharedWithMembers = "${member.id}" OR sharedWithCircles IN ${circleIdsFilter})`,
      },
      assetParts: {
        filter: `orgId = "${org.id}" AND (teamId IN ${circleIdsFilter} OR ownerMemberId = "${member.id}" OR sharedWithMembers = "${member.id}" OR sharedWithCircles IN ${circleIdsFilter})`,
      },
      calls: {
        filter: `orgId = "${org.id}" AND circleIds IN ${circleIdsFilter}`,
      },
      circles: {
        filter: `orgId = "${org.id}" AND id IN ${circleIdsFilter}`,
      },
      comments: {
        filter: `orgId = "${org.id}" AND teamId IN ${circleIdsFilter}`,
      },
      decisions: {
        filter: `orgId = "${org.id}" AND teamId IN ${circleIdsFilter}`,
      },
      directMessages: {
        filter: `orgId = "${org.id}" AND participantMemberIds = "${member.id}"`,
      },
      importedMessages: {
        filter: `orgId = "${org.id}" AND teamId IN ${circleIdsFilter}`,
      },
      links: {
        filter: `orgId = "${org.id}" AND (memberIds = "${member.id}" OR circleIds IN ${circleIdsFilter})`,
      },
      members: {
        filter: `orgId = "${org.id}"`,
      },
      posts: {
        filter: `orgId = "${org.id}" AND teamId IN ${circleIdsFilter}`,
      },
      stories: {
        filter: `orgId = "${org.id}" AND (workspace = true OR readerMemberIds = "${member.id}")`,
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
      return yield* new MeilisearchError({
        cause: new MeilisearchGenericCause({
          message: "Search key not found",
          originalError: Option.none(),
        }),
      });
    }

    const token = yield* generateMeilisearchToken({
      apiKey: searchKey.key,
      apiKeyUid: searchKey.uid,
      expiresAt: new Date(now + Duration.toMillis(MEILISEARCH_TOKEN_EXPIRATION)),
      searchRules,
    });

    yield* redis
      .set(meilisearchTokenKey(member.id), token, {
        expire: MEILISEARCH_TOKEN_CACHE_EXPIRATION,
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
              Effect.map((subs) => ({
                subscriptions: subs,
                activeSubscription: selectUsableSubscription(subs),
              })),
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
        function* ({ email, role, landingPath, teamId }, { headers }) {
          const auth = yield* BetterAuth;

          yield* auth.hasPermission(
            {
              permissions: { member: ["create"] },
            },
            headers,
          );

          return yield* inviteMemberCore({ email, headers, landingPath, role, teamId }).pipe(
            Effect.mapError((error) =>
              isInviteConflictError(error) ? new BetterAuthError({ message: error.reason }) : error,
            ),
          );
        },
        Effect.onError((e) =>
          Effect.logError("Failed to handle member.inviteMember", { cause: e }),
        ),
      ),
      BulkInviteMembers: Effect.fn("member.bulkInviteMembers")(
        function* ({ emails, landingPath, teamId }, { headers }) {
          return yield* bulkInviteMembersCore({
            emails,
            headers,
            landingPath,
            teamId,
            recreatePendingInvitation: false,
          });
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
          const { user, member, org } = yield* CurrentPaid;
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
              inviterName: userDisplayName(user),
              organizationName: org.name,
              organizationId: org.id,
              inviterMemberId: member.id,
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
