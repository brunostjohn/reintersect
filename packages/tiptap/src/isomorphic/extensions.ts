import type { Extensions } from "@tiptap/core";
import type { TiptapContentType } from "./contentTypes";
import { StarterKit, type StarterKitOptions } from "@tiptap/starter-kit";
import { AgentBlock } from "./agentBlock";
import { CustomEmoji } from "./customEmoji";
import { getDecisionDetailsExtensions } from "./decisionDetails";
import { ExternalReference, ReferenceBlock } from "./externalReference";
import { INTEGRATION_BLOCK_CONTENT_TYPES, IntegrationBlock } from "./integrationBlock";
import { Mention } from "./mention";
import { File, FilePlaceholder, Image, ImagePlaceholder, MediaPlaceholder } from "./nodes";
import { Poll } from "./poll";
import { Provenance } from "./provenance";
import { QUOTABLE_CONTENT_TYPES, Quote } from "./quote";
import { ReadOnlyEmoji } from "./readOnlyEmoji";
import { getStoryExtensions, StoryStarterKit } from "./story";
import { getTableExtensions } from "./table";
import { Video, VideoMoment, VideoPlaceholder } from "./video";
import { VoiceMemo } from "./voiceMemo";

export interface BaseExtensionOptions {
  type: TiptapContentType;
}

const RICH_TEXT_STARTER_KIT_OPTIONS = {
  heading: {
    levels: [1, 2, 3],
    HTMLAttributes: {
      class: "tiptap-heading",
    },
  },
  link: {
    enableClickSelection: true,
    openOnClick: false,
  },
  codeBlock: {
    defaultLanguage: "typescript",
  },
} satisfies Partial<StarterKitOptions>;

const getStarterKit = ({ type }: BaseExtensionOptions) => {
  if (type === "agentPrompt") {
    return StarterKit.configure({
      heading: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      bold: false,
      link: false,
      italic: false,
      underline: false,
      strike: false,
      code: false,
    });
  }

  if (type === "title") {
    return StarterKit.configure({
      heading: false,
      codeBlock: false,
      blockquote: false,
      horizontalRule: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      bold: false,
      link: false,
      italic: false,
      underline: false,
      strike: false,
      code: false,
    });
  }

  if (type === "story") {
    return StoryStarterKit.configure({
      ...RICH_TEXT_STARTER_KIT_OPTIONS,
      document: false,
      undoRedo: false,
      trailingNode: false,
    });
  }

  return StarterKit.configure(RICH_TEXT_STARTER_KIT_OPTIONS);
};

/** UI-free extensions that define the canonical schema for each editor content type. */
export const getBaseExtensions = (options: BaseExtensionOptions): Extensions => {
  const starterKit = getStarterKit(options);

  if (options.type === "title") {
    return [starterKit, ReadOnlyEmoji, CustomEmoji().baseNodeCreate()];
  }

  if (options.type === "agentPrompt") {
    return [
      starterKit,
      Mention().baseNodeCreate(),
      ExternalReference().baseNodeCreate(),
      ReadOnlyEmoji,
      CustomEmoji().baseNodeCreate(),
    ];
  }

  if (options.type === "story") {
    return [
      starterKit,
      Mention().baseNodeCreate(),
      ExternalReference().baseNodeCreate(),
      ReferenceBlock().baseNodeCreate(),
      Quote().baseNodeCreate(),
      File,
      FilePlaceholder,
      Image,
      ImagePlaceholder,
      MediaPlaceholder,
      Video().baseNodeCreate(),
      VideoPlaceholder,
      ...getTableExtensions(),
      ReadOnlyEmoji,
      CustomEmoji().baseNodeCreate(),
      Provenance().baseMarkCreate(),
      ...getStoryExtensions(),
    ];
  }

  const referenceBlockExtensions =
    options.type === "posts" || options.type === "comments"
      ? [ReferenceBlock().baseNodeCreate(), Poll().baseNodeCreate(), ...getTableExtensions()]
      : [];
  const messageBlockExtensions =
    options.type === "messages" ? [ReferenceBlock().baseNodeCreate()] : [];
  const agentBlockExtensions = options.type === "comments" ? [AgentBlock().baseNodeCreate()] : [];
  const integrationBlockExtensions = INTEGRATION_BLOCK_CONTENT_TYPES.has(options.type)
    ? [IntegrationBlock().baseNodeCreate()]
    : [];
  const textExtensions = [
    starterKit,
    Mention().baseNodeCreate(),
    ExternalReference().baseNodeCreate(),
    ...referenceBlockExtensions,
    ...messageBlockExtensions,
    ...agentBlockExtensions,
    ...integrationBlockExtensions,
    ReadOnlyEmoji,
    CustomEmoji().baseNodeCreate(),
  ];
  if (options.type === "resolutionNote") return textExtensions;

  const richTextExtensions = [
    ...textExtensions,
    File,
    FilePlaceholder,
    ImagePlaceholder,
    MediaPlaceholder,
    Image,
    Video().baseNodeCreate(),
    VideoPlaceholder,
    VideoMoment().baseNodeCreate(),
    VoiceMemo().baseNodeCreate(),
  ];

  if (options.type === "decisions") {
    return [
      ...richTextExtensions,
      Provenance().baseMarkCreate(),
      ...getDecisionDetailsExtensions(),
    ];
  }

  return QUOTABLE_CONTENT_TYPES.has(options.type)
    ? [...richTextExtensions, Quote().baseNodeCreate()]
    : richTextExtensions;
};
