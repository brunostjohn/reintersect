import type { BookmarkEditorMode } from "@/components/circles/bookmarkForm";
import type { Circle } from "@/components/circles/circleContext";
import { Stack } from "expo-router";
import { useState } from "react";
import { BookmarkEditorSheet } from "@/components/circles/BookmarkEditorSheet";
import { CircleToolbar } from "@/components/circles/CircleToolbar";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";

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
}

export const CircleScreenChrome = ({
  slug,
  circle,
  title,
  overHero,
  bookmarkEditor,
}: CircleScreenChromeProps) => {
  const counterpart = useCircleConnectionState().identity?.counterpart;
  const shownTitle = title === circle?.name ? (counterpart?.displayName ?? title) : title;

  return (
    <>
      <Stack.Screen options={{ statusBarStyle: overHero ? "light" : "auto", title: shownTitle }} />
      <CircleToolbar slug={slug} circle={circle} onBookmarkEditor={bookmarkEditor.open} />
      <ScrollEdgeEffect
        edge="top"
        effect={overHero ? "hidden" : "soft"}
        pointerEvents="none"
        style={{ position: "absolute" }}
      />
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
