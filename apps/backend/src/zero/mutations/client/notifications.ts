import { SessionContext, Schema } from "@/zero";
import { Transaction } from "@rocicorp/zero";
import type { CustomMutatorDefs } from "../effectHelpers";

export interface ChangeReadStatusArgs {
  id: string;
  isRead: boolean;
}

export interface ChangeArchivedStatusArgs {
  id: string;
  isArchived: boolean;
}

export const createNotificationsClientMutators = (session: SessionContext) =>
  ({
    notifications: {
      changeReadStatus: async (tx: Transaction<Schema>, { id, isRead }: ChangeReadStatusArgs) => {
        const notification = await tx.query.notification
          .where("id", "=", id)
          .where("memberId", "=", session.memberId)
          .one()
          .run();
        if (!notification) {
          throw new Error("Notification not found");
        }
        await tx.mutate.notification.update({ id, isRead });
      },
      changeArchivedStatus: async (
        tx: Transaction<Schema>,
        { id, isArchived }: ChangeArchivedStatusArgs
      ) => {
        const notification = await tx.query.notification
          .where("id", "=", id)
          .where("memberId", "=", session.memberId)
          .one()
          .run();
        if (!notification) {
          throw new Error("Notification not found");
        }
        await tx.mutate.notification.update({ id, isArchived });
      },
    },
  }) satisfies CustomMutatorDefs;
