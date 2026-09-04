import type { QueryResultType } from "@reintersect/database/zero";
import { createId } from "@paralleldrive/cuid2";
import { NotificationKeys } from "@reintersect/effect/schema";
import { mutators, type queries } from "@reintersect/zero";
import { useZero } from "$lib/components/zero";

export type PersonConversation = QueryResultType<
  typeof queries.people.myPeople
>[number]["fromConversations"][number];

interface UsePersonReadStateOptions {
  personId: string;
  conversation: PersonConversation | undefined;
}

class PersonReadState {
  #z = useZero();
  #options: UsePersonReadStateOptions;

  constructor(options: () => UsePersonReadStateOptions) {
    this.#options = $derived(options());
  }

  get unreadCount() {
    return this.#options.conversation?.unreadCount ?? 0;
  }

  get isMarkedUnread() {
    return this.#options.conversation?.markedUnreadAt != null;
  }

  get isUnread() {
    return this.unreadCount > 0 || this.isMarkedUnread;
  }

  toggle = () => {
    const { personId } = this.#options;

    if (this.isUnread) {
      this.#z.mutate(mutators.message.readMessages({ fromMemberId: personId }));
      this.#z.mutate(
        mutators.notifications.markReadByReadKey({
          readKey: NotificationKeys.conversation(personId),
        }),
      );
      return;
    }

    this.#z.mutate(
      mutators.message.markUnread({ fromMemberId: personId, conversationId: createId() }),
    );
  };
}

export const usePersonReadState = (options: () => UsePersonReadStateOptions) =>
  new PersonReadState(options);

export type PersonReadStateStore = ReturnType<typeof usePersonReadState>;
