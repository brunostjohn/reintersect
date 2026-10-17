import type { ReactElement } from "react";
import type { ActivityEntry } from "@/components/activity/types";
import type { Circle } from "@/components/circles/circleContext";
import type { CircleChatView } from "./circleChatViews";
import { Stack, useRouter } from "expo-router";
import { memo } from "react";
import { useActivityItemChrome } from "@/components/activity";
import { useCircleAbout } from "@/components/circleAbout/CircleAboutProvider";
import { BookmarkEditorSheet } from "@/components/circles/BookmarkEditorSheet";
import { useBookmarkEditorState } from "@/components/circles/CircleScreenChrome";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";
import { CircleChatTitle } from "./CircleChatTitle";
import { CircleChatToolbar } from "./CircleChatToolbar";
import { circleViewMenuItems, circleViewSwitchParams } from "./circleChatViews";
import { useCircleCallStart } from "./useCircleCallStart";
import { useCircleNeedsMe } from "./useCircleNeedsMe";

const SCREEN_OPTIONS = { statusBarStyle: "auto" } as const;

const NO_LEADING_ITEMS: ReadonlyArray<ReactElement> = [];

export interface CircleChatShellHeaderProps {
  readonly view: CircleChatView;
  readonly slug: string;
  readonly circle: Circle;
  readonly canCall: boolean;
}

interface ShellTitleProps {
  readonly view: CircleChatView;
  readonly teamId: string;
  readonly emoji: string;
  readonly name: string;
  readonly activity: ActivityEntry | undefined;
  readonly trailingActions: number;
}

const ShellTitle = ({ view, teamId, emoji, name, activity, trailingActions }: ShellTitleProps) => {
  const router = useRouter();
  const needsMe = useCircleNeedsMe(teamId);
  const items = circleViewMenuItems({
    current: view,
    needsMe,
    onSelect: (next) => {
      if (next !== view) router.setParams(circleViewSwitchParams(next));
    },
  });

  return (
    <CircleChatTitle
      emoji={emoji}
      name={name}
      view={view}
      items={items}
      activity={activity}
      trailingActions={trailingActions}
    />
  );
};

const CircleChatShellHeaderView = ({ view, slug, circle, canCall }: CircleChatShellHeaderProps) => {
  const circleAbout = useCircleAbout();
  const chrome = useActivityItemChrome();
  const bookmarkEditor = useBookmarkEditorState();
  const counterpart = useCircleConnectionState().identity?.counterpart;
  const callStart = useCircleCallStart({ teamId: circle.id, teamSlug: slug });
  const name = counterpart?.displayName ?? circle.name;
  const call = callStart.enabled && canCall ? callStart : undefined;
  const onChat = view === "chat";
  const leadingItems = onChat ? chrome.toolbarItems : NO_LEADING_ITEMS;
  const trailingActions = leadingItems.length > 0 ? leadingItems.length : 1;

  return (
    <>
      <Stack.Screen options={SCREEN_OPTIONS} />
      <ShellTitle
        view={view}
        teamId={circle.id}
        emoji={circle.emoji}
        name={name}
        activity={onChat ? chrome.entry : undefined}
        trailingActions={trailingActions}
      />
      <CircleChatToolbar
        slug={slug}
        circle={circle}
        aboutName={name}
        call={call}
        leadingItems={leadingItems}
        onAbout={() => circleAbout.open({ slug, from: "header" })}
        onBookmarkEditor={bookmarkEditor.open}
      />
      {chrome.sheet}
      {bookmarkEditor.mode ? (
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

const sameBookmarkIds = (prev: Circle["bookmarks"], next: Circle["bookmarks"]) =>
  prev.length === next.length && prev.every((bookmark, index) => bookmark.id === next[index]?.id);

const sameHeaderCircle = (prev: Circle, next: Circle) =>
  prev === next ||
  (prev.id === next.id &&
    prev.emoji === next.emoji &&
    prev.name === next.name &&
    prev.joinPolicy === next.joinPolicy &&
    prev.visibility === next.visibility &&
    sameBookmarkIds(prev.bookmarks, next.bookmarks));

const sameHeaderProps = (prev: CircleChatShellHeaderProps, next: CircleChatShellHeaderProps) =>
  prev.view === next.view &&
  prev.slug === next.slug &&
  prev.canCall === next.canCall &&
  sameHeaderCircle(prev.circle, next.circle);

export const CircleChatShellHeader = memo(CircleChatShellHeaderView, sameHeaderProps);
