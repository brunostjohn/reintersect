import type { ReactNode } from "react";
import type { FileNodeAttrs, ImageNodeAttrs, NodeRendererProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { ATTACHMENT_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { RemoteImage } from "@reintersect/ui-react-native";
import { FileText } from "lucide-react-native";
import { ActivityIndicator, Pressable, useWindowDimensions, View } from "react-native";
import {
  getPreferredImageDimensions,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_WIDTH,
} from "#isomorphic/nodes/imageSizing.ts";
import { formatFileSize } from "#isomorphic/nodes/utils.ts";
import { ContentCard } from "./card";
import { usePressGuard, useTiptapContentOptions } from "./context";
import { resolveImageSource } from "./imageSource";
import { imageVariantWidth } from "./imageVariantWidth";
import { ContentIcon } from "./symbol";

const FALLBACK_IMAGE_DIMENSIONS = { height: MAX_IMAGE_HEIGHT, width: MAX_IMAGE_WIDTH };

export const ImageNode = ({ node }: NodeRendererProps) => {
  const attrs = node.attrs as unknown as ImageNodeAttrs;
  const { assetBaseUrl, assetHeaders, onPressImage } = useTiptapContentOptions();
  const guard = usePressGuard();
  const { width: viewportWidth } = useWindowDimensions();
  const { src, title, width, height, blurhash } = attrs;
  const { aspectRatio, preferredWidth } = getPreferredImageDimensions(
    width && height ? { height, width } : FALLBACK_IMAGE_DIMENSIONS,
  );

  const source = resolveImageSource({
    src,
    title,
    width: imageVariantWidth({
      layoutWidth: Math.min(preferredWidth, viewportWidth),
      widths: ATTACHMENT_IMAGE_WIDTHS,
    }),
    assetBaseUrl,
    assetHeaders,
  });

  if (!source) return null;

  return (
    <View className="my-2 self-start" style={{ maxWidth: preferredWidth, width: "100%" }}>
      <Pressable
        className="overflow-hidden rounded-xl"
        style={{ aspectRatio, width: "100%" }}
        onPress={onPressImage ? guard(() => onPressImage(attrs)) : undefined}
        disabled={!onPressImage}
        accessibilityRole={onPressImage ? "imagebutton" : "image"}
        accessibilityLabel={attrs.alt ?? title ?? undefined}
      >
        <RemoteImage
          source={source}
          placeholder={blurhash ? { blurhash } : undefined}
          alt={attrs.alt ?? title ?? undefined}
          recyclingKey={attrs.id ?? src ?? undefined}
          contentFit="cover"
          transition={150}
          style={{ flex: 1 }}
        />
      </Pressable>
    </View>
  );
};

interface FileCardProps {
  title: string | null;
  size: number | null;
  trailing?: ReactNode;
  onPress?: () => void;
}

const FileCard = ({ title, size, trailing, onPress }: FileCardProps) => (
  <ContentCard
    title={title ?? m.common_labels_file()}
    subtitle={formatFileSize(size ?? 0)}
    leading={<ContentIcon icon={FileText} size={20} tone="secondary" />}
    trailing={trailing}
    onPress={onPress}
  />
);

export const FileNode = ({ node }: NodeRendererProps) => {
  const attrs = node.attrs as unknown as FileNodeAttrs;
  const { onPressFile } = useTiptapContentOptions();

  return (
    <FileCard
      title={attrs.title}
      size={attrs.size}
      onPress={onPressFile ? () => onPressFile(attrs) : undefined}
    />
  );
};

export const ImagePlaceholderNode = ({ node }: NodeRendererProps) => {
  const width = typeof node.attrs?.width === "number" ? node.attrs.width : null;
  const height = typeof node.attrs?.height === "number" ? node.attrs.height : null;
  const { aspectRatio, preferredWidth } = getPreferredImageDimensions(
    width && height ? { height, width } : FALLBACK_IMAGE_DIMENSIONS,
  );

  return (
    <View className="my-2 self-start" style={{ maxWidth: preferredWidth, width: "100%" }}>
      <View
        className="items-center justify-center overflow-hidden rounded-xl bg-muted"
        style={{ aspectRatio, width: "100%" }}
      >
        <ActivityIndicator />
      </View>
    </View>
  );
};

export const FilePlaceholderNode = ({ node }: NodeRendererProps) => (
  <FileCard
    title={typeof node.attrs?.title === "string" ? node.attrs.title : null}
    size={typeof node.attrs?.size === "number" ? node.attrs.size : null}
    trailing={<ActivityIndicator size="small" />}
  />
);
