export {
  CUSTOM_EMOJI_LEGEND_RENDER_LIMIT,
  CUSTOM_EMOJI_LEGEND_SELECT,
  type CustomEmojiLegendEntry,
  type CustomEmojiLegendRow,
  type CustomEmojiRef,
  collectShortcodes,
  customEmojiLegendCore,
  customEmojiModelMeaning,
  renderCustomEmojiLegend,
  resolveCustomEmojiLegend,
  SHORTCODE_PATTERN,
} from "#emoji/customEmojiLegend";
export {
  type CustomEmojiDescribedBy,
  CustomEmojiNotFoundError,
  type CustomEmojiSource,
  normaliseCustomEmojiReference,
  type ResolvedCustomEmoji,
  resolveCustomEmojiReference,
} from "#emoji/lookupCustomEmoji";
export {
  aggregateReactions,
  REACTION_SIGNAL_MAX_EMOJI,
  REACTION_SIGNAL_MAX_MEMBERS,
  type ReactionRow,
  type ReactionSignal,
  reactionKeyToShortcode,
  resolveReactionEmoji,
} from "#emoji/reactionSignals";
