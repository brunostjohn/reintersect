import type { ConnectCardTile } from "./connectTypes";
import type { PublicLinkOfKind, PublicLinkOgCard } from "./publicLinkTypes";
import type { OgTextMeasure, RecapCardFace } from "./types";
import { m } from "@reintersect/copy/messages";
import { phaseLabel } from "$lib/publicLinks/conversation/statusText";
import { publicLinkTitle } from "$lib/publicLinks/summary";
import { PHASE_TONES } from "./publicChatCard";
import {
  nonEmpty,
  OG_TEXT_WIDTH,
  ogTitle,
  type TitleScale,
  workspaceWithCircle,
} from "./publicLinkOgText";

export const STORY_OG_EMOJI_BOX = 112;

export const STORY_OG_EMOJI_GAP = 28;

const TITLE_STEPS: TitleScale["steps"] = [
  { size: 88, lines: 1 },
  { size: 76, lines: 2 },
  { size: 64, lines: 2 },
  { size: 56, lines: 3 },
  { size: 50, lines: 3 },
];

const TITLE_ABOVE_STANDS_STEPS: TitleScale["steps"] = [
  { size: 88, lines: 1 },
  { size: 76, lines: 2 },
  { size: 64, lines: 2 },
  { size: 56, lines: 2 },
  { size: 48, lines: 2 },
];

interface StoryTitleScaleOptions {
  readonly emoji: string | null;
  readonly stands: string | null;
}

const storyTitleScale = ({ emoji, stands }: StoryTitleScaleOptions): TitleScale => ({
  width: emoji === null ? OG_TEXT_WIDTH : OG_TEXT_WIDTH - STORY_OG_EMOJI_BOX - STORY_OG_EMOJI_GAP,
  weight: 600,
  tracking: -0.032,
  steps: stands === null ? TITLE_STEPS : TITLE_ABOVE_STANDS_STEPS,
});

export interface StoryOgCardOptions {
  readonly link: PublicLinkOfKind<"story">;
  readonly tile: ConnectCardTile;
  readonly faces: ReadonlyArray<RecapCardFace>;
  readonly measure: OgTextMeasure;
}

export const storyOgCard = ({
  link,
  tile,
  faces,
  measure,
}: StoryOgCardOptions): PublicLinkOgCard => {
  const { masthead } = link.payload;
  const emoji = nonEmpty(masthead.emoji);
  const stands = nonEmpty(masthead.whereStands);

  return {
    kind: "story",
    header: { tile, label: workspaceWithCircle(link) },
    stamp: m.public_links_viewer_og_story(),
    emoji,
    title: ogTitle(publicLinkTitle(link), { scale: storyTitleScale({ emoji, stands }), measure }),
    stands,
    status: {
      phase: masthead.phase,
      label: phaseLabel(masthead.phase),
      tone: PHASE_TONES[masthead.phase],
    },
    people: { faces, label: null },
  };
};
