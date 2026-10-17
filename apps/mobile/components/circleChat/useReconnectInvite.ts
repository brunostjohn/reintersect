import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { useFeatureFlagResult } from "posthog-react-native";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";
import { dismissReconnect, useReconnectDismissed } from "./reconnectDismissals";

const CONNECT_FLAG = "connect";

const CIRCLE_ADMIN_ROLES: ReadonlyArray<string> = ["owner", "admin"];

const useConnectEnabled = () => {
  const flag = useFeatureFlagResult(CONNECT_FLAG, posthog);

  return dev || (flag?.variant ?? flag?.enabled) === true;
};

export const useReconnectInvite = (teamId: string) => {
  const enabled = useConnectEnabled();
  const [latestImport] = useQuery(enabled && queries.chatImports.latest({}));
  const group = pipe(
    latestImport?.groups ?? [],
    Array.findFirst(
      (candidate) =>
        candidate.teamId === teamId &&
        Array.some(candidate.channels, (channel) => channel.reconnectAfterImport),
    ),
    Option.getOrUndefined,
  );
  const teamSlug = group?.team?.slug;
  const [membership] = useQuery(teamSlug !== undefined && queries.circles.meMember({ teamSlug }));
  const [connection] = useQuery(group !== undefined && queries.connect.forCircle({ teamId }));
  const dismissed = useReconnectDismissed(teamId);
  const circleAdmin =
    membership !== undefined &&
    !membership.disabled &&
    Array.contains(CIRCLE_ADMIN_ROLES, membership.role);
  const awaitingPeer =
    connection !== undefined && connection.role === "host" && !connectIdentity(connection).live;
  const visible = group !== undefined && circleAdmin && awaitingPeer && !dismissed;

  return {
    connectionId: visible ? connection?.connectionId : undefined,
    dismiss: () => dismissReconnect(teamId),
  };
};
