import type { JSONContent } from "@tiptap/core";
import type { CirclePost } from "$lib/components/teams/types";
import {
  getMatchingNodes,
  getPreferredImageDimensions,
  MAX_IMAGE_WIDTH,
} from "@reintersect/tiptap/isomorphic";
import {
  attachmentImageSizes,
  attachmentVariantUrl,
  buildAttachmentPictureSources,
  isFileUploadSrc,
} from "@reintersect/tiptap-svelte";
import { FEED_CARD_IMAGE_COLUMN } from "@reintersect/tiptap-svelte/imageColumns";
import { postPreviewContent } from "$lib/components/teams/postPreviewContent";

export const feedImagePreloads = (
  posts: readonly Pick<CirclePost, "content" | "currentDecision">[],
  isPhone: boolean,
) => {
  const images = posts
    .slice(0, 6)
    .flatMap((post) =>
      post.currentDecision
        ? []
        : getMatchingNodes(postPreviewContent(post.content as JSONContent, isPhone), "image"),
    );
  const preloads = images.flatMap(({ attrs }) => {
    const { src, title, width, height } = attrs ?? {};
    if (!src) return [];

    const slotWidth =
      width && height
        ? getPreferredImageDimensions({ width: Math.round(width), height: Math.round(height) })
            .preferredWidth
        : MAX_IMAGE_WIDTH;
    const picture = isFileUploadSrc(src)
      ? buildAttachmentPictureSources({
          variantUrl: attachmentVariantUrl,
          fileUploadId: src,
          title,
          width: Math.round(width ?? 0) || undefined,
          sizes: attachmentImageSizes({ column: FEED_CARD_IMAGE_COLUMN, slotWidth }),
        })
      : undefined;
    const source = picture?.sources[0];

    return [
      {
        href: source ? undefined : (src as string),
        type: source?.type,
        imagesrcset: source?.srcset,
        imagesizes: picture?.sizes,
      },
    ];
  });

  return [
    ...new Map(preloads.map((preload) => [preload.imagesrcset ?? preload.href, preload])).values(),
  ];
};
