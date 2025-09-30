import { CustomMutatorDefs } from "@rocicorp/zero";
import { SessionContext } from "../..";
import { createMemberClientMutators } from "../client";

export const createMemberServerMutators = (session: SessionContext) => {
  const { member, ...rest } = createMemberClientMutators(session);

  return {
    ...rest,
    member: {
      ...member,
    },
  } satisfies CustomMutatorDefs;
};
