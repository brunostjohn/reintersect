interface ReactionTint {
  readonly background: readonly [string, string, string];
  readonly edge: string;
}

const REACTION_TINTS: Readonly<Record<string, ReactionTint>> = {
  "🙋": { background: ["#2f2318", "#878787", "#bf931f"], edge: "#bf931f" },
  "👀": { background: ["#361b04", "#8a660a", "#b2b2b1"], edge: "#361b04" },
  "🥳": { background: ["#5a2c31", "#c58b1b", "#c6bc99"], edge: "#c58b1b" },
};

export const reactionTintStyle = (emoji: string) => {
  const tint = REACTION_TINTS[emoji];

  return tint === undefined
    ? undefined
    : `background: linear-gradient(to right bottom, ${tint.background.join(", ")})`;
};

export const reactionEdge = (emoji: string) => REACTION_TINTS[emoji]?.edge;
