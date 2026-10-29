import type { Passport } from "@reintersect/effect/types/passport";
import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type { ConnectCardImages } from "./connectTypes";
import type {
  PublicChatTurnWire,
  PublicLinkOfKind,
  PublicLinkOgCard,
  PublicLinkOgInputs,
} from "./publicLinkTypes";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Number, Option } from "effect";
import { paletteColor } from "$lib/initials";
import { publicLinkExcerpt } from "$lib/publicLinks/summary";
import { connectCardFace, connectCardTile } from "./connectCardParts";
import { PASSPORT_OG_COLUMN_WIDTH, passportOgMap } from "./passportOgMap";
import { chatConversationOgCard, chatMessageOgCard } from "./publicChatCard";
import { publicLinkOgPeople } from "./publicLinkOgPeople";
import {
  nonEmpty,
  OG_TEXT_WIDTH,
  ogTitle,
  type TitleScale,
  workspaceWithCircle,
} from "./publicLinkOgText";
import { storyOgCard } from "./publicStoryCard";

const POST_TITLE_SCALE: TitleScale = {
  width: OG_TEXT_WIDTH,
  weight: 600,
  tracking: -0.032,
  steps: [
    { size: 104, lines: 1 },
    { size: 88, lines: 2 },
    { size: 76, lines: 2 },
    { size: 66, lines: 3 },
    { size: 58, lines: 3 },
  ],
};

const DECISION_TITLE_SCALE: TitleScale = {
  width: OG_TEXT_WIDTH,
  weight: 600,
  tracking: -0.03,
  steps: [
    { size: 76, lines: 2 },
    { size: 64, lines: 2 },
    { size: 56, lines: 3 },
    { size: 50, lines: 3 },
  ],
};

const NAME_TITLE_SCALE: TitleScale = {
  width: PASSPORT_OG_COLUMN_WIDTH,
  weight: 600,
  tracking: -0.035,
  steps: [
    { size: 96, lines: 3 },
    { size: 80, lines: 3 },
    { size: 64, lines: 3 },
  ],
};

const DECIDED_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const COUNT = new Intl.NumberFormat("en-US");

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
  { images, emojiAccent, measure }: PublicLinkOgInputs,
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
        title: ogTitle(link.link.title, { scale: POST_TITLE_SCALE, measure }),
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
        title: ogTitle(link.link.title, { scale: DECISION_TITLE_SCALE, measure }),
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
        title: ogTitle(sharer.name, { scale: NAME_TITLE_SCALE, measure }),
        counts: passportCounts(passport.readout),
        map: passportOgMap(passport),
        people: { faces, label: null },
      }),
      chatMessage: (message): PublicLinkOgCard =>
        chatMessageOgCard({ link: message, tile, faces, measure }),
      chatConversation: (conversation): PublicLinkOgCard =>
        chatConversationOgCard({ link: conversation, tile, faces, measure }),
      story: (story): PublicLinkOgCard => storyOgCard({ link: story, tile, faces, measure }),
    }),
  );
};
