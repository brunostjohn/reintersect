import type { PublicChatPhase } from "$lib/publicLinks/conversation/statusText";
import type { ConnectCardTile } from "./connectTypes";
import type {
  PublicLinkOfKind,
  PublicLinkOgCard,
  PublicLinkOgOutcomeLine,
  PublicLinkOgStatus,
} from "./publicLinkTypes";
import type { RecapCardFace } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { publicStatusLabel } from "$lib/publicLinks/conversation/statusText";
import { publicLinkExcerpt, publicLinkTitle } from "$lib/publicLinks/summary";
import { nonEmpty, ogTitle, type TitleScale, workspaceWithCircle } from "./publicLinkOgText";

const MESSAGE_TEXT_SCALE: TitleScale = {
  steps: [
    { characters: 60, size: 68 },
    { characters: 120, size: 56 },
    { characters: 180, size: 46 },
  ],
  floor: 40,
};

const CONVERSATION_TITLE_SCALE: TitleScale = {
  steps: [
    { characters: 24, size: 96 },
    { characters: 44, size: 80 },
    { characters: 70, size: 66 },
  ],
  floor: 58,
};

const OUTCOME_TITLE_SCALE: TitleScale = {
  steps: [
    { characters: 40, size: 72 },
    { characters: 80, size: 58 },
  ],
  floor: 50,
};

const PHASE_TONES = {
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
}

type ChatCard = PublicLinkOfKind<"chatConversation">["payload"]["card"];

const ogStatus = ({ status }: ChatCard): PublicLinkOgStatus => ({
  phase: status.phase,
  label: publicStatusLabel(status),
  tone: PHASE_TONES[status.phase],
});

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
        Option.fromNullable(nonEmpty(card.whereStands)),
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
}: ChatCardOptions<"chatMessage">): PublicLinkOgCard => ({
  kind: "chatMessage",
  header: { tile, label: workspaceWithCircle(link) },
  text: ogTitle(
    Option.getOrElse(publicLinkExcerpt(link), () => publicLinkTitle(link)),
    MESSAGE_TEXT_SCALE,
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
}: ChatCardOptions<"chatConversation">): PublicLinkOgCard => {
  const { card, shape } = link.payload;
  const header = { tile, label: workspaceWithCircle(link) };

  if (shape === "outcome") {
    return {
      kind: "chatOutcome",
      header,
      status: ogStatus(card),
      title: ogTitle(publicLinkTitle(link), OUTCOME_TITLE_SCALE),
      line: Option.getOrNull(outcomeLine(card)),
      people: { faces, label: Option.getOrNull(agreedByLabel(card)) },
    };
  }

  return {
    kind: "chatConversation",
    header,
    status: ogStatus(card),
    title: ogTitle(publicLinkTitle(link), CONVERSATION_TITLE_SCALE),
    stands: nonEmpty(card.whereStands),
    people: {
      faces,
      label: card.messageCount > 0 ? m.common_counts_messages({ count: card.messageCount }) : null,
    },
  };
};
