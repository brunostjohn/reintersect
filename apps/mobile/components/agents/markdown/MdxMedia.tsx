import type { MdxAttributes, MdxBlockProps } from "./types";
import { m } from "@reintersect/copy/messages";
import { ATTACHMENT_IMAGE_WIDTHS, ATTACHMENT_MAX_WIDTH } from "@reintersect/effect/imageVariants";
import { ContentCard, useTiptapContentOptions } from "@reintersect/tiptap/react-native";
import { RemoteImage } from "@reintersect/ui-react-native";
import { FileText, Play } from "lucide-react-native";
import { Pressable, ScrollView } from "react-native";
import { useImageLightbox } from "@/components/ImageLightbox";
import { guardMenuPress } from "@/components/menus/menuPressGuard";
import { Icon } from "@/components/native/Icon";
import { imageVariantWidth } from "@/lib/imageSizing";
import { mdxChildren, numberAttr, stringAttr } from "./attrs";
import { MarkdownImage, useAgentImageSource } from "./MarkdownImage";

const THUMBNAIL = { width: 200, height: 150 };

const EMPTY_IMAGE = { src: "", alt: "" };

const imageProps = (attributes: MdxAttributes) => {
  const src = stringAttr(attributes.src);
  const assetId = stringAttr(attributes.assetId);
  const width = numberAttr(attributes.width);
  const height = numberAttr(attributes.height);
  if (assetId === undefined && !src?.startsWith("https://")) return undefined;
  return {
    src: src ?? "",
    assetId,
    alt: stringAttr(attributes.alt) ?? "",
    title: stringAttr(attributes.title),
    dimensions: width && height ? { width, height } : undefined,
  };
};

export const MdxImage = ({ token }: MdxBlockProps) => {
  const props = imageProps(token.attributes);
  return props === undefined ? null : <MarkdownImage {...props} />;
};

const GalleryThumbnail = ({ attributes }: { attributes: MdxAttributes }) => {
  const lightbox = useImageLightbox();
  const props = imageProps(attributes);
  const source = useAgentImageSource(
    props ?? EMPTY_IMAGE,
    imageVariantWidth({ layoutWidth: THUMBNAIL.width, widths: ATTACHMENT_IMAGE_WIDTHS }),
  );
  const viewerSource = useAgentImageSource(props ?? EMPTY_IMAGE, ATTACHMENT_MAX_WIDTH);
  if (props === undefined || source === undefined || viewerSource === undefined) return null;

  return (
    <Pressable
      accessibilityRole="imagebutton"
      accessibilityLabel={props.alt}
      onPress={guardMenuPress(() => lightbox.open({ ...viewerSource, alt: props.alt }))}
      className="overflow-hidden rounded-xl bg-muted active:opacity-80"
      style={THUMBNAIL}
    >
      <RemoteImage
        source={source}
        alt={props.alt}
        contentFit="cover"
        transition={150}
        style={THUMBNAIL}
      />
    </Pressable>
  );
};

export const MdxGallery = ({ token }: MdxBlockProps) => (
  <ScrollView
    horizontal
    nestedScrollEnabled
    showsHorizontalScrollIndicator={false}
    contentContainerClassName="gap-2"
  >
    {mdxChildren(token, "Image").map((image, index) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: parsed MDX children have no stable identity
      <GalleryThumbnail key={index} attributes={image.attributes} />
    ))}
  </ScrollView>
);

export const MdxVideo = ({ token }: MdxBlockProps) => {
  const { onPressVideoMoment } = useTiptapContentOptions();
  const assetId = stringAttr(token.attributes.assetId);
  const start = numberAttr(token.attributes.start) ?? 0;
  if (assetId === undefined) return null;

  return (
    <ContentCard
      title={m.video_untitled()}
      leading={<Icon icon={Play} size={20} tone="label" />}
      onPress={() =>
        onPressVideoMoment?.({ assetId, timeMs: Math.round(Math.max(0, start) * 1000), label: "" })
      }
    />
  );
};

export const MdxFileDownload = ({ token }: MdxBlockProps) => {
  const { onPressFile } = useTiptapContentOptions();
  const id = stringAttr(token.attributes.attachmentId);
  if (id === undefined) return null;

  return (
    <ContentCard
      title={stringAttr(token.attributes.label) ?? m.common_labels_file()}
      leading={<Icon icon={FileText} size={20} tone="label" />}
      onPress={() => onPressFile?.({ id, title: null, size: null, type: null, file: null })}
    />
  );
};
