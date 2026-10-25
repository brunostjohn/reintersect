import { m } from "@reintersect/copy/messages";
import { formatVideoTimestamp } from "@reintersect/effect/schema/videoMoments";
import {
  VoiceMemo as VoiceMemoBase,
  voiceMemoAttrsOption,
  voiceMemoHtmlAttributes,
} from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";

const VOICE_MEMO_BLOCK_CLASS = "my-[var(--tiptap-paragraph-gap)] first:mt-0";

const VOICE_MEMO_CHIP_CLASS =
  "inline-flex items-center rounded-md border border-border/70 bg-muted px-2 py-1 text-sm leading-none text-muted-foreground tabular-nums";

const voiceMemoChipLabel = (attrs: unknown) =>
  Option.match(voiceMemoAttrsOption(attrs), {
    onNone: () => m.editor_voice_memo(),
    onSome: ({ durationMs }) =>
      m.editor_voice_memo_duration({ duration: formatVideoTimestamp(durationMs) }),
  });

export const VoiceMemo = VoiceMemoBase().baseNodeCreate({
  renderHTML: ({ node }) => [
    "div",
    { ...voiceMemoHtmlAttributes(node.attrs), class: VOICE_MEMO_BLOCK_CLASS },
    ["span", { class: VOICE_MEMO_CHIP_CLASS }, voiceMemoChipLabel(node.attrs)],
  ],
});
