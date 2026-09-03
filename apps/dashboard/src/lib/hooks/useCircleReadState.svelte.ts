import { mutators } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface UseCircleReadStateOptions {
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
    const { teamId } = this.#options;
    const { server } = this.#z.mutate(
      mutators.teamMember.markAllActivityRead({
        teamId,
      }),
    );
    void server.then(
      (result) => {
        if (result.type === "error") {
          standardErrorHandler("Failed to mark circle as read", result.error);
        }
      },
      (error) => standardErrorHandler("Failed to mark circle as read", error),
    );
  };
}

export const useCircleReadState = (options: () => UseCircleReadStateOptions) =>
  new CircleReadState(options);

export type CircleReadStateStore = ReturnType<typeof useCircleReadState>;
