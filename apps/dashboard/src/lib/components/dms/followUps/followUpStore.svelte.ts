import type { FollowUpMessageKind } from "@reintersect/zero/mutations";
import type { ChatFollowUps } from "$lib/components/chatSurface/types";
import type { ChatMessageRow } from "$lib/components/circleChat/types";
import type { FollowUpMessageKey, FollowUpSource } from "./followUps";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { useZeroMutation } from "$lib/components/zero";
import { followUpKindFor, followUpsByMessage } from "./followUps";

interface ChatFollowUpStoreOptions {
  readonly rows: () => ReadonlyArray<FollowUpSource> | undefined;
  readonly key: FollowUpMessageKey;
  readonly messageKind: FollowUpMessageKind;
  readonly teamId?: () => string;
  readonly noteToSelf: () => boolean;
  readonly allows: (message: ChatMessageRow) => boolean;
}

export const createChatFollowUps = ({
  rows,
  key,
  messageKind,
  teamId,
  noteToSelf,
  allows,
}: ChatFollowUpStoreOptions): ChatFollowUps => {
  const set = useZeroMutation(() => ({
    mutator: mutators.followUp.set,
    errorMessage: m.dm_extras_follow_up_set_failed(),
  }));
  const cancel = useZeroMutation(() => ({
    mutator: mutators.followUp.cancel,
    errorMessage: m.dm_extras_follow_up_cancel_failed(),
  }));

  const lookup = $derived(followUpsByMessage({ rows: rows() ?? [], key, teamId: teamId?.() }));

  const kindFor = ({ author }: ChatMessageRow) =>
    followUpKindFor({ ownMessage: author.isViewer, noteToSelf: noteToSelf() });

  return {
    forMessage: (messageId) => lookup.get(messageId),
    allows,
    kindFor,
    set: ({ message, dueAt, source }) =>
      void set.mutate({
        messageKind,
        messageId: message.messageId,
        kind: kindFor(message),
        dueAt,
        setAt: Date.now(),
        source,
      }),
    cancel: ({ id }) => void cancel.mutate({ id }),
  };
};
