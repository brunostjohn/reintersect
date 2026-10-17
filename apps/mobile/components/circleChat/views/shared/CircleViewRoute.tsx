import type { CircleListView } from "./CircleViewPane";
import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { CircleChatShell } from "@/components/circleChat/CircleChatShell";
import { useCircleRouteSurface } from "@/components/circleChat/useCircleRouteSurface";

export interface CircleViewRouteProps {
  readonly view: CircleListView;
}

export const CircleViewRoute = ({ view }: CircleViewRouteProps) => {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { circle, unresolved, state, membership } = useCircleRouteSurface(slug);

  if (unresolved || state === "legacy") {
    return <Redirect href={{ pathname: "/circle/[slug]", params: { slug } }} />;
  }
  if (state === "pending" || circle === undefined || membership === undefined) {
    return <Stack.Screen options={{ title: "" }} />;
  }

  return (
    <CircleChatShell
      key={circle.id}
      entry={view}
      slug={slug}
      circle={circle}
      membership={membership}
    />
  );
};
