import type { StoryCallItem, StoryCallLine } from "$lib/story/types";
import type { ItemCue, LineCue, TalkStep } from "./types";
import { CALL } from "$lib/story/fixtures";

interface TalkOptions {
  step: TalkStep;
  lineIds: readonly string[];
}

const CHAR_MS = 15;
const LINE_LEAD_MS = 150;
const LINE_GAP_MS = 380;
const ITEM_DELAY_MS = 120;
const ITEM_STAGGER_MS = 260;

export const ITEM_REVEAL_MS = 300;

const LINES = new Map(CALL.lines.map((line) => [line.id, line]));

const typeMs = (line: StoryCallLine) => line.text.length * CHAR_MS;

const talk = ({ step, lineIds }: TalkOptions) => {
  const lines = lineIds.flatMap((id) => LINES.get(id) ?? []);

  return lines.map((line, index) => ({
    line,
    step,
    delayMs: lines
      .slice(0, index)
      .reduce((sum, earlier) => sum + typeMs(earlier) + LINE_GAP_MS, LINE_LEAD_MS),
    typeMs: typeMs(line),
  }));
};

export const LINE_CUES: readonly LineCue[] = [
  ...talk({ step: "join", lineIds: ["l-tour"] }),
  ...talk({ step: "ask", lineIds: ["l-tip", "l-invited"] }),
  ...talk({ step: "agree", lineIds: ["l-owner"] }),
  ...talk({ step: "more", lineIds: ["l-linear", "l-email"] }),
];

const itemCue = (item: StoryCallItem) => {
  const cue = LINE_CUES.find((entry) => entry.line.id === item.lineId);
  if (!cue) return [];

  const order = CALL.items.filter((entry) => entry.lineId === item.lineId).indexOf(item);
  const delayMs = cue.delayMs + cue.typeMs + ITEM_DELAY_MS + order * ITEM_STAGGER_MS;

  return [{ item, step: cue.step, delayMs }];
};

export const ITEM_CUES: readonly ItemCue[] = CALL.items.flatMap(itemCue);

export const talkMs = (step: TalkStep) =>
  Math.max(
    0,
    ...LINE_CUES.filter((cue) => cue.step === step).map((cue) => cue.delayMs + cue.typeMs),
    ...ITEM_CUES.filter((cue) => cue.step === step).map((cue) => cue.delayMs + ITEM_REVEAL_MS),
  );
