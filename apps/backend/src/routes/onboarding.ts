import { HttpApiBuilder, HttpServerResponse, KeyValueStore } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { AnalyticsService, buildScopedKey } from "@reintersect/effect/services";
import { logAndIgnoreFailure, profileName } from "@reintersect/effect/utils";
import { Effect, Option } from "effect";
import { Api } from "#api";
import { UnauthorizedError } from "#errors/index";
import {
  clearImageTransformStamp,
  previousUserImage,
  scheduleImageTransform,
} from "#imageTransforms";
import { scheduleOnboardingMarketing } from "#marketing/scheduling";
import { scheduleUserMembersSync } from "#meilisearchSync";
import { UserSchema } from "#middleware/index";
import { BetterAuth } from "#services/index";
import { uploadUserImage } from "#utils";
import { joinWaitlist } from "#workspaceAccess/index";
import { autoJoinByEmail } from "#workspaceDomains/autoJoin";

const JOIN_FAILURE_MESSAGE = "Failed to join the workspace for this email domain";

export const OnboardingApiLive = HttpApiBuilder.group(Api, "Onboarding", (handlers) =>
  handlers.handle(
    "onboardingYou",
    Effect.fn("onboarding.onboardingYou")(
      function* ({ payload: { firstName, lastName, image, onboardingFlowId }, request }) {
        const analytics = yield* AnalyticsService;
        const db = yield* PrismaService;
        const auth = yield* BetterAuth;
        const kv = yield* KeyValueStore.KeyValueStore;

        const { session, user } = yield* auth.session.get();

        if (!(user && session)) {
          return yield* new UnauthorizedError({ message: "Unauthorized" });
        }

        const { firstName: userFirstName, lastName: userLastName } = user as {
          firstName?: string | null;
          lastName?: string | null;
        };

        if (userFirstName || userLastName) {
          // User has already completed onboarding
          return yield* new UnauthorizedError({ message: "User has already completed onboarding" });
        }

        const previousImage = yield* previousUserImage(user.id).pipe(
          Effect.mapError(() => new GenericError({ message: "Failed to load user image" })),
        );
        const resolvedImage = yield* image.pipe(
          Option.map(([uploadedImage]) => uploadedImage),
          Option.andThen((uploadedImage) => uploadUserImage(uploadedImage, user.id)),
          Effect.flatten,
          Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
        );

        // Trim string fields and compute full name
        const trimmedFirstName = firstName.trim();
        const trimmedLastName = lastName.trim();
        const name = profileName({ firstName: trimmedFirstName, lastName: trimmedLastName });

        const updatedUser = yield* db.user
          .update({
            where: { id: user.id },
            data: {
              firstName: trimmedFirstName,
              lastName: trimmedLastName,
              name,
              image: resolvedImage,
              ...clearImageTransformStamp(resolvedImage),
            },
          })
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to update user" })));

        if (resolvedImage !== undefined) {
          yield* scheduleImageTransform(
            { _tag: "user", id: updatedUser.id, previousImageKey: previousImage },
            resolvedImage,
          );
        }

        yield* analytics.capture({
          event: "user_onboarded",
          subject: { userId: user.id },
          properties: {
            onboarding_flow_id: onboardingFlowId,
            $insert_id: `user_onboarded:${user.id}`,
            has_profile_image: resolvedImage !== undefined,
            $set_once: { first_onboarded_at: new Date() },
          },
        });

        yield* scheduleUserMembersSync(updatedUser.id);

        // Refresh better auth session
        const baUpdateResponse = yield* auth.user
          .update({ firstName: trimmedFirstName, lastName: trimmedLastName, name })
          .pipe(
            Effect.map((r) => HttpServerResponse.fromWeb(r.clone())),
            Effect.tapError((e) =>
              Effect.logWarning("Failed to refresh session after onboarding", { cause: e }),
            ),
            Effect.mapError(() => new GenericError({ message: "Failed to refresh session" })),
          );

        const { activeOrganizationId } = session as { activeOrganizationId?: string | null };

        // bust org and member cache
        if (activeOrganizationId) {
          yield* kv
            .remove(
              `${buildScopedKey("reintersect::{orgForUser}")}::${activeOrganizationId}::${user.id}`,
            )
            .pipe(
              Effect.tapError((error) =>
                Effect.logError("Failed to clear cached org and member", { cause: error }),
              ),
              Effect.mapError(() => new GenericError({ message: "Failed to update user record" })),
            );
        }

        const joined = yield* autoJoinByEmail({
          email: updatedUser.email,
          headers: request.headers,
          userId: updatedUser.id,
        }).pipe(
          Effect.catchTags({
            DbError: () => Effect.fail(new GenericError({ message: JOIN_FAILURE_MESSAGE })),
            InviteError: () => Effect.fail(new GenericError({ message: JOIN_FAILURE_MESSAGE })),
          }),
        );

        const analyticsSession = analytics.forSubject(
          Option.match(joined, {
            onNone: () => ({ userId: user.id }),
            onSome: ({ memberId, organizationId }) => ({
              memberId,
              orgId: organizationId,
              userId: user.id,
            }),
          }),
        );

        if (resolvedImage !== undefined) {
          yield* analyticsSession.capture("user_profile_image_updated", {
            onboarding: true,
            $set_once: { first_user_profile_image_updated_at: new Date() },
          });
        }

        const pendingInvite = yield* db.invitation
          .findFirst({
            where: {
              email: updatedUser.email,
              status: "pending",
              expiresAt: { gt: new Date() },
            },
            select: { id: true },
          })
          .pipe(
            Effect.map(Option.fromNullable),
            Effect.mapError(() => new GenericError({ message: "Failed to check pending invites" })),
          );
        const source = Option.match(joined, {
          onSome: () => "autoJoined" as const,
          onNone: () =>
            Option.match(pendingInvite, {
              onSome: () => "invited" as const,
              onNone: () => "selfOnboarded" as const,
            }),
        });

        yield* db.member.count({ where: { userId: updatedUser.id } }).pipe(
          Effect.flatMap((memberships) =>
            joinWaitlist({
              user: { id: updatedUser.id, email: updatedUser.email, name },
            }).pipe(Effect.when(() => memberships === 0)),
          ),
          Effect.when(() => source === "selfOnboarded"),
          logAndIgnoreFailure({
            label: "Failed to add the onboarded user to the waitlist",
            context: { userId: updatedUser.id },
          }),
        );

        yield* scheduleOnboardingMarketing(updatedUser.id, source);

        return yield* HttpServerResponse.schemaJson(UserSchema)(
          {
            id: updatedUser.id,
            email: updatedUser.email,
            firstName: updatedUser.firstName ?? undefined,
            lastName: updatedUser.lastName ?? undefined,
            image: updatedUser.image ?? undefined,
          },
          {
            cookies: baUpdateResponse?.cookies,
            headers: baUpdateResponse?.headers,
          },
        ).pipe(
          Effect.mapError(() => new GenericError({ message: "Failed to encode user response" })),
        );
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle onboarding.onboardingYou", { cause: e }),
      ),
    ),
  ),
);
