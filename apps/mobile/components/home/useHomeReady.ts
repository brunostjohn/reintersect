import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Duration } from "effect";
import { useEffect, useState } from "react";
import { useCallsEnabled } from "@/components/calls/useCallsEnabled";
import { useChatImportFlags } from "@/components/chatArchive/useChatImportFlags";
import { listSettled, rowSettled } from "@/components/home/querySettled";
import { upcomingWindow } from "@/components/home/upcomingCalls";

const HOME_HOLD_MAX_MS = Duration.toMillis(Duration.seconds(4));

const useHoldExpired = () => {
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => setExpired(true), HOME_HOLD_MAX_MS);
    return () => clearTimeout(timer);
  }, []);

  return expired;
};

interface HomeReadyOptions {
  readonly checklistSettled: boolean;
  readonly catchUpSettled: boolean;
  readonly bodySettled: boolean;
}

export const useHomeReady = ({
  checklistSettled,
  catchUpSettled,
  bodySettled,
}: HomeReadyOptions) => {
  const callsEnabled = useCallsEnabled();
  const chatImportEnabled = useChatImportFlags().any;
  const [subscription, subscriptionDetails] = useQuery(queries.orgs.subscriptions());
  const [chatImport, chatImportDetails] = useQuery(
    chatImportEnabled && queries.chatImports.current({}),
  );
  const [calls, callsDetails] = useQuery(
    callsEnabled && queries.calls.upcomingForMember(upcomingWindow(Date.now())),
  );
  const [favourites, favouritesDetails] = useQuery(queries.favourites.mine());
  const [drafts, draftsDetails] = useQuery(queries.postDrafts.mine());
  const expired = useHoldExpired();
  const [released, setReleased] = useState(false);

  const settled =
    checklistSettled &&
    catchUpSettled &&
    bodySettled &&
    rowSettled(subscription, subscriptionDetails) &&
    (!chatImportEnabled || rowSettled(chatImport, chatImportDetails)) &&
    (!callsEnabled || listSettled(calls, callsDetails)) &&
    listSettled(favourites, favouritesDetails) &&
    listSettled(drafts, draftsDetails);

  useEffect(() => {
    if (settled) setReleased(true);
  }, [settled]);

  return released || settled || expired;
};
