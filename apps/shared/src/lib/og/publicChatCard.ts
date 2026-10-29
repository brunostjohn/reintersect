import type { PublicChatPhase } from "$lib/publicLinks/conversation/statusText";
import type { ConnectCardTile } from "./connectTypes";
import type {
  PublicLinkOfKind,
  PublicLinkOgCard,
  PublicLinkOgOutcomeLine,
  PublicLinkOgStatus,
} from "./publicLinkTypes";
import type { OgTextMeasure, RecapCardFace } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import {
  publicStatusLabel,
  shownWhereStands,
  showsStatus,
} from "$lib/publicLinks/conversation/statusText";
import { publicLinkExcerpt, publicLinkTitle } from "$lib/publicLinks/summary";
import {
  nonEmpty,
  OG_TEXT_WIDTH,
  ogTitle,
  type TitleScale,
  workspaceWithCircle,
} from "./publicLinkOgText";

const MESSAGE_FACE_ROOM = 140;

const MESSAGE_TEXT_SCALE: TitleScale = {
  width: OG_TEXT_WIDTH,
  weight: 500,
  tracking: -0.022,
  steps: [
    { size: 68, lines: 2 },
    { size: 56, lines: 3 },
    { size: 46, lines: 4 },
    { size: 40, lines: 4 },
  ],
};

const CONVERSATION_TITLE_SCALE: TitleScale = {
  width: OG_TEXT_WIDTH,
  weight: 600,
  tracking: -0.032,
  steps: [
    { size: 96, lines: 1 },
    { size: 80, lines: 2 },
    { size: 66, lines: 3 },
    { size: 58, lines: 3 },
  ],
};

const CONVERSATION_TITLE_ABOVE_STANDS_SCALE: TitleScale = {
  ...CONVERSATION_TITLE_SCALE,
  steps: [
    { size: 96, lines: 1 },
    { size: 80, lines: 2 },
    { size: 66, lines: 2 },
    { size: 58, lines: 2 },
    { size: 50, lines: 2 },
  ],
};

const OUTCOME_TITLE_SCALE: TitleScale = {
  width: OG_TEXT_WIDTH,
  weight: 600,
  tracking: -0.03,
  steps: [
    { size: 72, lines: 2 },
    { size: 58, lines: 2 },
    { size: 50, lines: 2 },
  ],
};

export const PHASE_TONES = {
  discussing: "#a1a1aa",
  waiting: "#fbbf24",
  agreed: "#34d399",
  decided: "#34d399",
  doing: "#38bdf8",
  done: "#a1a1aa",
  quiet: "#71717a",
} satisfies Record<PublicChatPhase, string>;

const NAMES = new Intl.ListFormat("en-US", { style: "long", type: "conjunction" });

interface ChatCardOptions<Kind extends "chatMessage" | "chatConversation"> {
  readonly link: PublicLinkOfKind<Kind>;
  readonly tile: ConnectCardTile;
  readonly faces: ReadonlyArray<RecapCardFace>;
  readonly measure: OgTextMeasure;
}

type ChatCard = PublicLinkOfKind<"chatConversation">["payload"]["card"];

const ogStatus = ({ status }: ChatCard) =>
  Option.getOrNull(
    Option.map(
      Option.liftPredicate(status, showsStatus),
      (shown): PublicLinkOgStatus => ({
        phase: shown.phase,
        label: publicStatusLabel(shown),
        tone: PHASE_TONES[shown.phase],
      }),
    ),
  );

const outcomeLine = (card: ChatCard) =>
  Option.orElse(
    Option.map(
      Option.fromNullable(nonEmpty(card.agreed?.statement ?? null)),
      (text): PublicLinkOgOutcomeLine => ({
        agreed: true,
        label: m.public_links_viewer_og_agreed(),
        text,
      }),
    ),
    () =>
      Option.map(
        Option.fromNullable(nonEmpty(shownWhereStands(card))),
        (text): PublicLinkOgOutcomeLine => ({
          agreed: false,
          label: m.public_links_viewer_og_stands(),
          text,
        }),
      ),
  );

const agreedByLabel = ({ agreed }: ChatCard) =>
  Option.map(
    Option.filter(Option.fromNullable(agreed?.by), Array.isNonEmptyReadonlyArray),
    (people) =>
      m.public_links_viewer_agreed_by({
        names: NAMES.format(Array.map(people, ({ name }) => name)),
      }),
  );

export const chatMessageOgCard = ({
  link,
  tile,
  faces,
  measure,
}: ChatCardOptions<"chatMessage">): PublicLinkOgCard => ({
  kind: "chatMessage",
  header: { tile, label: workspaceWithCircle(link) },
  text: ogTitle(
    Option.getOrElse(publicLinkExcerpt(link), () => publicLinkTitle(link)),
    {
      scale: Array.isNonEmptyReadonlyArray(faces)
        ? { ...MESSAGE_TEXT_SCALE, width: MESSAGE_TEXT_SCALE.width - MESSAGE_FACE_ROOM }
        : MESSAGE_TEXT_SCALE,
      measure,
    },
  ),
  context: Option.getOrNull(
    Option.map(Option.fromNullable(link.payload.conversation), ({ title }) =>
      m.public_links_viewer_message_in({ title }),
    ),
  ),
  people: { faces: Array.take(faces, 1), label: link.payload.message.author.name },
});

export const chatConversationOgCard = ({
  link,
  tile,
  faces,
  measure,
}: ChatCardOptions<"chatConversation">): PublicLinkOgCard => {
  const { card, shape } = link.payload;
  const header = { tile, label: workspaceWithCircle(link) };

  if (shape === "outcome") {
    return {
      kind: "chatOutcome",
      header,
      status: ogStatus(card),
      title: ogTitle(publicLinkTitle(link), { scale: OUTCOME_TITLE_SCALE, measure }),
      line: Option.getOrNull(outcomeLine(card)),
      people: { faces, label: Option.getOrNull(agreedByLabel(card)) },
    };
  }

  const stands = nonEmpty(shownWhereStands(card));

  return {
    kind: "chatConversation",
    header,
    status: ogStatus(card),
    title: ogTitle(publicLinkTitle(link), {
      scale: stands === null ? CONVERSATION_TITLE_SCALE : CONVERSATION_TITLE_ABOVE_STANDS_SCALE,
      measure,
    }),
    stands,
    people: {
      faces,
      label: card.messageCount > 0 ? m.common_counts_messages({ count: card.messageCount }) : null,
    },
  };
};
