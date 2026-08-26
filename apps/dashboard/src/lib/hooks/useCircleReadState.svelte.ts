import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface UseCircleReadStateOptions {
  currentActivityId: string | null;
  isUnread: boolean;
  teamId: string;
}

class CircleReadState {
  #options: UseCircleReadStateOptions;
  #z = useZero();

  constructor(options: () => UseCircleReadStateOptions) {
    this.#options = $derived(options());
  }

  get isUnread() {
    return this.#options.isUnread;
  }

  markRead = () => {
    const { currentActivityId, teamId } = this.#options;
    const { server: activityServer } = this.#z.mutate(
      mutators.teamMember.markAllActivityRead({
        teamId,
        throughActivityId: currentActivityId,
      }),
    );
    void activityServer.then(
      (result) => {
        if (result.type === "error") {
          standardErrorHandler("Failed to mark circle activity as read", result.error);
        }
      },
      (error) => standardErrorHandler("Failed to mark circle activity as read", error),
    );

    const { server: notificationServer } = this.#z.mutate(
      mutators.notifications.markReadByDeleteKey({ deleteKey: NotificationKeys.team(teamId) }),
    );
    void notificationServer.then(
      (result) => {
        if (result.type === "error") {
          standardErrorHandler("Failed to mark circle notifications as read", result.error);
        }
      },
      (error) => standardErrorHandler("Failed to mark circle notifications as read", error),
    );
  };
}

export const useCircleReadState = (options: () => UseCircleReadStateOptions) =>
  new CircleReadState(options);

export type CircleReadStateStore = ReturnType<typeof useCircleReadState>;
