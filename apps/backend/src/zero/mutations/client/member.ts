import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";
import { SessionContext, Schema } from "../..";

export interface UpdateMemberProfileArgs {
  firstName: string;
  lastName: string;
  subtitle: string;
}

export const createMemberClientMutators = (session: SessionContext) =>
  ({
    member: {
      updateProfile: async (
        tx: Transaction<Schema>,
        { firstName, lastName, subtitle }: UpdateMemberProfileArgs
      ) => {
        if (firstName || lastName) {
          await tx.mutate.user.update({
            id: session.userId,
            firstName,
            lastName,
          });
        }

        if (subtitle) {
          await tx.mutate.member.update({
            id: session.memberId,
            subtitle,
          });
        }
      },
    },
  }) satisfies CustomMutatorDefs;
