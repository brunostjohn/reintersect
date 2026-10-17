import { connectionKindLock, isChatCapableCircle } from "@reintersect/database/circleChat";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import {
  circleChatSettingsState,
  circleKindEditable,
} from "@/components/circles/settings/circleChatSettingsState";
import { useCircleChatFlag } from "@/hooks/useCircleChatFlag";

export const useCircleChatSettings = (teamId: string | undefined) => {
  const flag = useCircleChatFlag();
  const [row, details] = useQuery(
    flag === true && teamId !== undefined && queries.circleChat.membership({ teamId }),
  );
  const membership = row?.teamId === teamId ? row : undefined;
  const team = membership?.team?.id === teamId ? membership?.team : undefined;
  const settled = teamId !== undefined && (details.type === "complete" || details.type === "error");
  const state = circleChatSettingsState({
    flag,
    settled,
    team: team && { kind: team.kind, chatCapable: isChatCapableCircle(team) },
  });
  const kindLock =
    flag === true && team ? Option.getOrUndefined(connectionKindLock(team)) : undefined;

  return {
    state,
    kind: team?.kind,
    kindLock,
    kindEditable: circleKindEditable({ state, kindLock }),
    notificationMode: membership?.chatNotificationMode,
  };
};
