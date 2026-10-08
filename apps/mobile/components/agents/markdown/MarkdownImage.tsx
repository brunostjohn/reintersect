import type { ImageDimensions } from "@reintersect/tiptap/isomorphic";
import {
  getPreferredImageDimensions,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
} from "@reintersect/tiptap/isomorphic";
import { resolveImageSource } from "@reintersect/tiptap/react-native";
import { Image } from "expo-image";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { safeAgentLink } from "@/components/agents/AgentLink";
import { useImageLightbox } from "@/components/ImageLightbox";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";
import { API_URL } from "@/lib/constants";

const FALLBACK_DIMENSIONS = { height: MAX_IMAGE_HEIGHT, width: MAX_IMAGE_WIDTH };

export interface MarkdownImageProps {
  src: string;
  alt: string;
  assetId?: string;
  title?: string;
  dimensions?: ImageDimensions;
}

export const useAgentImageSource = ({ src, assetId, title, alt }: MarkdownImageProps) => {
  const headers = useAuthHeaders();

  return resolveImageSource({
    src: assetId ?? (src.length > 0 ? safeAgentLink(src) : null),
    title: title ?? alt,
    assetBaseUrl: API_URL,
    assetHeaders: headers,
  });
};

export const MarkdownImage = (props: MarkdownImageProps) => {
  const lightbox = useImageLightbox();
  const source = useAgentImageSource(props);
  const [loaded, setLoaded] = useState<ImageDimensions>();
  const { aspectRatio, preferredWidth } = getPreferredImageDimensions(
    props.dimensions ?? loaded ?? FALLBACK_DIMENSIONS,
  );
  if (!source) return null;

  return (
    <View className="self-start" style={{ maxWidth: preferredWidth, width: "100%" }}>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel={props.alt}
        onPress={() => lightbox.open({ ...source, alt: props.alt })}
        className="overflow-hidden rounded-xl bg-muted active:opacity-80"
        style={{ aspectRatio, width: "100%" }}
      >
        <Image
          source={source}
          alt={props.alt}
          contentFit="cover"
          transition={150}
          recyclingKey={source.uri}
          style={{ flex: 1 }}
          onLoad={({ source: image }) =>
            setLoaded(
              image.width > 0 && image.height > 0
                ? { width: image.width, height: image.height }
                : undefined,
            )
          }
        />
      </Pressable>
    </View>
  );
};
