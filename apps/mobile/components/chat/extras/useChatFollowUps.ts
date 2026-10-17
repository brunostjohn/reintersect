import type { MutatorResult } from "@reintersect/database/zero";
import type { FollowUpMessageKind } from "@reintersect/zero/mutations";
import type { ChatFollowUpLookup, FollowUpMessageKey } from "@/components/chat/model/followUps";
import type { ChatFollowUps } from "@/components/chat/model/surface";
import type { ChatMessageRow } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useMemo } from "react";
import { followUpKindFor, followUpsByMessage } from "@/components/chat/model/followUps";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

export interface ChatFollowUpsOptions {
  readonly enabled: boolean;
  readonly allowed: boolean;
  readonly key: FollowUpMessageKey;
  readonly messageKind: FollowUpMessageKind;
  readonly teamId?: string;
  readonly noteToSelf: boolean;
  readonly allowsMessage: (message: ChatMessageRow) => boolean;
}

export interface TrackedFollowUps extends ChatFollowUps {
  readonly lookup: ChatFollowUpLookup;
}

const report = (mutate: () => MutatorResult, failure: string) =>
  void observeMutation(mutate).confirmed.then((confirmed) => {
    if (!confirmed) showToast({ kind: "error", title: failure });
  });

export const useChatFollowUps = ({
  enabled,
  allowed,
  key,
  messageKind,
  teamId,
  noteToSelf,
  allowsMessage,
}: ChatFollowUpsOptions): TrackedFollowUps => {
  const zero = useZero();
  const [rows] = useQuery(enabled && queries.dmExtras.myFollowUps({}));
  const lookup = useMemo(
    () => followUpsByMessage({ rows: rows ?? [], key, teamId }),
    [rows, key, teamId],
  );

  return useMemo(() => {
    const kindFor = ({ author }: ChatMessageRow) =>
      followUpKindFor({ ownMessage: author.isViewer, noteToSelf });

    return {
      lookup,
      forMessage: (messageId) => lookup.get(messageId),
      allows: (message) => allowed && allowsMessage(message),
      kindFor,
      set: ({ message, dueAt, source }) =>
        report(
          () =>
            zero.mutate(
              mutators.followUp.set({
                messageKind,
                messageId: message.messageId,
                kind: kindFor(message),
                dueAt,
                setAt: Date.now(),
                source,
              }),
            ),
          m.dm_extras_follow_up_set_failed(),
        ),
      cancel: ({ id }) =>
        report(
          () => zero.mutate(mutators.followUp.cancel({ id })),
          m.dm_extras_follow_up_cancel_failed(),
        ),
    };
  }, [zero, lookup, allowed, allowsMessage, messageKind, noteToSelf]);
};
