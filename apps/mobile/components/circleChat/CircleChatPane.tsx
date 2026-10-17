import type { Circle } from "@/components/circles/circleContext";
import { memo, useEffect, useMemo } from "react";
import { useCircleViewPreloads } from "@/components/circleChat/views/useCircleViewPreloads";
import { useHideTabBar } from "@/components/tabBar/TabBarProvider";
import { captureMobileEvent } from "@/lib/analytics";
import { useSetViewingCircle } from "@/lib/presence/viewingCircle";
import { CircleChatBody } from "./CircleChatBody";
import { createCircleChatSurface } from "./circleSurface";
import { useCircleChatStream } from "./useCircleChatStream";

export interface CircleChatPaneProps {
  readonly slug: string;
  readonly circle: Circle;
  readonly permalinkId: string | null;
  readonly focusComposer: boolean;
}

const CircleChatPaneView = ({ slug, circle, permalinkId, focusComposer }: CircleChatPaneProps) => {
  const teamId = circle.id;
  const surface = useMemo(
    () => createCircleChatSurface({ teamId, teamSlug: slug }),
    [teamId, slug],
  );
  const stream = useCircleChatStream({ teamId, teamSlug: slug, permalinkId });

  useCircleViewPreloads({
    teamId,
    armed: stream.chatWindow.status === "ready" && stream.chatWindow.landing === null,
  });

  useHideTabBar();
  useSetViewingCircle({ teamId, view: "chat" });

  useEffect(() => {
    captureMobileEvent("circle_chat_view_opened", { target_circle_id: teamId, view: "chat" });
  }, [teamId]);

  return (
    <CircleChatBody
      slug={slug}
      circle={circle}
      surface={surface}
      stream={stream}
      focusComposer={focusComposer}
    />
  );
};

export const CircleChatPane = memo(CircleChatPaneView);
