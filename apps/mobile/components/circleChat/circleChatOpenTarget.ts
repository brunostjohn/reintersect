import type { TeamHeadSource, TeamMemberReadStateSource } from "@reintersect/zero/helpers";
import type { CircleChatReadTarget } from "@/components/circleChat/circleChatPreload";
import type { CircleTeamInput } from "@/components/circlesAll/circleSignals";
import { teamHead, teamMemberReadState } from "@reintersect/zero/helpers";
import { unreadRange } from "./circleStreamRows";

interface PreloadTeam extends TeamHeadSource, Pick<CircleTeamInput, "kind" | "external"> {}

export interface CircleChatPreloadSignal {
  readonly teamId: string;
  readonly team: PreloadTeam;
  readonly membership: TeamMemberReadStateSource;
}

export const isPreloadableChatCircle = ({ team }: Pick<CircleChatPreloadSignal, "team">) =>
  team.kind === "chat" && !team.external;

export const circleChatOpenTarget = ({
  teamId,
  team,
  membership,
}: CircleChatPreloadSignal): CircleChatReadTarget => {
  const { chatReadEntryId } = teamMemberReadState(membership);
  const { latestStreamEntryId } = teamHead(team);

  return {
    kind: "read",
    teamId,
    readEntryId: chatReadEntryId,
    landing: unreadRange({ chatReadEntryId, latestStreamEntryId }) !== null,
  };
};
