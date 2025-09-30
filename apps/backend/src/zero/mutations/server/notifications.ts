import { CustomMutatorDefs } from "@rocicorp/zero";
import { createNotificationsClientMutators } from "../client";
import { SessionContext } from "@/zero";

export const createNotificationsServerMutators = (session: SessionContext) => {
  const { notifications } = createNotificationsClientMutators(session);

  return {
    notifications: {
      ...notifications,
    },
  } satisfies CustomMutatorDefs;
};
