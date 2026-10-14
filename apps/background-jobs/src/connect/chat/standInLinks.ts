import type { JSONContent } from "@tiptap/core";
import type { ChatFileResource } from "#connect/chat/types";
import { formatVideoTimestamp, videoMomentSearch } from "@reintersect/effect/schema";
import {
  mentionAttrsOption,
  textNode,
  VideoMomentAttrsSchema,
} from "@reintersect/tiptap/isomorphic";
import { Option, Record, Schema } from "effect";
import { linkedText, rewriteNodes, stringAttr } from "#connect/chat/standInNodes";
import { withUrlSearch } from "#connect/messages/links";

export interface MomentLinksOptions {
  readonly document: JSONContent;
  readonly viewUrl: string;
  readonly files: Readonly<Record<string, Pick<ChatFileResource, "viewerUrl">>>;
}

export const withMomentLinks = ({ document, viewUrl, files }: MomentLinksOptions) =>
  rewriteNodes(document, (node) =>
    Option.flatMap(
      Option.liftPredicate(node, ({ type }) => type === "videoMoment"),
      ({ attrs }) =>
        Option.map(
          Schema.decodeUnknownOption(VideoMomentAttrsSchema)(attrs),
          ({ assetId, timeMs }) => {
            const label = formatVideoTimestamp(timeMs);

            return [
              Record.has(files, assetId)
                ? linkedText(
                    label,
                    withUrlSearch(viewUrl, videoMomentSearch({ fileUploadId: assetId, timeMs })),
                  )
                : textNode(label),
            ];
          },
        ),
    ),
  );

export interface ConversationLinksOptions {
  readonly document: JSONContent;
  readonly conversationUrl: (postId: string) => string;
}

export const withConversationLinks = ({ document, conversationUrl }: ConversationLinksOptions) =>
  rewriteNodes(document, (node) =>
    Option.flatMap(
      Option.liftPredicate(node, ({ type }) => type === "mention"),
      ({ attrs, marks }) =>
        Option.flatMap(
          Option.filter(mentionAttrsOption(attrs), ({ itemType }) => itemType === "post"),
          ({ id }) =>
            Option.map(stringAttr(attrs, "text"), (title) => [
              linkedText(title, conversationUrl(id), marks),
            ]),
        ),
    ),
  );
