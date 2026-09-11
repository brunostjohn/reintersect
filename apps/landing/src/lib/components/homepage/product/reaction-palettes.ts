export const REACTION_PALETTES = {
  "👀": { borderStyleUnreacted: ["#442205a0", "#ad7f0da0", "#dededda0"], textStyle: "#ffffff" },
  "🙏": { borderStyleUnreacted: ["#417fc3a0", "#efb021a0", "#9b4d0da0"], textStyle: "#ffffbe" },
  "✅": { borderStyleUnreacted: ["#04b908a0", "#5ad765a0", "#90df9aa0"], textStyle: "#ffffff" },
  "❤️": { borderStyleUnreacted: ["#fa3b2ea0", "#fa7f76a0", "#fcc9c3a0"], textStyle: "#ffffff" },
  "👍": { borderStyleUnreacted: ["#fcd463a0", "#c16e0da0", "#f9c130a0"], textStyle: "#ffff96" },
  "🥳": { borderStyleUnreacted: ["#f6ae22a0", "#71373da0", "#f7ebbfa0"], textStyle: "#ffffec" },
} as const;

export type ReactionEmoji = keyof typeof REACTION_PALETTES;

export const UNREACTED_BORDER_ALPHA_MULTIPLIER = 0.75;

const withAlphaMultiplier = (stop: string) => {
  const parsed = stop.match(/^#(?<rgb>[0-9a-fA-F]{6})(?<alpha>[0-9a-fA-F]{2})?$/);

  if (!parsed?.groups) {
    return stop;
  }

  const alpha = parsed.groups.alpha ? Number.parseInt(parsed.groups.alpha, 16) : 255;
  const nextAlpha = Math.round(alpha * UNREACTED_BORDER_ALPHA_MULTIPLIER)
    .toString(16)
    .padStart(2, "0");

  return `#${parsed.groups.rgb}${nextAlpha}`;
};

export const reactionBorder = (emoji: ReactionEmoji) =>
  REACTION_PALETTES[emoji].borderStyleUnreacted.map(withAlphaMultiplier).join(", ");

export const reactionCountColour = (emoji: ReactionEmoji) => REACTION_PALETTES[emoji].textStyle;
