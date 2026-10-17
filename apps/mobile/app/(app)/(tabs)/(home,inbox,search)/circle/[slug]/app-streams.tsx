import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { NotificationKeys } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleChatShell } from "@/components/circleChat/CircleChatShell";
import { useCircleRouteSurface } from "@/components/circleChat/useCircleRouteSurface";
import { AppStreamsReader } from "@/components/circles/AppStreamsReader";
import { CircleBookmarks } from "@/components/circles/CircleBookmarks";
import { CircleHero } from "@/components/circles/CircleHero";
import {
  CircleScreenChrome,
  useBookmarkEditorState,
} from "@/components/circles/CircleScreenChrome";
import { CircleProvider } from "@/components/circles/circleContext";
import { useCircleHeroScroll } from "@/components/circles/useCircleHeroScroll";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { NotFoundState } from "@/components/NotFoundState";
import { ScrollInsetOverrideBarrier } from "@/components/native/ScrollInsetOverrideBarrier";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { useNotificationRead } from "@/hooks/useNotificationRead";

interface ContentProps {
  slug: string;
  onRetry: () => void;
}

const AppStreamsContent = ({ slug, onRetry }: ContentProps) => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const [circle, circleDetails] = useQuery(queries.circles.thisCircle({ circleSlug: slug }));
  const [membership, membershipDetails] = useQuery(queries.circles.meMember({ teamSlug: slug }));
  const [streams, streamsDetails] = useQuery(
    circle && queries.appStreams.forCircle({ teamId: circle.id }),
  );
  const { onScroll, pastHero, reveal, ScrollComponent, scrollY } = useCircleHeroScroll();
  const bookmarkEditor = useBookmarkEditorState();
  const isAdmin = membership?.role === "owner" || membership?.role === "admin";
  const notFound = circleDetails.type === "complete" && !circle;
  const failed = [circleDetails.type, membershipDetails.type, streamsDetails.type].includes(
    "error",
  );

  useNotificationRead(circle ? NotificationKeys.team(circle.id) : undefined);

  const hero = () => (
    <>
      <CircleHero
        scrollY={scrollY}
        section={m.circles_apps_label()}
        onPressName={() => router.dismissTo(`/circle/${slug}`)}
        onPressMembers={() => router.push(`/circle/${slug}/settings/members`)}
      />
      {circle ? (
        <CircleBookmarks teamId={circle.id} slug={slug} onEdit={bookmarkEditor.open} />
      ) : null}
    </>
  );

  const scrollFrame = (children: ReactNode) => (
    <ScrollComponent
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={{ paddingBottom: insets.bottom + tabBarInset }}
      onScroll={onScroll}
    >
      {hero()}
      {children}
    </ScrollComponent>
  );

  const renderBody = () => {
    if (notFound) return <NotFoundState message={m.circles_not_found()} />;
    if (failed) {
      return scrollFrame(
        <ListError
          message={m.circles_apps_load_failed()}
          action={{ label: m.common_actions_try_again(), onPress: onRetry }}
        />,
      );
    }
    if (!(circle && streams && membership)) return <View className="flex-1" />;
    if (streams.length === 0) {
      return scrollFrame(
        <View
          testID="appStreamsEmptyState"
          className="mx-4 mt-4 rounded-xl border border-border"
          style={{ borderCurve: "continuous" }}
        >
          <EmptyState
            size="compact"
            message={m.circles_apps_empty()}
            action={
              isAdmin
                ? {
                    label: m.circles_apps_empty_add(),
                    onPress: () =>
                      router.push({
                        params: { new: "1", slug },
                        pathname: "/circle/[slug]/settings/apps",
                      }),
                  }
                : undefined
            }
          />
        </View>,
      );
    }
    return (
      <AppStreamsReader
        teamId={circle.id}
        slug={slug}
        streams={streams}
        membershipCreatedAt={membership.createdAt}
        canManage={isAdmin}
        hero={hero}
        ScrollComponent={ScrollComponent}
        scrollFrame={scrollFrame}
        onScroll={onScroll}
      />
    );
  };

  return (
    <CircleProvider slug={slug} circle={circle}>
      <ScrollInsetOverrideBarrier />
      {renderBody()}
      <CircleScreenChrome
        slug={slug}
        circle={circle}
        title={m.circles_apps_label()}
        overHero={circle !== undefined && !pastHero}
        reveal={reveal}
        bookmarkEditor={bookmarkEditor}
        onPressTitle={() => router.dismissTo(`/circle/${slug}`)}
      />
    </CircleProvider>
  );
};

export default function CircleAppStreamsScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const [retry, setRetry] = useState(0);
  const { circle, unresolved, state, membership } = useCircleRouteSurface(slug);

  if (state === "chat" && circle !== undefined && membership !== undefined) {
    return (
      <CircleChatShell
        key={circle.id}
        entry="apps"
        slug={slug}
        circle={circle}
        membership={membership}
      />
    );
  }
  if (state !== "legacy" && !unresolved) return <Stack.Screen options={{ title: "" }} />;

  return (
    <AppStreamsContent
      key={`${slug}:${retry}`}
      slug={slug}
      onRetry={() => setRetry((current) => current + 1)}
    />
  );
}
