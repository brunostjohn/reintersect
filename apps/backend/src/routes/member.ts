import { t } from "elysia";
import { createId } from "@paralleldrive/cuid2";
import { createElysia } from "./elysia";
import { db } from "@/db";
import { uploadFile } from "@/fs";

const uploadImage = async (image: File, userId: string) => {
  const file = await image.arrayBuffer();
  const key = `userProfiles/${userId}/${createId()}.${image.type.split("/")[1]}`;
  await uploadFile({
    key,
    file,
  });

  return key;
};

export const memberHandle = createElysia({
  guardUser: true,
  guardOrg: true,
}).patch(
  "/member/me",
  async ({ body: { firstName, lastName, email, image, subtitle }, member, user }) => {
    const resolvedImage = image ? await uploadImage(image, user.id) : null;

    if (firstName || lastName || email || image) {
      await db.user.update({
        where: {
          id: user.id,
        },
        data: {
          firstName,
          lastName,
          email,
          image: resolvedImage,
        },
      });
    }

    if (subtitle) {
      await db.member.update({
        where: {
          id: member.id,
        },
        data: {
          subtitle,
        },
      });
    }
  },
  {
    body: t.Object({
      firstName: t.Optional(t.String()),
      lastName: t.Optional(t.String()),
      email: t.Optional(t.String()),
      image: t.Optional(t.File({ type: "image/*" })),
      subtitle: t.Optional(t.String()),
    }),
  }
);
