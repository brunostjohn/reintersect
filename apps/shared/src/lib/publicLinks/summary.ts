import type {
  PublicChatTurnSchema,
  PublicDecisionPayloadSchema,
  PublicLinkEncoded,
  PublicPassportPayloadSchema,
} from "@reintersect/effect/types/publicLink";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Record, String } from "effect";
import { connectFact } from "$lib/og/connectCardParts";
import { connectExcerpt } from "$lib/og/connectExcerpt";

type PublicChatTurnWire = typeof PublicChatTurnSchema.Encoded;

type PublicChatPromptWire = Extract<PublicChatTurnWire, { readonly _tag: "user" }>;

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
      }),
    ),
    (left, right) => left.id === right.id,
  );
