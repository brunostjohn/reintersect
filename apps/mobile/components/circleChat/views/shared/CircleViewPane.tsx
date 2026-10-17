import type { ReactNode } from "react";
import type { CircleChatView } from "@/components/circleChat/circleChatViews";
import type { useCircleChatSurface } from "@/components/circleChat/useCircleChatSurface";
import type { Circle } from "@/components/circles/circleContext";
import { useEffect } from "react";
import { useCircleViewPreloads } from "@/components/circleChat/views/useCircleViewPreloads";
import { captureMobileEvent } from "@/lib/analytics";
import { useSetViewingCircle } from "@/lib/presence/viewingCircle";

type CircleChatMembership = ReturnType<typeof useCircleChatSurface>["membership"];

export interface CircleViewScope {
  readonly teamId: string;
  readonly teamSlug: string;
  readonly circle: Circle;
  readonly membership: CircleChatMembership;
}

export type CircleListView = Exclude<CircleChatView, "chat" | "apps">;

export interface CircleViewPaneProps {
  readonly view: CircleListView;
  readonly teamId: string;
  readonly children: ReactNode;
}

export const CircleViewPane = ({ view, teamId, children }: CircleViewPaneProps) => {
  useSetViewingCircle({ teamId, view });
  useCircleViewPreloads({ teamId, armed: true });

  useEffect(() => {
    captureMobileEvent("circle_chat_view_opened", { target_circle_id: teamId, view });
  }, [teamId, view]);

  return children;
};
