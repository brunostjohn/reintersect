import { t } from "elysia";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { uploadUserImage } from "@/utils";

export const onboardingHandle = createElysia({ guardUser: true }).post(
  "/onboarding/you",
  async ({ body: { firstName, lastName, profilePic }, user }) => {
    if (user.firstName || user.lastName) throw new Error("Use update user endpoint!");

    const resolvedImage = profilePic ? await uploadUserImage(profilePic, user.id) : null;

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
