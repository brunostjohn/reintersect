import type { ReactNode } from "react";
import type { ChatArchiveProvider } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { Stack, useRouter } from "expo-router";
import { Archive, MessageSquareText } from "lucide-react-native";
import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { HeaderEdgeDepth } from "@/components/native/HeaderEdgeDepth";
import { OfflineState } from "@/components/OfflineState";
import { useTabBarInset } from "@/components/tabBar/TabBarProvider";
import { ArchiveFeed, ArchiveOlderSpinner } from "./ArchiveFeed";
import { ARCHIVE_JUMP_SUPPORTED, ArchiveJumpSheet } from "./ArchiveJumpSheet";
import { ArchiveRowSkeleton } from "./ArchiveRowSkeleton";
import { ArchiveToolbar } from "./ArchiveToolbar";
import { ArchiveProvider } from "./archiveContext";
import { archiveWindow, showsArchiveChannelLabel, sortArchiveChannelIds } from "./archiveGrouping";
import { useArchiveMessages } from "./useArchiveMessages";

const SKELETON_ROWS = [0, 1, 2, 3];

interface ArchivePageCopy {
  readonly breadcrumb: () => string;
  readonly error: () => string;
}

const PAGE_COPY: Record<ChatArchiveProvider, ArchivePageCopy> = {
  discord: {
    breadcrumb: m.chat_archive_discord_page_breadcrumb,
    error: m.chat_archive_discord_page_error,
  },
  slack: { breadcrumb: m.chat_archive_page_breadcrumb, error: m.chat_archive_page_error },
};

interface FeedStateProps {
  children: ReactNode;
}

const FeedState = ({ children }: FeedStateProps) => {
  const tabBarInset = { bottom: useTabBarInset() };

  return (
    <ScrollView
      className="flex-1"
      contentInsetAdjustmentBehavior="automatic"
      contentInset={tabBarInset}
      scrollIndicatorInsets={tabBarInset}
    >
      {children}
    </ScrollView>
  );
};

export interface ArchiveScreenProps {
  slug: string;
  provider: ChatArchiveProvider;
  messageId: string | undefined;
  onRetry: () => void;
}

export const ArchiveScreen = ({ slug, provider, messageId, onRetry }: ArchiveScreenProps) => {
  const router = useRouter();
  const [channels, channelsDetails] = useQuery(
    queries.chatArchive.circleChannels({ circleSlug: slug, provider }),
  );
  const [selectedChannelIds, setSelectedChannelIds] = useState<ReadonlyArray<string>>([]);
  const [jumpOpen, setJumpOpen] = useState(false);
  const hasArchive = channels.length > 0;
  const archiveMissing = channelsDetails.type === "complete" && !hasArchive;
  const copy = PAGE_COPY[provider];
  const sourceChannelIds =
    selectedChannelIds.length > 0 ? sortArchiveChannelIds(selectedChannelIds) : undefined;
  const messagesKnown = Array.some(
    channels,
    (channel) =>
      channel.messagesImported > 0 &&
      (selectedChannelIds.length === 0 || selectedChannelIds.includes(channel.sourceChannelId)),
  );
  const showChannel = showsArchiveChannelLabel({
    channelCount: channels.length,
    selectedCount: selectedChannelIds.length,
  });
  const jumpWindow = archiveWindow(channels);
  const archive = useArchiveMessages({
    circleSlug: slug,
    enabled: hasArchive,
    messageId,
    provider,
    sourceChannelIds,
  });

  useEffect(() => {
    if (archiveMissing) router.dismissTo(`/circle/${slug}`);
  }, [archiveMissing, router, slug]);

  const toggleChannel = (sourceChannelId: string) =>
    setSelectedChannelIds((current) =>
      current.includes(sourceChannelId)
        ? Array.filter(current, (id) => id !== sourceChannelId)
        : [...current, sourceChannelId],
    );
  const showLatest = () => router.setParams({ message: undefined });
  const retry = { label: m.common_actions_try_again(), onPress: onRetry };

  const feedState = () => {
    if (archive.offline) return <OfflineState />;
    if (archive.details.type === "error") {
      return <ListError message={m.chat_archive_feed_error()} action={retry} />;
    }
    if (archive.targetNotFound) {
      return (
        <EmptyState
          size="compact"
          icon={MessageSquareText}
          message={m.chat_archive_feed_permalink_missing()}
          action={{ label: m.ui_scroll_button_latest(), onPress: showLatest }}
        />
      );
    }
    if (archive.messages.length > 0) return null;
    if (archive.details.type === "unknown") {
      return messagesKnown ? SKELETON_ROWS.map((row) => <ArchiveRowSkeleton key={row} />) : [];
    }
    return <EmptyState icon={Archive} message={m.chat_archive_feed_empty()} />;
  };

  const renderFeed = () => {
    const state = feedState();
    if (state !== null) return <FeedState>{state}</FeedState>;
    return (
      <ArchiveFeed
        listKey={`${messageId ?? "latest"}:${sourceChannelIds?.join(",") ?? ""}`}
        messages={archive.messages}
        messageId={messageId}
        targetIndex={archive.targetIndex}
        showChannel={showChannel}
        loadingNewer={archive.loadingNewer}
        onStartReached={archive.onStartReached}
        onEndReached={archive.onEndReached}
      />
    );
  };

  const renderBody = () => {
    if (channelsDetails.type === "error") {
      return (
        <FeedState>
          <ListError message={copy.error()} action={retry} />
        </FeedState>
      );
    }
    if (hasArchive) return renderFeed();
    return <View className="flex-1" />;
  };

  return (
    <ArchiveProvider circleSlug={slug} provider={provider} showChannel={showChannel}>
      <Stack.Screen options={{ title: copy.breadcrumb() }} />
      <ArchiveToolbar
        channels={channels}
        selectedChannelIds={selectedChannelIds}
        onToggleChannel={toggleChannel}
        canJump={hasArchive && ARCHIVE_JUMP_SUPPORTED}
        onJump={() => setJumpOpen(true)}
        anchored={messageId !== undefined}
        onLatest={showLatest}
      />
      <View className="flex-1 bg-background">
        {renderBody()}
        <HeaderEdgeDepth />
        {hasArchive && archive.loadingOlder && archive.messages.length > 0 ? (
          <ArchiveOlderSpinner />
        ) : null}
        {hasArchive ? (
          <ArchiveJumpSheet
            open={jumpOpen}
            onOpenChange={setJumpOpen}
            circleSlug={slug}
            provider={provider}
            sourceChannelIds={sourceChannelIds}
            windowStart={jumpWindow.start}
            windowEnd={jumpWindow.end}
            onJump={(id) => router.setParams({ message: id })}
          />
        ) : null}
      </View>
    </ArchiveProvider>
  );
};
