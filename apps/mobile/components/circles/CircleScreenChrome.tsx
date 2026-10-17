import type { SharedValue } from "react-native-reanimated";
import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { Circle } from "@/components/circles/circleContext";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe } from "effect";
import { Stack } from "expo-router";
import { useState } from "react";
import { BookmarkEditorSheet } from "@/components/circles/BookmarkEditorSheet";
import { CircleToolbar } from "@/components/circles/CircleToolbar";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { HeaderPillText, HeaderTitlePill } from "@/components/native/HeaderTitlePill";
import { CHAT_TOP_EDGE_EFFECT } from "@/components/native/scrollEdge";

const CIRCLE_TOOLBAR_ACTIONS = 2;

export const useBookmarkEditorState = () => {
  const [mode, setMode] = useState<BookmarkEditorMode | null>(null);
  return { close: () => setMode(null), mode, open: setMode };
};

export interface CircleScreenChromeProps {
  slug: string;
  circle: Circle | undefined;
  title: string;
  overHero: boolean;
  bookmarkEditor: ReturnType<typeof useBookmarkEditorState>;
  reveal?: SharedValue<number>;
  onPressTitle?: () => void;
}

export const CircleScreenChrome = ({
  slug,
  circle,
  title,
  overHero,
  bookmarkEditor,
  reveal,
  onPressTitle,
}: CircleScreenChromeProps) => {
  const counterpart = useCircleConnectionState().identity?.counterpart;
  const [memberships] = useQuery(queries.circles.myCircles());
  const listed =
    circle ??
    pipe(
      Array.findFirst(memberships, ({ team }) => team?.slug === slug),
      Option.flatMap(({ team }) => Option.fromNullable(team)),
      Option.getOrUndefined,
    );
  const section = title === "" || title === listed?.name ? undefined : title;

  return (
    <>
      <Stack.Screen options={{ statusBarStyle: overHero ? "light" : "auto" }} />
      <HeaderTitlePill
        testID="circleTitlePill"
        emoji={listed?.emoji}
        name={counterpart?.displayName ?? listed?.name ?? ""}
        detail={section === undefined ? undefined : <HeaderPillText text={section} fixed />}
        onPress={onPressTitle}
        hidden={listed === undefined || (reveal === undefined && title === "")}
        reveal={reveal}
        trailingActions={CIRCLE_TOOLBAR_ACTIONS}
        accessibilityValue={section}
      />
      <CircleToolbar slug={slug} circle={circle} onBookmarkEditor={bookmarkEditor.open} />
      <HeaderEdgeDepth effect={overHero ? "hidden" : CHAT_TOP_EDGE_EFFECT} />
      {circle && bookmarkEditor.mode ? (
        <BookmarkEditorSheet
          teamId={circle.id}
          slug={slug}
          mode={bookmarkEditor.mode}
          onClose={bookmarkEditor.close}
        />
      ) : null}
    </>
  );
};
