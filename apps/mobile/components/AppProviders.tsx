import type {
  MentionNodeAttrs,
  QuoteSource,
  VideoAttrs,
  VideoMomentAttrs,
} from "@reintersect/tiptap/isomorphic";
import type { FileNodeAttrs, ImageNodeAttrs } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { useZero, useQuery as useZeroQuery } from "@reintersect/database/zero/react";
import { ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import { resolveImageSource, TiptapContentProvider } from "@reintersect/tiptap/react-native";
import { queries } from "@reintersect/zero";
import * as Sentry from "@sentry/react-native";
import { useGlobalSearchParams, usePathname, useRouter, useSegments } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useLayoutEffect } from "react";
import { View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { renderIntegrationBlock } from "@/components/blocks/host/IntegrationBlockView";
import { RingHost } from "@/components/calls/ring/RingHost";
import { CircleAboutProvider } from "@/components/circleAbout/CircleAboutProvider";
import { AgentBlockCard } from "@/components/content/AgentBlockCard";
import { CallQuoteSource } from "@/components/content/CallQuoteSource";
import { renderContentMention } from "@/components/content/ContentMention";
import { renderConversationQuoteSource } from "@/components/content/ConversationQuoteSource";
import { LivePoll } from "@/components/content/LivePoll";
import { renderReferenceChip } from "@/components/content/LiveReferenceChip";
import { renderReferenceBlock } from "@/components/content/ReferenceBlock";
import { renderReferenceIcon } from "@/components/content/referenceIcon";
import { EmojiPickerProvider } from "@/components/emoji/EmojiPickerProvider";
import { Toaster } from "@/components/feedback/Toaster";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { ProvenanceSheetScope } from "@/components/ProvenanceSheet";
import { IdentityCardsProvider } from "@/components/profileCard/IdentityCardsProvider";
import { PublicLinkSheetProvider } from "@/components/publicLinks/PublicLinkSheetProvider";
import { WidgetBridge } from "@/components/WidgetBridge";
import { useAppearancePreference } from "@/hooks/useAppearancePreference";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { usePushDndGate, usePushNotifications } from "@/hooks/usePushNotifications";
import { EMOJI_RUNG, entityImageUri } from "@/lib/apolloCdn";
import { citedMessageRoute } from "@/lib/citedMessageRoute";
import { API_URL } from "@/lib/constants";
import { useMyMemberId } from "@/lib/member";
import { MemberTimeZoneBridge } from "@/lib/memberTimeZone";
import { AppPrefetches } from "@/lib/prefetch/AppPrefetches";
import { PresenceProvider } from "@/lib/presence/context";
import { RealtimeActivityProvider } from "@/lib/realtimeActivity/context";
import { TouchActivityTracker } from "@/lib/realtimeActivity/touchActivity";
import { publishRouteSnapshot } from "@/lib/routeSnapshot";
import { redirectUrlToRoute } from "@/lib/routes";
import { showToast } from "@/lib/toast";
import { EditContentSheetProvider } from "./EditContentSheet";
import { ImageLightboxProvider, useImageLightbox } from "./ImageLightbox";

const TiptapBridge = ({ children }: { children: ReactNode }) => {
  const lightbox = useImageLightbox();
  const assetHeaders = useAuthHeaders();
  const router = useRouter();
  const z = useZero();
  const myMemberId = useMyMemberId();
  const [customEmoji] = useZeroQuery(queries.customEmoji.workspace({}));

  const showReferenceFailure = () =>
    showToast({ title: m.mobile_rich_reference_unavailable(), kind: "error" });

  const resolveCustomEmoji = (id: string) => {
    const row = customEmoji.find((emoji) => emoji.id === id && emoji.deletedAt === null);
    return entityImageUri({
      image: row?.image,
      imageTransformedAt: row?.imageTransformedAt,
      context: "emoji",
      width: EMOJI_RUNG,
    });
  };

  const onPressImage = (attrs: ImageNodeAttrs) => {
    const source = resolveImageSource({
      src: attrs.src,
      title: attrs.title,
      width: ATTACHMENT_MAX_WIDTH,
      assetBaseUrl: API_URL,
      assetHeaders,
    });
    if (!source) return;
    lightbox.open({ alt: attrs.alt, blurhash: attrs.blurhash, ...source });
  };

  const onPressFile = (attrs: FileNodeAttrs) => {
    if (!attrs.id) {
      showReferenceFailure();
      return;
    }
    router.push({ pathname: "/file/[id]", params: { id: attrs.id } });
  };

  const openVideo = (id: string, timeMs = 0) => {
    router.push({ pathname: "/video/[id]", params: { id, timeMs: String(timeMs) } });
  };

  const onPressVideo = (attrs: VideoAttrs) =>
    router.push({
      pathname: "/video/[id]",
      params: { id: attrs.id, timeMs: "0", title: attrs.title ?? undefined },
    });
  const onPressVideoMoment = (attrs: VideoMomentAttrs) => openVideo(attrs.assetId, attrs.timeMs);

  const onPressQuoteSource = (source: QuoteSource) => {
    if (source.kind === "video") {
      openVideo(source.id, source.timeMs);
      return;
    }
    if (source.kind === "post") {
      router.push(`/conversation/${source.id}`);
      return;
    }
    z.run(queries.citations.citedMessage({ ref: source.id }))
      .then((message) => {
        const route = message ? citedMessageRoute(message) : null;
        if (route) {
          router.push(route);
          return;
        }
        showReferenceFailure();
      })
      .catch((error) => {
        Sentry.captureException(error);
        showReferenceFailure();
      });
  };

  const onOpenLink = (href: string) => {
    const route = redirectUrlToRoute(href);
    if (route) {
      router.push(route);
      return;
    }
    WebBrowser.openBrowserAsync(href).catch((error) => {
      Sentry.captureException(error);
      showToast({ title: m.mobile_rich_link_open_failed(), kind: "error" });
    });
  };

  const onPressMention = (attrs: MentionNodeAttrs) => {
    const { id } = attrs;
    if (!id) {
      showReferenceFailure();
      return;
    }
    if (attrs.itemType === "person") {
      router.push(`/person/${id}`);
      return;
    }
    if (attrs.itemType === "post") {
      router.push(`/conversation/${id}`);
      return;
    }
    if (attrs.itemType === "circle") {
      z.run(queries.circles.byId({ circleId: id }))
        .then((circle) => {
          if (circle?.slug) {
            router.push(`/circle/${circle.slug}`);
            return;
          }
          showReferenceFailure();
        })
        .catch((error) => {
          Sentry.captureException(error);
          showReferenceFailure();
        });
    }
  };

  return (
    <TiptapContentProvider
      assetBaseUrl={API_URL}
      assetHeaders={assetHeaders}
      highlightMemberId={myMemberId}
      resolveCustomEmoji={resolveCustomEmoji}
      guardPress={guardMenuPress}
      onOpenLink={onOpenLink}
      onPressImage={onPressImage}
      onPressFile={onPressFile}
      onPressMention={onPressMention}
      onPressVideo={onPressVideo}
      onPressVideoMoment={onPressVideoMoment}
      onPressQuoteSource={onPressQuoteSource}
      renderPoll={(attrs) => <LivePoll attrs={attrs} />}
      renderAgentBlock={(attrs) => <AgentBlockCard attrs={attrs} />}
      renderIntegrationBlock={renderIntegrationBlock}
      renderCallQuoteSource={(source) => <CallQuoteSource source={source} />}
      renderReferenceIcon={renderReferenceIcon}
      renderMention={renderContentMention}
      renderConversationQuoteSource={renderConversationQuoteSource}
      renderReferenceBlock={renderReferenceBlock}
      renderReferenceChip={renderReferenceChip}
    >
      <ProvenanceSheetScope>
        <View className="flex-1">{children}</View>
      </ProvenanceSheetScope>
    </TiptapContentProvider>
  );
};

const RouteSnapshotBridge = () => {
  const pathname = usePathname();
  const segments = useSegments();
  const { view } = useGlobalSearchParams<{ view?: string }>();

  useLayoutEffect(
    () => publishRouteSnapshot({ pathname, segments, view }),
    [pathname, segments, view],
  );

  return null;
};

const PushNotificationsBridge = () => {
  usePushNotifications();
  return null;
};

const PushDndGateBridge = () => {
  usePushDndGate();
  return null;
};

const AppearanceBridge = () => {
  useAppearancePreference();
  return null;
};

export const AppProviders = ({ children }: { children: ReactNode }) => (
  <GestureHandlerRootView style={{ flex: 1 }}>
    <RouteSnapshotBridge />
    <AppearanceBridge />
    <ImageLightboxProvider>
      <PushNotificationsBridge />
      <MemberTimeZoneBridge />
      <AppPrefetches />
      <WidgetBridge />
      <RealtimeActivityProvider>
        <TouchActivityTracker>
          <PresenceProvider>
            <PushDndGateBridge />
            <TiptapBridge>
              <EmojiPickerProvider>
                <EditContentSheetProvider>
                  <PublicLinkSheetProvider>
                    <IdentityCardsProvider>
                      <CircleAboutProvider>{children}</CircleAboutProvider>
                      <RingHost />
                    </IdentityCardsProvider>
                  </PublicLinkSheetProvider>
                </EditContentSheetProvider>
              </EmojiPickerProvider>
            </TiptapBridge>
          </PresenceProvider>
        </TouchActivityTracker>
      </RealtimeActivityProvider>
      <Toaster />
    </ImageLightboxProvider>
  </GestureHandlerRootView>
);
