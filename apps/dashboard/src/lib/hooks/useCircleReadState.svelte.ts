import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useZero } from "$lib/components/zero";
import { standardErrorHandler } from "$lib/utils";

interface UseCircleReadStateOptions {
  isUnread: boolean;
  teamId: string;
  chatEntryId: string | null;
}

const reportMarkReadFailure = (error: unknown) =>
  standardErrorHandler(m.errors_circle_mark_read_failed(), error);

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
    const { teamId, chatEntryId } = this.#options;
    const writes = [
      this.#z.mutate(mutators.teamMember.markAllActivityRead({ teamId })),
      ...Option.toArray(
        Option.map(Option.fromNullable(chatEntryId), (entryId) =>
          this.#z.mutate(mutators.circleChat.markRead({ teamId, entryId })),
        ),
      ),
    ];

    Array.forEach(
      writes,
      ({ server }) =>
        void server.then((result) => {
          if (result.type === "error") reportMarkReadFailure(result.error);
        }, reportMarkReadFailure),
    );
  };
}

export const useCircleReadState = (options: () => UseCircleReadStateOptions) =>
  new CircleReadState(options);

export type CircleReadStateStore = ReturnType<typeof useCircleReadState>;
