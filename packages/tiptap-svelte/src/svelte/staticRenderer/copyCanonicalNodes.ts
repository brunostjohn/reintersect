import {
  customEmojiShortcode,
  ExternalReferenceAttrsSchema,
  externalReferenceLabel,
  externalReferenceText,
  VideoAttrsSchema,
  VideoMomentAttrsSchema,
  videoMomentText,
  videoText,
} from "@reintersect/tiptap/isomorphic";
import { Option, Schema } from "effect";

const REFERENCE_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-provider",
  "data-identifier",
  "data-url",
  "data-title",
] as const;

const decodeReferenceAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

const MENTION_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-id",
  "data-text",
  "data-mention-type",
  "data-mention-id",
  "data-mention-emoji",
  "data-mention-context",
] as const;

const VIDEO_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-id",
  "data-title",
  "data-size",
  "data-mime-type",
  "data-duration-ms",
  "data-aspect-ratio",
] as const;

const VIDEO_MOMENT_CLIPBOARD_ATTRIBUTES = [
  "data-type",
  "data-asset-id",
  "data-time-ms",
  "data-label",
] as const;

const decodeVideoAttrs = Schema.decodeUnknownOption(VideoAttrsSchema);

const decodeVideoMomentAttrs = Schema.decodeUnknownOption(VideoMomentAttrsSchema);

export const referenceAttrsOf = (element: Element) => ({
  provider: element.getAttribute("data-provider"),
  identifier: element.getAttribute("data-identifier"),
  url: element.getAttribute("data-url"),
  title: element.getAttribute("data-title"),
});

const copyReferenceAttributes = (from: Element, to: Element) => {
  for (const attribute of REFERENCE_CLIPBOARD_ATTRIBUTES) {
    const value = from.getAttribute(attribute);
    if (value !== null) to.setAttribute(attribute, value);
  }
};

const canonicalizeReferenceBlocks = (root: HTMLElement) => {
  const blocks = Array.from(root.querySelectorAll<HTMLElement>('[data-type="referenceBlock"]'));

  for (const block of blocks) {
    const canonical = root.ownerDocument.createElement("div");
    const link = root.ownerDocument.createElement("a");
    const attrs = referenceAttrsOf(block);

    copyReferenceAttributes(block, canonical);
    if (attrs.url !== null) link.setAttribute("href", attrs.url);
    link.textContent = Option.match(decodeReferenceAttrs(attrs), {
      onNone: () => "",
      onSome: externalReferenceLabel,
    });
    canonical.append(link);
    block.replaceWith(canonical);
  }

  return blocks.length > 0;
};

const canonicalizeExternalReferences = (root: HTMLElement) => {
  const references = Array.from(
    root.querySelectorAll<HTMLElement>('[data-type="externalReference"]'),
  );

  for (const reference of references) {
    const canonical = root.ownerDocument.createElement("span");
    copyReferenceAttributes(reference, canonical);
    canonical.textContent = externalReferenceText(referenceAttrsOf(reference));
    reference.replaceWith(canonical);
  }

  return references.length > 0;
};

const canonicalizeCustomEmoji = (root: HTMLElement) => {
  const emoji = Array.from(root.querySelectorAll<HTMLElement>('[data-type="customEmoji"]'));

  for (const element of emoji) {
    const canonical = root.ownerDocument.createElement("span");
    const name = element.getAttribute("data-name") ?? "";
    canonical.setAttribute("data-type", "customEmoji");
    canonical.setAttribute("data-id", element.getAttribute("data-id") ?? "");
    canonical.setAttribute("data-name", name);
    canonical.textContent = customEmojiShortcode(name);
    element.replaceWith(canonical);
  }

  return emoji.length > 0;
};

const canonicalizeMentions = (root: HTMLElement) => {
  const mentions = Array.from(root.querySelectorAll<HTMLElement>('[data-type="mention"]'));

  for (const mention of mentions) {
    const canonical = root.ownerDocument.createElement("span");
    for (const attribute of MENTION_CLIPBOARD_ATTRIBUTES) {
      const value = mention.getAttribute(attribute);
      if (value !== null) canonical.setAttribute(attribute, value);
    }
    canonical.textContent = `@${mention.getAttribute("data-text") ?? mention.textContent ?? ""}`;
    mention.replaceWith(canonical);
  }

  return mentions.length > 0;
};

interface ReplaceWithCanonicalOptions {
  element: Element;
  tagName: "div" | "span";
  attributes: readonly string[];
  text: string;
}

const numericAttribute = (element: Element, name: string) => {
  const value = element.getAttribute(name);

  return value === null ? null : Number(value);
};

const replaceWithCanonical = ({
  element,
  tagName,
  attributes,
  text,
}: ReplaceWithCanonicalOptions) => {
  const canonical = element.ownerDocument.createElement(tagName);

  for (const attribute of attributes) {
    const value = element.getAttribute(attribute);
    if (value !== null) canonical.setAttribute(attribute, value);
  }

  canonical.textContent = text;
  element.replaceWith(canonical);
};

const canonicalizeVideos = (root: HTMLElement) => {
  const videos = Array.from(root.querySelectorAll('[data-type="video"]'));

  for (const video of videos) {
    const attrs = decodeVideoAttrs({
      id: video.getAttribute("data-id"),
      title: video.getAttribute("data-title"),
      size: numericAttribute(video, "data-size"),
      type: video.getAttribute("data-mime-type"),
      durationMs: numericAttribute(video, "data-duration-ms"),
      aspectRatio: video.getAttribute("data-aspect-ratio"),
    });

    replaceWithCanonical({
      element: video,
      tagName: "div",
      attributes: VIDEO_CLIPBOARD_ATTRIBUTES,
      text: Option.match(attrs, {
        onNone: () => video.getAttribute("data-title") ?? "",
        onSome: videoText,
      }),
    });
  }

  return videos.length > 0;
};

const canonicalizeVideoMoments = (root: HTMLElement) => {
  const moments = Array.from(root.querySelectorAll('[data-type="videoMoment"]'));

  for (const moment of moments) {
    const attrs = decodeVideoMomentAttrs({
      assetId: moment.getAttribute("data-asset-id"),
      timeMs: numericAttribute(moment, "data-time-ms"),
      label: moment.getAttribute("data-label"),
    });

    replaceWithCanonical({
      element: moment,
      tagName: "span",
      attributes: VIDEO_MOMENT_CLIPBOARD_ATTRIBUTES,
      text: Option.match(attrs, {
        onNone: () => moment.getAttribute("data-label") ?? "",
        onSome: videoMomentText,
      }),
    });
  }

  return moments.length > 0;
};

export const canonicalizeAtomicNodes = (root: HTMLElement) => {
  const hasMentions = canonicalizeMentions(root);
  const hasBlocks = canonicalizeReferenceBlocks(root);
  const hasReferences = canonicalizeExternalReferences(root);
  const hasCustomEmoji = canonicalizeCustomEmoji(root);
  const hasVideos = canonicalizeVideos(root);
  const hasVideoMoments = canonicalizeVideoMoments(root);

  return (
    hasMentions || hasBlocks || hasReferences || hasCustomEmoji || hasVideos || hasVideoMoments
  );
};
