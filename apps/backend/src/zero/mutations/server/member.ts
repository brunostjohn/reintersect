import { CustomMutatorDefs, Transaction } from "@rocicorp/zero";
import { SessionContext, Schema } from "../..";
import { createMemberClientMutators, UpdateMemberProfileArgs } from "../client";
import { novu } from "@/novu";
import { getFile } from "@/fs";

export const createMemberServerMutators = (session: SessionContext) => {
  const { member, ...rest } = createMemberClientMutators(session);

  return {
    ...rest,
    member: {
      ...member,
      updateProfile: async (tx: Transaction<Schema>, args: UpdateMemberProfileArgs) => {
        await member.updateProfile(tx, args);
        const user = await tx.query.user.where("id", "=", session.userId).one();

        // if (args.image) {
        //   posthog.capture({
        //     distinctId: session.userId,
        //     event: "member_image_updated",
        //     properties: {
        //       $set_once: { member_image_updated: true },
        //     },
        //   });
        //   const resolvedImage = await uploadUserImage(args.image, session.userId);
        //   await tx.mutate.user.update({
        //     id: session.userId,
        //     image: resolvedImage,
        //   });
        // }

        if (user) {
          // Update Novu subscriber for all members of this user
          const members = await tx.query.member
            .where("userId", "=", session.userId)
            .where("deactivated", "=", false);

          console.log("members", members);

          for (const member of members) {
            await novu.subscribers.patch(
              {
                email: user.email,
                firstName: user.firstName,
                lastName: user.lastName,
                avatar: user.image ? getFile({ key: user.image }) : undefined,
                data: {
                  userId: user.id,
                  orgId: session.orgId,
                },
              },
              member.id
            );
          }
        }
      },
    },
  } satisfies CustomMutatorDefs;
};
