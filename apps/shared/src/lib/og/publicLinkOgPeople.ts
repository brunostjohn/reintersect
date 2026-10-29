import type { PublicLinkEncoded } from "@reintersect/effect/types/publicLink";
import type {
  PublicChatPromptWire,
  PublicChatTurnWire,
  PublicLinkOfKind,
  PublicLinkOgPerson,
} from "./publicLinkTypes";
import { Array, Match, Option, Record } from "effect";
import { publicLinkPeople } from "$lib/publicLinks/summary";

const FACE_LIMIT = 5;

const PROMPTER_LIMIT = 4;

const sameId = (left: PublicLinkOgPerson, right: PublicLinkOgPerson) => left.id === right.id;

const isPrompt = (turn: PublicChatTurnWire): turn is PublicChatPromptWire => turn._tag === "user";

const citedPeople = ({ payload }: PublicLinkOfKind<"decision">) =>
  Array.dedupeWith(
    Array.filterMap(Record.values(payload.resources.quotes), (quote) =>
      quote.visible
        ? Option.some({
            id: quote.authorName,
            name: quote.authorName,
            avatarUrl: quote.authorAvatarUrl,
          })
        : Option.none(),
    ),
    sameId,
  );

const prompters = ({ payload }: PublicLinkOfKind<"agentChat">) =>
  Array.match(
    Array.dedupeWith(
      Array.map(Array.filter(payload.turns, isPrompt), ({ author }) => author),
      sameId,
    ),
    {
      onEmpty: () => [payload.owner],
      onNonEmpty: (authors) => authors,
    },
  );

export const publicLinkOgPeople = (link: PublicLinkEncoded): readonly PublicLinkOgPerson[] =>
  Match.value(link).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ payload: { conversation } }) =>
        Array.take(
          Array.dedupeWith([conversation.author, ...conversation.participants], sameId),
          FACE_LIMIT,
        ),
      decision: (decision) =>
        Array.take(
          Array.match(citedPeople(decision), {
            onEmpty: () => publicLinkPeople(decision),
            onNonEmpty: (cited) => cited,
          }),
          FACE_LIMIT,
        ),
      agentChat: (chat) => Array.take(prompters(chat), PROMPTER_LIMIT),
      passport: ({ sharer }) => [sharer],
      chatMessage: ({ payload }) => [payload.message.author],
      chatConversation: (conversation) =>
        Array.take(Array.dedupeWith(publicLinkPeople(conversation), sameId), FACE_LIMIT),
      story: (story) => Array.take(publicLinkPeople(story), FACE_LIMIT),
    }),
  );
