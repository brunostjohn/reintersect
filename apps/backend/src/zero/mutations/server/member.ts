import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectServerHelpers";
import { SessionContext } from "../..";
import { createMemberClientMutators, UpdateMemberProfileArgs } from "../client";
import { Schema } from "@/zero";
import { getMeiliIndex } from "@/meilisearch";
import assert from "assert";
import { getFile } from "@/fs";
import { log } from "@/log";

export const createMemberServerMutators = (session: SessionContext) => {
  const { member, ...rest } = createMemberClientMutators(session);

  return {
    ...rest,
    member: {
      ...member,
      updateProfile: async (
        tx: Transaction<Schema>,
        { firstName, lastName, subtitle }: UpdateMemberProfileArgs
      ) => {
        await member.updateProfile(tx, { firstName, lastName, subtitle });

        const memberProfile = await tx.query.member
          .where("id", "=", session.memberId)
          .related("user", (q) => q.one())
          .one()
          .run();

        assert(!!memberProfile, "Member profile not found");
        assert(!!memberProfile.user, "User not found");
        assert(!!memberProfile.user.firstName, "User first name not found");
        assert(!!memberProfile.user.lastName, "User last name not found");

        const task = await getMeiliIndex("members").addDocuments(
          [
            {
              id: memberProfile.id,
              userId: memberProfile.user.id,
              firstName: memberProfile.user.firstName,
              lastName: memberProfile.user.lastName,
              subtitle: memberProfile.subtitle ?? undefined,
              avatar: getFile({ key: memberProfile.user.image }),
              orgId: memberProfile.organizationId,
              createdAt: Math.floor(new Date(memberProfile.createdAt).getTime() / 1000),
              name: `${memberProfile.user.firstName} ${memberProfile.user.lastName}`,
              email: memberProfile.user.email,
            },
          ],
          {
            primaryKey: "id",
          }
        );

        log.debug(task, "Added member to MeiliSearch");
      },
    },
  } satisfies CustomMutatorDefs;
};
