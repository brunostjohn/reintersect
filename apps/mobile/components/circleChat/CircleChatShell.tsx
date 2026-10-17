import type { Circle } from "@/components/circles/circleContext";
import type { CircleChatView } from "./circleChatViews";
import type { useCircleChatSurface } from "./useCircleChatSurface";
import { Match } from "effect";
import { useLocalSearchParams, useNavigation } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { AppLogPane } from "@/components/circleChat/apps/AppLogPane";
import { BoardView } from "@/components/circleChat/views/board/BoardView";
import { ConversationsView } from "@/components/circleChat/views/conversations/ConversationsView";
import { CircleViewPane } from "@/components/circleChat/views/shared/CircleViewPane";
import { TableView } from "@/components/circleChat/views/table/TableView";
import { CircleProvider } from "@/components/circles/circleContext";
import { useCircleWritable } from "@/components/connect/circleConnectionContext";
import { CircleChatPane } from "./CircleChatPane";
import { CircleChatShellHeader } from "./CircleChatShellHeader";
import { circleChatViewFrom } from "./circleChatViews";

type CircleChatMembership = NonNullable<ReturnType<typeof useCircleChatSurface>["membership"]>;

export interface CircleChatShellProps {
  readonly entry: CircleChatView;
  readonly slug: string;
  readonly circle: Circle;
  readonly membership: CircleChatMembership;
}

const CircleChatShellContent = ({ entry, slug, circle, membership }: CircleChatShellProps) => {
  const params = useLocalSearchParams<{
    view?: string;
    message?: string;
    focusComposer?: string;
  }>();
  const navigation = useNavigation();
  const writable = useCircleWritable();
  const view = circleChatViewFrom(params.view, entry);
  const [openFocus, setOpenFocus] = useState(
    () => params.focusComposer === "1" || (view === "chat" && params.view === undefined),
  );
  const teamId = circle.id;
  const scope = { teamId, teamSlug: slug, circle, membership };

  if (openFocus && view !== "chat") setOpenFocus(false);

  useEffect(() => {
    if (!openFocus) return;

    return navigation.addListener("blur", () => setOpenFocus(false));
  }, [navigation, openFocus]);

  return (
    <View className="flex-1 bg-background">
      {Match.value(view).pipe(
        Match.when("chat", () => (
          <CircleChatPane
            slug={slug}
            circle={circle}
            permalinkId={params.message ?? null}
            focusComposer={openFocus}
          />
        )),
        Match.when("conversations", () => (
          <CircleViewPane key="conversations" view="conversations" teamId={teamId}>
            <ConversationsView scope={scope} />
          </CircleViewPane>
        )),
        Match.when("board", () => (
          <CircleViewPane key="board" view="board" teamId={teamId}>
            <BoardView scope={scope} />
          </CircleViewPane>
        )),
        Match.when("table", () => (
          <CircleViewPane key="table" view="table" teamId={teamId}>
            <TableView scope={scope} />
          </CircleViewPane>
        )),
        Match.when("apps", () => (
          <AppLogPane slug={slug} circle={circle} membership={membership} />
        )),
        Match.exhaustive,
      )}
      <CircleChatShellHeader view={view} slug={slug} circle={circle} canCall={writable} />
    </View>
  );
};

export const CircleChatShell = (props: CircleChatShellProps) => (
  <CircleProvider slug={props.slug} circle={props.circle}>
    <CircleChatShellContent {...props} />
  </CircleProvider>
);
