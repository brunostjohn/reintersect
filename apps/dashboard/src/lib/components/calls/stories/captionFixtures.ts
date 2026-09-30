// i18n-ignore-file: Storybook fixture data, never rendered by the app

import type { CallRewindLine, CallTranscriptLine } from "$lib/components/calls/types";

const GRACE = { participantIdentity: "member:story-1", name: "Grace Hopper" };
const PRIYA = { participantIdentity: "guest:visitor", name: "Priya from Northwind" };
const ALAN = { participantIdentity: "member:story-2", name: "Alan Turing" };
const LONG_NAME = {
  participantIdentity: "guest:procurement",
  name: "Maximiliane Oberhauser-Lindqvist from Northwind Procurement",
};

const WORD_MS = 280;

const SCRIPT = [
  [GRACE, "Can we start with the annual toggle? I want the price visible before anyone clicks."],
  [PRIYA, "Our procurement team would want the total, not the per seat price."],
  [ALAN, "Then the total goes in the tooltip and the page stays per seat."],
  [PRIYA, "That works for us."],
  [GRACE, "Great. I'll draft the savings line tonight and share it in the conversation."],
] as const;

const STEPS = SCRIPT.flatMap(([speaker, text], turn) => {
  const words = text.split(" ");

  return words.map((_, index) => ({
    speaker,
    turn,
    text: words.slice(0, index + 1).join(" "),
    final: index === words.length - 1,
  }));
});

const TURN_STARTS = STEPS.map((step) => STEPS.findIndex(({ turn }) => turn === step.turn));

export const playCaptionScript = (push: (line: CallTranscriptLine) => void) => {
  const clock = { step: 0 };
  const timer = setInterval(() => {
    const tick = clock.step;
    const index = tick % STEPS.length;
    const loop = Math.floor(tick / STEPS.length);
    const step = STEPS[index];

    clock.step += 1;

    if (!step) return;

    push({
      id: `caption-script-${loop}-${step.turn}`,
      seq: step.final ? tick : -1,
      ...step.speaker,
      startMs: (loop * STEPS.length + (TURN_STARTS[index] ?? index)) * WORD_MS,
      endMs: (tick + 1) * WORD_MS,
      text: step.text,
      final: step.final,
    });
  }, WORD_MS);

  return () => clearInterval(timer);
};

export const CAPTION_TRANSCRIPT: readonly CallTranscriptLine[] = [
  {
    id: "caption-said-1",
    seq: 1,
    ...PRIYA,
    startMs: 600_000,
    endMs: 603_000,
    text: "Our procurement team would want the total, not the per seat price.",
    final: true,
  },
  {
    id: "caption-said-2",
    seq: 2,
    ...ALAN,
    startMs: 604_000,
    endMs: 606_000,
    text: "Then the total goes in the tooltip",
    final: true,
  },
  {
    id: "caption-said-3",
    seq: -1,
    ...ALAN,
    startMs: 606_200,
    endMs: 607_500,
    text: "and the page stays per seat for",
    final: false,
  },
];

const segment = (
  id: string,
  speaker: Pick<CallTranscriptLine, "participantIdentity" | "name">,
  text: string,
  final = true,
): CallTranscriptLine => ({
  id,
  seq: final ? 1 : -1,
  ...speaker,
  startMs: 600_000,
  endMs: 601_000,
  text,
  final,
});

const turnOf = (segments: readonly CallTranscriptLine[]): CallRewindLine => {
  const [first] = segments;

  return {
    id: first?.id ?? "caption-turn",
    participantIdentity: first?.participantIdentity ?? "",
    name: first?.name ?? "",
    startMs: 600_000,
    endMs: 601_000,
    segments,
  };
};

export const CAPTION_TURNS = {
  oneLine: turnOf([segment("one", GRACE, "Can we start with the annual toggle?")]),
  stillHearing: turnOf([
    segment("heard", ALAN, "Then the total goes in the tooltip"),
    segment("hearing", ALAN, "and the page stays per", false),
  ]),
  long: turnOf([
    segment("long-1", PRIYA, "Our procurement team would want the total, not the per seat price,"),
    segment("long-2", PRIYA, "because they sign off on the whole contract at once and never look"),
    segment("long-3", PRIYA, "at seats until renewal, so a per seat number on its own reads as"),
    segment(
      "long-4",
      PRIYA,
      "hiding the real cost from the people who actually approve it.",
      false,
    ),
  ]),
  longName: turnOf([segment("name", LONG_NAME, "That works for us.")]),
  unbroken: turnOf([
    segment(
      "link",
      GRACE,
      "The draft is at reintersect.com/circles/pricing/conversation/annual-toggle-savings-line-draft-v3",
    ),
  ]),
} as const;
