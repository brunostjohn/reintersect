import { HttpApiBuilder } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { GenericError } from "@reintersect/effect/errors";
import { PosthogService } from "@reintersect/effect/services";
import { Effect, Option } from "effect";
import { Api } from "@/api";
import { UnauthorizedError } from "@/errors";
import { BetterAuth } from "@/services";
import { uploadUserImage } from "@/utils";

export const OnboardingApiLive = HttpApiBuilder.group(Api, "Onboarding", (handlers) =>
  handlers.handle(
    "onboardingYou",
    Effect.fn("onboarding.onboardingYou")(
      function* ({ payload: { firstName, lastName, image } }) {
        const posthog = yield* PosthogService;
        const db = yield* PrismaService;
        const auth = yield* BetterAuth;

        const { session, user } = yield* auth.session.get();

        if (!(user && session)) {
          return yield* Effect.fail(new UnauthorizedError({ message: "Unauthorized" }));
        }

        if (user.firstName || user.lastName) {
          // User has already completed onboarding
          return yield* Effect.fail(
            new UnauthorizedError({ message: "User has already completed onboarding" }),
          );
        }

        const resolvedImage = yield* image.pipe(
          Option.map(([image]) => image),
          Option.andThen((image) => uploadUserImage(image, user.id)),
          Effect.flatten,
          Effect.tap(() =>
            posthog.capture({
              distinctId: user.id,
              event: "member_image_updated",
              properties: {
                $set_once: { member_image_updated: true, member_image_updated_onboarding: true },
              },
            }),
          ),
          Effect.catchTag("NoSuchElementException", () => Effect.succeed(undefined)),
        );

        // Trim string fields and compute full name
        const trimmedFirstName = firstName.trim();
        const trimmedLastName = lastName.trim();
        const name = `${trimmedFirstName} ${trimmedLastName}`.trim();

        const updatedUser = yield* db.user
          .update({
            where: { id: user.id },
            data: {
              firstName: trimmedFirstName,
              lastName: trimmedLastName,
              name,
              image: resolvedImage,
            },
          })
          .pipe(Effect.mapError(() => new GenericError({ message: "Failed to update user" })));

        return {
          ...updatedUser,
          image: updatedUser.image ?? undefined,
          firstName: updatedUser.firstName ?? undefined,
          lastName: updatedUser.lastName ?? undefined,
        };
      },
      Effect.onError((e) =>
        Effect.logError("Failed to handle onboarding.onboardingYou", { cause: e }),
      ),
    ),
  ),
);
