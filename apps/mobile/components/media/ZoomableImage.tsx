import type { ImageProps } from "expo-image";
import type { Size } from "react-native-zoom-toolkit";
import { Image } from "expo-image";
import { useState } from "react";
import { fitContainer } from "react-native-zoom-toolkit";

export interface ZoomableImageProps {
  uri: string;
  container: Size<number>;
  headers?: Record<string, string>;
  blurhash?: string | null;
  alt?: string | null;
  cachePolicy?: ImageProps["cachePolicy"];
  onLoad?: () => void;
  onError?: () => void;
}

export const ZoomableImage = ({
  uri,
  container,
  headers,
  blurhash,
  alt,
  cachePolicy,
  onLoad,
  onError,
}: ZoomableImageProps) => {
  const [aspectRatio, setAspectRatio] = useState<number | null>(null);
  const size = aspectRatio === null ? container : fitContainer(aspectRatio, container);

  return (
    <Image
      source={{ uri, headers }}
      placeholder={blurhash ? { blurhash } : undefined}
      alt={alt ?? undefined}
      contentFit="contain"
      cachePolicy={cachePolicy}
      style={size}
      onLoad={({ source }) => {
        if (source.width > 0 && source.height > 0) setAspectRatio(source.width / source.height);
        onLoad?.();
      }}
      onError={onError}
    />
  );
};
