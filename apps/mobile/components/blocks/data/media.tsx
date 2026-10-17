import type { FileAttrs, ImageAttrs, ReferenceAttrs } from "@reintersect/tiptap/isomorphic/blockUi";
import type { NaturalSize } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { m } from "@reintersect/copy/messages";
import { ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import {
  formatFileSize,
  parseReferenceUrl,
  webReferenceDisplayUrl,
} from "@reintersect/tiptap/isomorphic";
import { ImageAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import {
  decodeAttrs,
  fileTypeTag,
  imageBox,
  referenceDisplay,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { ReferenceChip, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Match, Option, Schema } from "effect";
import { Image } from "expo-image";
import { Download, ImageOff } from "lucide-react-native";
import { useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { BoundedMap } from "@/components/blocks/core/boundedMap";
import { BLOCK_UI_TYPE } from "@/components/blocks/core/type";
import { useBlockOpenLink } from "@/components/blocks/core/useBlockOpenLink";
import { useImageLightbox } from "@/components/ImageLightbox";
import { fileIcon } from "@/components/media/fileKind";
import { Icon } from "@/components/native/Icon";
import { DASHBOARD_URL } from "@/lib/constants";
import { useBlockAssetSource } from "./inline";

const SIZE_CLASS = {
  thumb: "w-16",
  sm: "w-full max-w-48",
  md: "w-full max-w-sm",
  full: "w-full",
} as const satisfies { readonly [Size in ImageAttrs["size"]]: string };

const NATURAL_SIZE_MEMORY = 300;

const IMAGE_LAYOUT_WIDTHS = { thumb: 64, sm: 192, md: 384, full: Infinity };

const naturalSizes = new BoundedMap<string, NaturalSize>(NATURAL_SIZE_MEMORY);

const IntrinsicSizeSchema = Schema.Struct({ width: Schema.Positive, height: Schema.Positive });

const sameSize = (left: NaturalSize | undefined, right: NaturalSize) =>
  left?.width === right.width && left.height === right.height;

interface BlockImageProps {
  readonly attrs: Pick<ImageAttrs, "assetId" | "alt" | "decorative" | "aspect" | "size">;
  readonly intrinsic?: NaturalSize;
}

const BlockImage = ({ attrs, intrinsic }: BlockImageProps) => {
  const { width } = useWindowDimensions();
  const source = useBlockAssetSource(
    attrs.assetId,
    Math.min(width, IMAGE_LAYOUT_WIDTHS[attrs.size]),
  );
  const viewerSource = useBlockAssetSource(attrs.assetId, ATTACHMENT_MAX_WIDTH);
  const lightbox = useImageLightbox();
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState<NaturalSize>();
  const decorative = attrs.decorative === true || attrs.alt === undefined;
  const natural = intrinsic ?? loaded ?? (source ? naturalSizes.get(source.uri) : undefined);
  const box = imageBox({ aspect: attrs.aspect, size: attrs.size, natural });

  if (source === undefined || viewerSource === undefined) return null;

  return (
    <Pressable
      accessible={!decorative}
      accessibilityRole={decorative ? undefined : "imagebutton"}
      accessibilityLabel={
        decorative ? undefined : m.common_a11y_view_image_with_alt({ alt: attrs.alt ?? "" })
      }
      disabled={decorative || failed}
      onPress={() => lightbox.open({ ...viewerSource, alt: attrs.alt })}
      className={cn("overflow-hidden rounded-lg bg-muted", SIZE_CLASS[attrs.size])}
      style={{ aspectRatio: failed ? undefined : box.ratio, minHeight: box.minHeight }}
    >
      {failed ? (
        <View className="flex-1 flex-row items-center justify-center gap-1.5 p-3">
          <Icon icon={ImageOff} size={16} tone="secondary" />
          {decorative ? null : (
            <Text numberOfLines={2} className={cn("shrink", BLOCK_UI_TYPE.meta)}>
              {attrs.alt}
            </Text>
          )}
        </View>
      ) : (
        <Image
          source={source}
          accessible={false}
          contentFit={box.fit}
          onLoad={({ source: image }) => {
            const size = { width: image.width, height: image.height };

            naturalSizes.set(source.uri, size);

            if (intrinsic === undefined && !sameSize(natural, size)) setLoaded(size);
          }}
          onError={() => setFailed(true)}
          style={{ flex: 1 }}
        />
      )}
      <View
        pointerEvents="none"
        className="absolute inset-0 rounded-lg border border-foreground/10"
      />
    </Pressable>
  );
};

export const ImageNode = ({ node }: NodeRendererProps) =>
  Option.match(
    Option.orElse(decodeAttrs(ImageAttrsSchema, node.attrs), () =>
      decodeAttrs(ImageAttrsSchema.from, node.attrs),
    ),
    {
      onNone: () => null,
      onSome: (attrs) => (
        <BlockImage
          attrs={attrs}
          intrinsic={Option.getOrUndefined(decodeAttrs(IntrinsicSizeSchema, node.attrs))}
        />
      ),
    },
  );

export interface BlockFileProps {
  readonly attrs: Pick<FileAttrs, "name" | "href" | "sizeBytes" | "mimeType">;
}

export const BlockFile = ({ attrs }: BlockFileProps) => {
  const openLink = useBlockOpenLink();
  const tag = fileTypeTag({ name: attrs.name, mimeType: attrs.mimeType });

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={m.common_actions_download_file({ fileName: attrs.name })}
      onPress={() => openLink(attrs.href)}
      className="min-h-11 min-w-0 flex-row items-center gap-3 rounded-lg bg-foreground/[0.04] px-3 py-2.5 active:bg-foreground/[0.07]"
    >
      <Icon icon={fileIcon(attrs.mimeType ?? "")} size={20} tone="secondary" />
      <View className="min-w-0 flex-1">
        <BlockLabel labelRole="title" text={attrs.name} className={BLOCK_UI_TYPE.label} />
        {tag === undefined && attrs.sizeBytes === undefined ? null : (
          <View className="min-w-0 flex-row items-center gap-1.5">
            {tag === undefined ? null : (
              <View className="rounded-[5px] bg-muted px-[5px] py-px">
                <Text className="font-bold text-[10px] text-tone-neutral uppercase leading-[14px] tracking-wider">
                  {tag}
                </Text>
              </View>
            )}
            {attrs.sizeBytes === undefined ? null : (
              <Text numberOfLines={1} className={cn("shrink tabular-nums", BLOCK_UI_TYPE.meta)}>
                {formatFileSize(attrs.sizeBytes)}
              </Text>
            )}
          </View>
        )}
      </View>
      <Icon icon={Download} size={16} tone="secondary" />
    </Pressable>
  );
};

const REFERENCE_OPTIONS = { appOrigins: [DASHBOARD_URL] };

export interface BlockReferenceProps {
  readonly attrs: Pick<ReferenceAttrs, "url" | "display">;
}

export const BlockReference = ({ attrs }: BlockReferenceProps) => {
  const { renderReferenceBlock, renderReferenceChip } = useTiptapContentOptions();
  const openLink = useBlockOpenLink();
  const reference = parseReferenceUrl(attrs.url, REFERENCE_OPTIONS);
  const display =
    reference === undefined
      ? "link"
      : referenceDisplay({
          requested: attrs.display,
          hasBlockPreview: renderReferenceBlock !== undefined,
          ready: true,
        });

  return Match.value(display).pipe(
    Match.when("block", () =>
      reference && renderReferenceBlock ? renderReferenceBlock(reference) : null,
    ),
    Match.when("chip", () =>
      reference === undefined ? null : (
        <Text>
          {renderReferenceChip ? (
            renderReferenceChip(reference)
          ) : (
            <ReferenceChip attrs={reference} />
          )}
        </Text>
      ),
    ),
    Match.orElse(() => (
      <Text
        accessibilityRole="link"
        onPress={() => openLink(attrs.url)}
        className={cn(BLOCK_UI_TYPE.body, "text-tone-info underline")}
      >
        {webReferenceDisplayUrl(attrs.url)}
      </Text>
    )),
  );
};
