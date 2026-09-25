import { m } from "@reintersect/copy/messages";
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
          standardErrorHandler(m.errors_circle_mark_read_failed(), result.error);
        }
      },
      (error) => standardErrorHandler(m.errors_circle_mark_read_failed(), error),
    );
  };
}

export const useCircleReadState = (options: () => UseCircleReadStateOptions) =>
  new CircleReadState(options);

export type CircleReadStateStore = ReturnType<typeof useCircleReadState>;
