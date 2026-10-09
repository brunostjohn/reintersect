import type { Passport } from "@reintersect/effect/types/passport";
import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { ConnectCardImages } from "./connectTypes";
import type {
  PublicChatTurnWire,
  PublicLinkOfKind,
  PublicLinkOgCard,
  PublicLinkOgInputs,
  PublicLinkOgTitle,
} from "./publicLinkTypes";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Number, Option, String } from "effect";
import { connectCircleLabel } from "$lib/connectOg";
import { paletteColor } from "$lib/initials";
import { publicLinkExcerpt } from "$lib/publicLinks/summary";
import { connectCardFace, connectCardTile } from "./connectCardParts";
import { passportOgMap } from "./passportOgMap";
import { publicLinkOgPeople } from "./publicLinkOgPeople";

interface TitleScale {
  readonly steps: ReadonlyArray<{ readonly characters: number; readonly size: number }>;
  readonly floor: number;
}

const POST_TITLE_SCALE: TitleScale = {
  steps: [
    { characters: 28, size: 104 },
    { characters: 52, size: 88 },
    { characters: 80, size: 76 },
  ],
  floor: 66,
};

const DECISION_TITLE_SCALE: TitleScale = {
  steps: [
    { characters: 48, size: 76 },
    { characters: 96, size: 60 },
  ],
  floor: 52,
};

const NAME_TITLE_SCALE: TitleScale = {
  steps: [
    { characters: 16, size: 96 },
    { characters: 28, size: 80 },
  ],
  floor: 64,
};

const WORKSPACE_BESIDE_CIRCLE_LIMIT = 18;

const ELLIPSIS = "…";

const DECIDED_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const COUNT = new Intl.NumberFormat("en-US");

const ogTitle = (text: string, { steps, floor }: TitleScale) => {
  const { length } = Array.fromIterable(text);

  return Option.match(
    Array.findFirst(steps, ({ characters }) => length <= characters),
    {
      onNone: (): PublicLinkOgTitle => ({ text, size: floor, balance: false }),
      onSome: ({ size }): PublicLinkOgTitle => ({ text, size, balance: true }),
    },
  );
};

const nonEmpty = (text: string | null) =>
  Option.getOrNull(
    Option.filter(Option.map(Option.fromNullable(text), String.trim), String.isNonEmpty),
  );

const workspaceBesideCircle = (name: string) => {
  const characters = Array.fromIterable(name);

  if (characters.length <= WORKSPACE_BESIDE_CIRCLE_LIMIT) return name;

  return `${Array.join(Array.take(characters, WORKSPACE_BESIDE_CIRCLE_LIMIT - 1), "").trimEnd()}${ELLIPSIS}`;
};

const workspaceWithCircle = ({ workspace, circle }: PublicLinkEncoded) =>
  Option.match(Option.fromNullable(circle), {
    onNone: () => workspace.name,
    onSome: ({ name, emoji }) =>
      m.public_links_viewer_workspace_circle({
        workspace: workspaceBesideCircle(workspace.name),
        circle: connectCircleLabel({ circleName: name, circleEmoji: emoji }),
      }),
  });

const answerSteps = (turn: PublicChatTurnWire) =>
  turn._tag === "assistant"
    ? Array.filterMap(turn.parts, (part) =>
        part._tag === "step" ? Option.some(part.count) : Option.none(),
      )
    : [];

const stepCount = ({ payload }: PublicLinkOfKind<"agentChat">) =>
  Number.sumAll(Array.flatMap(payload.turns, answerSteps));

const agentLabel = ({ name, harness }: PublicLinkOfKind<"agentChat">["payload"]["agent"]) =>
  Match.value(harness).pipe(
    Match.when("claudeCode", () => m.public_links_viewer_harness_claude_code()),
    Match.when("codex", () => m.public_links_viewer_harness_codex()),
    Match.orElse(() => name),
  );

const passportCounts = ({ circles, people, things }: Passport["readout"]) => [
  {
    key: "circles",
    value: COUNT.format(circles),
    label: m.passport_trio_circles({ count: circles }),
  },
  { key: "people", value: COUNT.format(people), label: m.passport_trio_people({ count: people }) },
  { key: "things", value: COUNT.format(things), label: m.passport_trio_things({ count: things }) },
];

const workspaceTile = ({ workspace }: PublicLinkEncoded, images: ConnectCardImages) =>
  connectCardTile(images)({
    key: workspace.seed,
    name: workspace.name,
    logoUrl: workspace.logoUrl,
    badge: null,
  });

export const publicLinkOgCard = (
  link: PublicLinkEncoded,
  { images, emojiAccent }: PublicLinkOgInputs,
) => {
  const tile = workspaceTile(link, images);
  const faces = Array.map(publicLinkOgPeople(link), connectCardFace(images));

  return Match.value(link).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ circle, payload: { conversation } }): PublicLinkOgCard => ({
        kind: "post",
        header: { tile, label: link.workspace.name },
        circle: Option.getOrNull(
          Option.map(Option.fromNullable(circle), ({ name, emoji }) => ({
            name,
            emoji: nonEmpty(emoji),
            accent: emojiAccent,
          })),
        ),
        title: ogTitle(link.link.title, POST_TITLE_SCALE),
        people: {
          faces,
          label:
            conversation.replyCount > 0
              ? m.common_counts_replies({ count: conversation.replyCount })
              : conversation.author.name,
        },
      }),
      decision: ({ payload: { decision } }): PublicLinkOgCard => ({
        kind: "decision",
        header: { tile, label: workspaceWithCircle(link) },
        stamp: m.public_links_viewer_og_decision(),
        title: ogTitle(link.link.title, DECISION_TITLE_SCALE),
        summary: nonEmpty(decision.summary),
        people: {
          faces,
          label: m.public_links_viewer_decided_on({
            date: DECIDED_DATE.format(Date.parse(decision.resolvedAt)),
          }),
        },
      }),
      agentChat: (chat): PublicLinkOgCard => ({
        kind: "agentChat",
        header: { tile, label: link.workspace.name },
        prompt: Option.getOrElse(publicLinkExcerpt(chat), () => link.link.title),
        agent: {
          seed: chat.payload.agent.seed,
          label: agentLabel(chat.payload.agent),
          accent: paletteColor(chat.payload.agent.seed),
        },
        steps: Option.getOrNull(
          Option.map(
            Option.liftPredicate(stepCount(chat), (count) => count > 0),
            (count) => m.public_links_viewer_steps({ count }),
          ),
        ),
        people: { faces, label: null },
      }),
      passport: ({ sharer, payload: { passport } }): PublicLinkOgCard => ({
        kind: "passport",
        header: { tile, label: link.workspace.name },
        stamp: m.public_links_viewer_og_passport(),
        title: ogTitle(sharer.name, NAME_TITLE_SCALE),
        counts: passportCounts(passport.readout),
        map: passportOgMap(passport),
        people: { faces, label: null },
      }),
    }),
  );
};
