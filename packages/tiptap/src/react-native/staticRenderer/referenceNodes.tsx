import type { NodeRendererProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { LINK_IMAGE_WIDTHS } from "@reintersect/effect/imageVariants";
import { linkHostname } from "@reintersect/effect/links";
import { cn, RemoteImage, Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { Globe } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, Pressable, useWindowDimensions, View } from "react-native";
import {
  type ExternalReferenceAttrs,
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
} from "#isomorphic/externalReference/attrs.ts";
import { blockGapClass } from "./blockSpacing";
import { ContentCard } from "./card";
import { ChipTrail } from "./chipTrail";
import { useBlockFrame, usePressGuard, useTiptapContentOptions } from "./context";
import { resolveImageSource } from "./imageSource";
import { imageVariantWidth } from "./imageVariantWidth";
import { openReference, ReferenceChip, ReferenceGlyph } from "./referenceChip";
import { referenceLabel } from "./referenceLabel";
import { ContentIcon } from "./symbol";

const FRAME_STYLE = { borderCurve: "continuous" } as const;

const decodeAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const referenceMeta = (attrs: ExternalReferenceAttrs, title: string) => {
  if (attrs.provider === "reintersect") return externalReferenceLabel({ ...attrs, title: null });

  const host = linkHostname(attrs.url) || attrs.url;

  return title.startsWith(host) ? m.editor_references_web_type_link() : host;
};

export const ExternalReferenceNode = ({ node, parent }: NodeRendererProps) => {
  const { renderReferenceChip } = useTiptapContentOptions();
  const attrs = Option.getOrUndefined(decodeAttrs(node.attrs));
  if (!attrs) return null;

  return (
    <ChipTrail node={node} parent={parent}>
      {renderReferenceChip ? renderReferenceChip(attrs) : <ReferenceChip attrs={attrs} />}
    </ChipTrail>
  );
};

export interface ReferenceCardImage {
  webPageId: string;
  key: string;
  width: number;
  height: number;
}

const ReferenceCardCover = ({ image }: { image: ReferenceCardImage }) => {
  const { assetBaseUrl, assetHeaders } = useTiptapContentOptions();
  const { width } = useWindowDimensions();
  const [failedPath, setFailedPath] = useState<string | null>(null);
  const variantWidth = imageVariantWidth({ layoutWidth: width, widths: LINK_IMAGE_WIDTHS });
  const path = `/link/image/${encodeURIComponent(image.webPageId)}/${encodeURIComponent(image.key)}`;
  const source = assetBaseUrl
    ? resolveImageSource({
        src: `${assetBaseUrl}${path}?w=${variantWidth}&f=webp`,
        title: null,
        assetBaseUrl,
        assetHeaders,
      })
    : undefined;

  if (!source || failedPath === path) return null;

  return (
    <RemoteImage
      source={source}
      recyclingKey={image.key}
      contentFit="cover"
      transition={150}
      onError={() => setFailedPath(path)}
      style={{ width: "100%", aspectRatio: image.width / image.height }}
    />
  );
};

export interface ReferenceCardProps {
  attrs: ExternalReferenceAttrs;
  title?: string;
  description?: string;
  image?: ReferenceCardImage;
  removedNote?: string;
}

export const ReferenceCard = ({
  attrs,
  title: liveTitle,
  description,
  image,
  removedNote,
}: ReferenceCardProps) => {
  const { onOpenLink } = useTiptapContentOptions();
  const guard = usePressGuard();
  const frame = useBlockFrame();
  const title = liveTitle || referenceLabel(attrs);

  if (removedNote !== undefined) {
    return (
      <View
        className={cn("gap-1 rounded-xl border px-4 py-3.5", frame.edge, frame.fill)}
        style={FRAME_STYLE}
      >
        <View className="flex-row items-start gap-2">
          <Text
            className="min-w-0 flex-1 font-medium text-[15px] text-muted-foreground leading-5 line-through"
            numberOfLines={1}
          >
            {title}
          </Text>
          <Text className="rounded bg-muted px-1 font-medium text-[11px] text-muted-foreground uppercase leading-4 tracking-wide">
            {m.editor_references_chip_removed()}
          </Text>
        </View>
        <Text className="text-[13px] text-muted-foreground leading-[18px]">{removedNote}</Text>
      </View>
    );
  }

  return (
    <Pressable
      className={cn("overflow-hidden rounded-xl border active:bg-muted/40", frame.edge, frame.fill)}
      style={FRAME_STYLE}
      accessibilityRole="link"
      onPress={guard(() => openReference(attrs.url, onOpenLink))}
    >
      {image ? <ReferenceCardCover image={image} /> : null}
      <View className="px-4 pt-3.5 pb-4">
        <Text className="font-medium text-[15px] text-foreground leading-5" numberOfLines={2}>
          {title}
        </Text>
        <View className="mt-1 flex-row items-center gap-1.5">
          <View className="size-4 items-center justify-center">
            <ReferenceGlyph attrs={attrs} />
          </View>
          <Text
            className="shrink text-[12.5px] text-muted-foreground leading-[18px]"
            numberOfLines={1}
          >
            {referenceMeta(attrs, title)}
          </Text>
        </View>
        {description ? (
          <Text className="mt-2 text-[13px] text-muted-foreground leading-5" numberOfLines={3}>
            {description}
          </Text>
        ) : null}
      </View>
    </Pressable>
  );
};

export const ReferenceBlockNode = ({ node, parent }: NodeRendererProps) => {
  const { renderReferenceBlock } = useTiptapContentOptions();
  const attrs = Option.getOrUndefined(decodeAttrs(node.attrs));
  if (!attrs) return null;

  return (
    <View className={blockGapClass(parent, node)}>
      {renderReferenceBlock ? renderReferenceBlock(attrs) : <ReferenceCard attrs={attrs} />}
    </View>
  );
};

export const MediaPlaceholderNode = ({ node }: NodeRendererProps) => {
  const url = typeof node.attrs?.url === "string" ? node.attrs.url : "";
  if (!url) return null;

  return (
    <ContentCard
      title={linkHostname(url) || url}
      subtitle={url}
      leading={<ContentIcon icon={Globe} size={20} tone="secondary" />}
      trailing={<ActivityIndicator size="small" />}
    />
  );
};
