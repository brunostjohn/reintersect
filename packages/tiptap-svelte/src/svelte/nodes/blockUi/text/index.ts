import type { Node } from "@tiptap/pm/model";
import type { NodeRenderers } from "#svelte/staticRenderer/types.ts";
import { createRender } from "@humanspeak/svelte-render";
import {
  BLOCK_UI_CATALOG_VERSION,
  BLOCK_UI_ROOT,
  blockUiText,
  DurationAttrsSchema,
  IconAttrsSchema,
  QuoteAttrsSchema,
  TextAttrsSchema,
  TimeAttrsSchema,
} from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs, lenientAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Array, Option } from "effect";
import { slotChildren } from "#svelte/nodes/blockUi/frame/render.ts";
import BlockUiNothing from "#svelte/nodes/blockUi/primitives/BlockUiNothing.svelte";
import Duration from "#svelte/nodes/blockUi/text/duration/Duration.svelte";
import Icon from "#svelte/nodes/blockUi/text/icon/Icon.svelte";
import Prose from "#svelte/nodes/blockUi/text/prose/Prose.svelte";
import ProseHeading from "#svelte/nodes/blockUi/text/prose/ProseHeading.svelte";
import Quote from "#svelte/nodes/blockUi/text/quote/Quote.svelte";
import Text from "#svelte/nodes/blockUi/text/text/Text.svelte";
import Time from "#svelte/nodes/blockUi/text/time/Time.svelte";

const PROSE_HEADING_LEVELS = [1, 2, 3] as const;

const DEEPEST_PROSE_HEADING = 3;

const nothing = () => createRender(BlockUiNothing);

const projectedText = (node: Node) =>
  blockUiText({
    type: BLOCK_UI_ROOT,
    attrs: { catalog: BLOCK_UI_CATALOG_VERSION, summary: "" },
    content: [node.toJSON()],
  });

export const blockUiTextRenderers: NodeRenderers = {
  uiText: ({ node, children }) => {
    const { muted, maxLines } = lenientAttrs(TextAttrsSchema, node.attrs);

    return createRender(Text, { muted, maxLines, text: node.textContent }).slot(
      ...slotChildren(children),
    );
  },
  uiProse: ({ node, children }) =>
    createRender(Prose, { estimateText: projectedText(node) }).slot(...slotChildren(children)),
  heading: ({ node, children }) =>
    createRender(ProseHeading, {
      level: Option.getOrElse(
        Array.findFirst(PROSE_HEADING_LEVELS, (level) => level === node.attrs.level),
        () => DEEPEST_PROSE_HEADING,
      ),
    }).slot(...slotChildren(children)),
  uiQuote: ({ node, children }) => {
    const { by, at, href } = lenientAttrs(QuoteAttrsSchema, node.attrs);

    return createRender(Quote, { by, at, href, estimateText: projectedText(node) }).slot(
      ...slotChildren(children),
    );
  },
  uiTime: ({ node }) =>
    Option.match(decodeAttrs(TimeAttrsSchema, node.attrs), {
      onNone: nothing,
      onSome: ({ datetime, format }) => createRender(Time, { datetime, format }),
    }),
  uiDuration: ({ node }) =>
    Option.match(decodeAttrs(DurationAttrsSchema, node.attrs), {
      onNone: nothing,
      onSome: ({ ms }) => createRender(Duration, { ms }),
    }),
  uiIcon: ({ node }) =>
    Option.match(decodeAttrs(IconAttrsSchema, node.attrs), {
      onNone: nothing,
      onSome: ({ name, label, tone }) => createRender(Icon, { name, label, tone }),
    }),
};
