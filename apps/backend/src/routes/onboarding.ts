import { t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { uploadUserImage } from "@/utils";
import { posthog } from "@/posthog";

export const onboardingHandle = createElysia({
  guardUser: true,
  detail: { tags: ["Onboarding"] },
}).post(
  "/onboarding/you",
  async ({ body: { firstName, lastName, profilePic }, user }) => {
    if (user.firstName || user.lastName) return new Response("Use update user endpoint!", { status: 400 });

    const resolvedImage = profilePic ? await uploadUserImage(profilePic, user.id) : null;

    if (profilePic) {
      posthog.capture({
        distinctId: user.id,
        event: "member_image_updated",
        properties: {
          $set_once: { member_image_updated: true, member_image_updated_onboarding: true },
        },
      });
    }

    const { result: updatedUser } = await db.user.update({
      where: {
        id: user.id,
      },
      data: {
        firstName,
        lastName,
        image: resolvedImage,
      },
    });

    return updatedUser;
  },
  {
    body: t.Object({
      firstName: t.String({ minLength: 1 }),
      lastName: t.String({ minLength: 1 }),
      profilePic: t.Optional(t.File({ type: "image/*" })),
    }),
  }
);
