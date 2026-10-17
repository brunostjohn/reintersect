import type { DmConversation } from "@/components/dms/types";
import type { DmUnreadRow } from "./dmUnread";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { runMutation } from "@/lib/runMutation";
import { firstUnreadMessageId } from "./dmUnread";

const MARK_READ_DEBOUNCE_MS = 300;

interface DmUnreadLanding {
  readonly key: string | null;
}

interface ReadTarget {
  readonly zero: ReturnType<typeof useZero>;
  readonly partnerId: string;
  readonly conversation: DmConversation | undefined;
}

const markThreadRead = ({ zero, partnerId, conversation }: ReadTarget) => {
  const read =
    conversation !== undefined &&
    conversation.unreadCount === 0 &&
    conversation.markedUnreadAt == null;
  if (read) return;

  runMutation(zero.mutate(mutators.message.readMessages({ fromMemberId: partnerId })), {
    silent: true,
  });
};

export interface DmReadStateOptions {
  readonly partnerId: string;
  readonly rows: ReadonlyArray<DmUnreadRow>;
  readonly complete: boolean;
  readonly permalinked: boolean;
  readonly atEnd: boolean;
}

export const useDmReadState = ({
  partnerId,
  rows,
  complete,
  permalinked,
  atEnd,
}: DmReadStateOptions) => {
  const zero = useZero();
  const [conversation] = useQuery(queries.people.conversation({ fromMemberId: partnerId }));
  const [initialUnread, setInitialUnread] = useState<number | null>(null);
  const [landing, setLanding] = useState<DmUnreadLanding | null>(null);
  const [cleared, setCleared] = useState(false);
  const latest = useRef({ target: { zero, partnerId, conversation }, focused: false, atEnd });
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (initialUnread === null && conversation !== undefined) {
    setInitialUnread(conversation.unreadCount);
  }

  const landingReady =
    landing === null &&
    !permalinked &&
    initialUnread !== null &&
    rows.length > 0 &&
    (rows.length >= initialUnread || complete);
  if (landingReady) {
    setLanding({ key: firstUnreadMessageId({ rows, unread: initialUnread, partnerId }) });
  }

  const latestFromPartner = rows.at(-1)?.fromMemberId === partnerId;
  if (!cleared && landing?.key != null && !latestFromPartner) setCleared(true);

  useLayoutEffect(() => {
    latest.current = { ...latest.current, target: { zero, partnerId, conversation }, atEnd };
  });

  const markLatestRead = useCallback(() => {
    if (!latest.current.focused || AppState.currentState !== "active") return;
    if (pending.current !== null) clearTimeout(pending.current);

    pending.current = setTimeout(() => {
      pending.current = null;
      markThreadRead(latest.current.target);
    }, MARK_READ_DEBOUNCE_MS);
  }, []);

  useFocusEffect(
    useCallback(() => {
      latest.current.focused = true;
      if (latest.current.atEnd) markLatestRead();

      return () => {
        latest.current.focused = false;
      };
    }, [markLatestRead]),
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && latest.current.atEnd) markLatestRead();
    });

    return () => subscription.remove();
  }, [markLatestRead]);

  useEffect(
    () => () => {
      if (pending.current === null) return;

      clearTimeout(pending.current);
      markThreadRead(latest.current.target);
    },
    [],
  );

  return { firstUnreadKey: cleared ? null : (landing?.key ?? null), markLatestRead };
};
