import type { JSONContent } from "@tiptap/core";
import type { SlackCard, SlackRenderContext } from "./types.ts";
import { Either, Option } from "effect";
import { decodeIntegrationBlockAttrs } from "#isomorphic/index.ts";
import { boldLink } from "./format.ts";
import { lineForm, sectionBlock } from "./kit.ts";
import {
  clipLine,
  SLACK_CARD_DESCRIPTION_MAX_CHARS,
  SLACK_CARD_TITLE_MAX_CHARS,
} from "./limits.ts";
import { escapeMrkdwn } from "./mrkdwn.ts";

export const integrationBlockCard = (context: SlackRenderContext, node: JSONContent) =>
  Option.map(Either.getRight(decodeIntegrationBlockAttrs(node.attrs)), (attrs): SlackCard => {
    const title = clipLine(attrs.title, SLACK_CARD_TITLE_MAX_CHARS);
    const summary = clipLine(attrs.summary, SLACK_CARD_DESCRIPTION_MAX_CHARS);

    return {
      key: Option.none(),
      blocks: [sectionBlock(`${boldLink(context.viewUrl, title)}\n${escapeMrkdwn(summary)}`)],
      why: Option.none(),
      collapsed: lineForm({ url: context.viewUrl, title, suffix: summary }),
      fallback: escapeMrkdwn(`${title}: ${summary}`),
    };
  });
