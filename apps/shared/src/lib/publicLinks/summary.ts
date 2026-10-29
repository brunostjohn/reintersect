import type {
  PublicChatTurnSchema,
  PublicDecisionPayloadSchema,
  PublicLink,
  PublicLinkEncoded,
  PublicPassportPayloadSchema,
} from "@reintersect/effect/types/publicLink";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Record, String } from "effect";
import { connectFact } from "$lib/og/connectCardParts";
import { connectExcerpt } from "$lib/og/connectExcerpt";
import {
  phaseLabel,
  publicStatusLabel,
  shownWhereStands,
  showsStatus,
} from "$lib/publicLinks/conversation/statusText";

type PublicChatTurnWire = typeof PublicChatTurnSchema.Encoded;

type PublicChatPromptWire = Extract<PublicChatTurnWire, { readonly _tag: "user" }>;

const EMBED_FACE_LIMIT = 3;

const FACT_DATE = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const factDate = (iso: string) => FACT_DATE.format(Date.parse(iso));

const isPrompt = (turn: PublicChatTurnWire): turn is PublicChatPromptWire => turn._tag === "user";

const positive = (count: number) => Option.liftPredicate(count, (value) => value > 0);

const decisionOwners = ({ decision, resources }: typeof PublicDecisionPayloadSchema.Encoded) =>
  Option.match(Record.get(resources.decisions, decision.id), {
    onNone: () => [],
    onSome: ({ owners }) => owners,
  });

const shownPeople = ({ passport, showPeople }: typeof PublicPassportPayloadSchema.Encoded) =>
  showPeople
    ? Array.map(passport.chapters.people ?? [], ({ memberId, name, avatar }) => ({
        id: memberId,
        name,
        avatarUrl: avatar?.image ?? null,
      }))
    : [];

type ChatConversationPayloadWire = Extract<
  PublicLinkEncoded,
  { readonly kind: "chatConversation" }
>["payload"];

const nonEmpty = (text: string | null | undefined) =>
  Option.filter(Option.map(Option.fromNullable(text), String.trim), String.isNonEmpty);

const conversationExcerpt = (payload: ChatConversationPayloadWire) =>
  payload.shape === "outcome"
    ? Option.orElse(nonEmpty(payload.card.agreed?.statement), () =>
        nonEmpty(shownWhereStands(payload.card)),
      )
    : nonEmpty(shownWhereStands(payload.card));

export const publicLinkTitle = (link: PublicLink | PublicLinkEncoded) =>
  Match.value(link).pipe(
    Match.when({ kind: "chatMessage" }, ({ payload }) =>
      m.public_links_viewer_message_title({ name: payload.message.author.name }),
    ),
    Match.when({ kind: "chatConversation" }, ({ payload }) => payload.card.title),
    Match.when({ kind: "story" }, ({ payload }) =>
      Option.getOrElse(nonEmpty(payload.masthead.title), () => m.stories_untitled()),
    ),
    Match.orElse(({ link: { title } }) => title),
  );

export const publicLinkExcerpt = (link: PublicLinkEncoded) =>
  Match.value(link).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ payload }) => connectExcerpt(payload.conversation.content),
      decision: ({ payload }) =>
        Option.liftPredicate(payload.decision.summary.trim(), String.isNonEmpty),
      agentChat: ({ payload }) =>
        Option.flatMap(Array.findFirst(payload.turns, isPrompt), ({ content }) =>
          connectExcerpt(content),
        ),
      passport: () => Option.none(),
      chatMessage: ({ payload }) => connectExcerpt(payload.message.content),
      chatConversation: ({ payload }) => conversationExcerpt(payload),
      story: ({ payload }) => nonEmpty(payload.masthead.whereStands),
    }),
  );

export const publicLinkFacts = (link: PublicLinkEncoded) =>
  Match.value(link).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: ({ payload: { conversation } }) => [
        ...Option.toArray(
          Option.map(positive(conversation.replyCount), (count) =>
            connectFact(m.common_counts_replies({ count })),
          ),
        ),
        connectFact(factDate(conversation.createdAt)),
      ],
      decision: ({ payload }) => [
        { text: m.public_links_viewer_og_decision(), accent: true },
        connectFact(
          m.public_links_viewer_decided_on({ date: factDate(payload.decision.resolvedAt) }),
        ),
        ...Option.toArray(
          Option.map(positive(decisionOwners(payload).length), (count) =>
            connectFact(m.public_links_viewer_owner_count({ count })),
          ),
        ),
      ],
      agentChat: ({ payload: { agent, turns } }) => [
        connectFact(agent.name),
        connectFact(m.common_counts_messages({ count: turns.length })),
      ],
      passport: ({ payload: { passport } }) => [
        { text: m.public_links_viewer_og_passport(), accent: true },
        connectFact(m.passport_readout_circles({ count: passport.readout.circles })),
        connectFact(m.passport_readout_people({ count: passport.readout.people })),
        connectFact(m.passport_readout_things({ count: passport.readout.things })),
      ],
      chatMessage: ({ payload: { message } }) => [
        connectFact(message.author.name),
        connectFact(factDate(message.createdAt)),
      ],
      chatConversation: ({ payload }) => [
        ...Option.toArray(
          Option.map(Option.liftPredicate(payload.card.status, showsStatus), (status) => ({
            text: publicStatusLabel(status),
            accent: payload.shape === "outcome",
          })),
        ),
        ...(payload.shape === "whole"
          ? Option.toArray(
              Option.map(positive(payload.card.messageCount), (count) =>
                connectFact(m.common_counts_messages({ count })),
              ),
            )
          : []),
        connectFact(factDate(payload.card.lastMessageAt)),
      ],
      story: ({ payload: { masthead } }) => [
        { text: m.public_links_viewer_og_story(), accent: true },
        connectFact(phaseLabel(masthead.phase)),
      ],
    }),
  );

export const publicLinkPeople = (link: PublicLinkEncoded) =>
  Array.dedupeWith(
    Match.value(link).pipe(
      Match.discriminatorsExhaustive("kind")({
        post: ({ payload: { conversation } }) => [
          conversation.author,
          ...conversation.participants,
        ],
        decision: ({ payload }) =>
          Array.match(decisionOwners(payload), {
            onEmpty: () => [payload.post.author],
            onNonEmpty: (owners) => owners,
          }),
        agentChat: ({ payload: { agent, owner, turns } }) => [
          owner,
          ...Array.map(Array.filter(turns, isPrompt), ({ author }) => author),
          { id: agent.seed, name: agent.name, avatarUrl: null },
        ],
        passport: ({ sharer, payload }) => [sharer, ...shownPeople(payload)],
        chatMessage: ({ payload }) => [payload.message.author],
        chatConversation: ({ payload: { card } }) =>
          Array.match([...(card.agreed?.by ?? []), ...card.people], {
            onEmpty: () => [card.startedBy],
            onNonEmpty: (people) => people,
          }),
        story: ({ sharer, payload: { masthead } }) =>
          Array.match(masthead.people, {
            onEmpty: () => [sharer],
            onNonEmpty: (people) => people,
          }),
      }),
    ),
    (left, right) => left.id === right.id,
  );

export const publicLinkEmbedPeople = (link: PublicLinkEncoded) =>
  Array.take(publicLinkPeople(link), EMBED_FACE_LIMIT);
