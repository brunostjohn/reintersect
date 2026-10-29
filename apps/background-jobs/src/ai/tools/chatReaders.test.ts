import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import {
  ALL_HANDS_TEAM_ID,
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_TEAM_ID,
  FABIA_MEMBER_ID,
  FABIA_TEAM_ID,
  FRENS_TEAM_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PENDING_CHOICE_CONVERSATION_ID } from "@reintersect/database/agentFixtures";
import { brunoContext, createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, HashSet, Option, Order } from "effect";
import { ChatReaders } from "./audience";
import {
  agentChatsEveryReaderReads,
  loadChatReaders,
  requireWithinChatReaders,
  scopeWithinChatReaders,
} from "./chatReaders";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";

const SHARED_WITH_FABIA = "ltcvsharedactive";

const SHARED_WITH_FRENS = "ltcvsharedcircle";

const TIMEOUT = { timeout: 60_000 };

const WORKSPACE: MemoryScope = { kind: "workspace", organizationId: REINTERSECT_ORG_ID };

const circle = (teamId: string): MemoryScope => ({
  kind: "circle",
  organizationId: REINTERSECT_ORG_ID,
  teamId,
});

const member = (memberId: string): MemoryScope => ({
  kind: "member",
  organizationId: REINTERSECT_ORG_ID,
  memberId,
});

const readersOf = (conversationId: string) =>
  loadChatReaders({ conversationId, user: brunoContext });

const sorted = (ids: ReadonlyArray<string>) => Array.sort(ids, Order.string);

describe("loadChatReaders", () => {
  it.effect(
    "holds everyone who reads the chat and only the circles all of them are in",
    () =>
      Effect.gen(function* () {
        const withFabia = yield* readersOf(SHARED_WITH_FABIA);
        const withFrens = yield* readersOf(SHARED_WITH_FRENS);

        expect(sorted(withFabia.memberIds)).toEqual(sorted([BRUNO_MEMBER_ID, FABIA_MEMBER_ID]));
        expect(withFabia.circleIds).toContain(ALL_HANDS_TEAM_ID);
        expect(withFabia.circleIds).not.toContain(BRUNO_TEAM_ID);
        expect(withFabia.circleIds).not.toContain(FRENS_TEAM_ID);
        expect(withFabia.circleIds).not.toContain(FABIA_TEAM_ID);
        expect(sorted(withFrens.memberIds)).toEqual(sorted([AUSTIN_MEMBER_ID, BRUNO_MEMBER_ID]));
        expect(withFrens.circleIds).toEqual(
          expect.arrayContaining([ALL_HANDS_TEAM_ID, FRENS_TEAM_ID]),
        );
        expect(withFrens.circleIds).not.toContain(BRUNO_TEAM_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );

  it.effect(
    "falls closed to no circles when nobody can read the chat",
    () =>
      Effect.gen(function* () {
        expect(yield* readersOf("missing-chat")).toStrictEqual({
          conversationId: "missing-chat",
          organizationId: REINTERSECT_ORG_ID,
          memberIds: [BRUNO_MEMBER_ID],
          circleIds: [],
        });
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );
});

describe("agentChatsEveryReaderReads", () => {
  it.effect(
    "keeps only the agent chats every reader of this chat can open",
    () =>
      Effect.gen(function* () {
        const chat = yield* readersOf(SHARED_WITH_FABIA);

        const covered = yield* agentChatsEveryReaderReads({
          chat,
          conversationIds: [SHARED_WITH_FABIA, SHARED_WITH_FRENS, PENDING_CHOICE_CONVERSATION_ID],
        });

        expect(HashSet.toValues(covered)).toEqual([SHARED_WITH_FABIA]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );
});

describe("scopeWithinChatReaders", () => {
  it.effect(
    "accepts a scope only when everyone who reads it also reads the chat",
    () =>
      Effect.gen(function* () {
        const chat = yield* readersOf(SHARED_WITH_FRENS);

        const within = (scope: MemoryScope) => scopeWithinChatReaders({ chat, scope });

        expect(yield* within(circle(FRENS_TEAM_ID))).toBe(true);
        expect(yield* within(member(BRUNO_MEMBER_ID))).toBe(true);
        expect(yield* within(circle(ALL_HANDS_TEAM_ID))).toBe(false);
        expect(yield* within(member(FABIA_MEMBER_ID))).toBe(false);
        expect(yield* within(WORKSPACE)).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );
});

describe("requireWithinChatReaders", () => {
  it.effect(
    "refuses a wider write only in a shared chat",
    () =>
      Effect.gen(function* () {
        const chat = yield* readersOf(SHARED_WITH_FRENS);

        const inChat = Effect.provideService(ChatReaders, Option.some(chat));
        const refusal = yield* requireWithinChatReaders(WORKSPACE).pipe(inChat, Effect.flip);

        expect(refusal.guidance).toBe(MEMORY_POLICY_GUIDANCE.widerThanSharedChat);
        yield* requireWithinChatReaders(circle(FRENS_TEAM_ID)).pipe(inChat);
        yield* requireWithinChatReaders(WORKSPACE);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    TIMEOUT,
  );
});
