import type { ImageDimensions } from "@reintersect/tiptap/isomorphic";
import { ATTACHMENT_IMAGE_WIDTHS, ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import {
  getPreferredImageDimensions,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
} from "@reintersect/tiptap/isomorphic";
import { INLINE_IMAGE_WIDTH, resolveImageSource } from "@reintersect/tiptap/react-native";
import { RemoteImage } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { safeAgentLink } from "@/components/agents/AgentLink";
import { useImageLightbox } from "@/components/ImageLightbox";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { API_URL } from "@/lib/constants";
import { imageVariantWidth } from "@/lib/imageSizing";

const FALLBACK_DIMENSIONS = { height: MAX_IMAGE_HEIGHT, width: MAX_IMAGE_WIDTH };

interface LoadedImage {
  readonly key: string;
  readonly dimensions: ImageDimensions;
}

export interface MarkdownImageProps {
  src: string;
  alt: string;
  assetId?: string;
  title?: string;
  dimensions?: ImageDimensions;
}

export const useAgentImageSource = (
  { src, assetId, title, alt }: MarkdownImageProps,
  width = INLINE_IMAGE_WIDTH,
) => {
  const headers = useAuthHeaders();

  return resolveImageSource({
    src: assetId ?? (src.length > 0 ? safeAgentLink(src) : null),
    title: title ?? alt,
    width,
    assetBaseUrl: API_URL,
    assetHeaders: headers,
  });
};

export const MarkdownImage = (props: MarkdownImageProps) => {
  const lightbox = useImageLightbox();
  const { width } = useWindowDimensions();
  const imageKey = props.assetId ?? props.src;
  const [loaded, setLoaded] = useState<LoadedImage>();
  const loadedDimensions = loaded?.key === imageKey ? loaded.dimensions : undefined;
  const { aspectRatio, preferredWidth } = getPreferredImageDimensions(
    props.dimensions ?? loadedDimensions ?? FALLBACK_DIMENSIONS,
  );
  const source = useAgentImageSource(
    props,
    imageVariantWidth({
      layoutWidth: Math.min(preferredWidth, width),
      widths: ATTACHMENT_IMAGE_WIDTHS,
    }),
  );
  const viewerSource = useAgentImageSource(props, ATTACHMENT_MAX_WIDTH);

  if (source === undefined || viewerSource === undefined) return null;

  return (
    <View className="self-start" style={{ maxWidth: preferredWidth, width: "100%" }}>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={props.alt}
        onPress={guardMenuPress(() => lightbox.open({ ...viewerSource, alt: props.alt }))}
        className="overflow-hidden rounded-xl bg-muted active:opacity-80"
        style={{ aspectRatio, width: "100%" }}
      >
        <RemoteImage
          source={source}
          alt={props.alt}
          contentFit="cover"
          transition={150}
          recyclingKey={imageKey}
          style={{ flex: 1 }}
          onLoad={({ source: image }) =>
            setLoaded(
              image.width > 0 && image.height > 0
                ? { key: imageKey, dimensions: { width: image.width, height: image.height } }
                : undefined,
            )
          }
        />
      </Pressable>
    </View>
  );
};
