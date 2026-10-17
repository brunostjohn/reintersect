import type { IframeEmbedTarget } from "@reintersect/effect/schema/embeds";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ShouldStartLoadRequest } from "react-native-webview/lib/WebViewTypes";
import type { ThemeScheme } from "@/lib/theme";
import { m } from "@reintersect/copy/messages";
import { embedFamily, isIframeEmbed, parseEmbedUrl } from "@reintersect/effect/schema/embeds";
import {
  ReferenceCard,
  useBlockFrame,
  useTiptapContentOptions,
} from "@reintersect/tiptap/react-native";
import { cn } from "@reintersect/ui-react-native";
import { Option } from "effect";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { WebView } from "react-native-webview";
import { scheduleOnRN } from "react-native-worklets";
import { PRESENCE_EASE, PRESENCE_FAST_MS, PRESENCE_MS } from "@/components/native/presenceMotion";
import { useResolvedScheme } from "@/hooks/useTheme";
import { EmbedSkeleton } from "./EmbedSkeleton";
import { EMBED_BASE_URL, embedFrameSize, embedHtml } from "./embedFrame";
import { EMBED_PROVIDER_NAMES } from "./embedProviders";
import { useEmbedReadiness } from "./useEmbedReadiness";
import { useNearViewport } from "./useNearViewport";
import { useWindowShift } from "./useWindowShift";

const FRAME_STYLE = { borderCurve: "continuous" } as const;
const WEBVIEW_CONTAINER_STYLE = { flex: 1 } as const;
const FILL = { flex: 1 } as const;

const isEmbedDocument = (url: string) => url === "about:blank" || url.startsWith(EMBED_BASE_URL);

interface IframeEmbedProps {
  target: IframeEmbedTarget;
  attrs: ExternalReferenceAttrs;
  scheme: ThemeScheme;
}

const IframeEmbed = ({ target, attrs, scheme }: IframeEmbedProps) => {
  const { onOpenLink } = useTiptapContentOptions();
  const frame = useBlockFrame();
  const { ref, near, onLayout } = useNearViewport();
  const readiness = useEmbedReadiness(target, near);
  const shifts = useWindowShift(ref, near);
  const family = embedFamily(target);
  const provider = EMBED_PROVIDER_NAMES[target._tag];
  const reduceMotion = useReducedMotion();
  const reveal = useSharedValue(Number(readiness.ready));
  const [skeletonGone, setSkeletonGone] = useState(readiness.ready);
  const skeletonStyle = useAnimatedStyle(() => ({ opacity: 1 - reveal.get() }));
  const frameStyle = useAnimatedStyle(() => ({ opacity: reveal.get() }));

  useEffect(() => {
    if (!readiness.ready) return;

    reveal.set(
      withTiming(
        1,
        { duration: reduceMotion ? PRESENCE_FAST_MS : PRESENCE_MS, easing: PRESENCE_EASE },
        (finished) => {
          if (finished) scheduleOnRN(setSkeletonGone, true);
        },
      ),
    );
  }, [readiness.ready, reduceMotion, reveal]);

  if (readiness.failed) return <ReferenceCard attrs={attrs} />;

  const shouldStart = (request: ShouldStartLoadRequest) => {
    if (!request.isTopFrame || isEmbedDocument(request.url)) return true;
    onOpenLink?.(request.url);
    return false;
  };

  return (
    <View
      ref={ref}
      onLayout={onLayout}
      className={cn(
        "overflow-hidden rounded-xl border",
        frame.edge,
        family === "video" ? "bg-black" : frame.fill,
      )}
      style={[FRAME_STYLE, embedFrameSize(target, readiness.measured)]}
      accessibilityLabel={
        family === "social"
          ? m.editor_references_embed_post_title({ provider })
          : m.editor_references_embed_player_title({ provider })
      }
    >
      {skeletonGone ? null : (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, skeletonStyle]}>
          <EmbedSkeleton
            provider={target._tag}
            layout={family === "audio" ? "player" : "post"}
            title={attrs.title ?? undefined}
          />
        </Animated.View>
      )}
      {near ? (
        <Animated.View style={[FILL, frameStyle]}>
          <WebView
            source={{ html: embedHtml({ target, scheme }), baseUrl: EMBED_BASE_URL }}
            originWhitelist={["*"]}
            scrollEnabled={false}
            bounces={false}
            showsVerticalScrollIndicator={false}
            showsHorizontalScrollIndicator={false}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            allowsLinkPreview={false}
            textInteractionEnabled={false}
            setSupportMultipleWindows={false}
            onShouldStartLoadWithRequest={shouldStart}
            onMessage={readiness.onMessage}
            containerStyle={WEBVIEW_CONTAINER_STYLE}
            style={{
              flex: 1,
              marginBottom: shifts % 2 === 0 ? 0 : StyleSheet.hairlineWidth,
              backgroundColor: "transparent",
            }}
          />
        </Animated.View>
      ) : null}
    </View>
  );
};

export const ReferenceEmbed = ({ attrs }: { attrs: ExternalReferenceAttrs }) => {
  const scheme = useResolvedScheme();
  const target = Option.getOrUndefined(parseEmbedUrl(attrs.url));

  return target && isIframeEmbed(target) ? (
    <IframeEmbed key={scheme} target={target} attrs={attrs} scheme={scheme} />
  ) : (
    <ReferenceCard attrs={attrs} />
  );
};
