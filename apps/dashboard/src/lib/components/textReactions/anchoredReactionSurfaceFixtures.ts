import { createTextAnchor, type TextAnchor, textAnchorKey } from "@reintersect/tiptap/isomorphic";

export interface SurfaceReactionRow {
  id: string;
  emoji: string;
  anchor: TextAnchor;
  identity: string;
  name: string;
}

export const SURFACE_TEXT =
  "Let's move the launch to Thursday so support gets a full day with the new flow before the weekend.";

export const SURFACE_VIEWER = "participant-sam";

export const SURFACE_KEY_PREFIX = "seg:4:";

const anchorFor = (exact: string) => {
  const text = `${SURFACE_TEXT}\n`;
  const start = text.indexOf(exact);

  return createTextAnchor({ text, start, end: start + exact.length });
};

export const LAUNCH_ANCHOR = anchorFor("move the launch to Thursday");
export const SUPPORT_ANCHOR = anchorFor("a full day with the new flow");
export const MISSING_ANCHOR: TextAnchor = {
  exact: "cancel the launch",
  prefix: "Let's ",
  suffix: " entirely",
  start: 6,
};

export const surfaceActor = ({ id, anchor, identity, name }: SurfaceReactionRow) => ({
  id,
  userId: identity,
  firstName: name,
  lastName: null,
  anchorKeys: [textAnchorKey(anchor)],
  hasWholeReaction: false,
});

export const SURFACE_REACTIONS: readonly SurfaceReactionRow[] = [
  { id: "t1", emoji: "🎯", anchor: LAUNCH_ANCHOR, identity: "participant-ada", name: "Ada" },
  { id: "t2", emoji: "🎯", anchor: LAUNCH_ANCHOR, identity: "guest-lin", name: "Lin" },
  { id: "t3", emoji: "👀", anchor: LAUNCH_ANCHOR, identity: SURFACE_VIEWER, name: "Sam" },
  { id: "t4", emoji: "💯", anchor: SUPPORT_ANCHOR, identity: "participant-ada", name: "Ada" },
];

export const ORPHANED_SURFACE_REACTIONS: readonly SurfaceReactionRow[] = [
  ...SURFACE_REACTIONS,
  { id: "t5", emoji: "🔥", anchor: MISSING_ANCHOR, identity: "guest-lin", name: "Lin" },
];
