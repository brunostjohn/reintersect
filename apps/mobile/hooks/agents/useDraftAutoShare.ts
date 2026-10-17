import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { isUnconnectedCircle } from "@reintersect/zero/helpers";
import { useState } from "react";

export const useDraftAutoShare = () => {
  const [organization] = useQuery(queries.orgs.agentChatAutoShare());
  const [circles] = useQuery(queries.orgs.agentChatAutoShareCircles());
  const [keepsPrivate, setKeepsPrivate] = useState(false);
  const target = circles.find(({ id }) => id === organization?.agentChatAutoShareTeamId);
  const circle = target && isUnconnectedCircle(target) ? target : undefined;

  return {
    circle,
    keepsPrivate,
    intent: circle && (keepsPrivate ? ("keepPrivate" as const) : ("share" as const)),
    toggle: () => setKeepsPrivate((current) => !current),
  };
};
