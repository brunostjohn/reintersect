import type { CallMinuteItem, CallMinuteOutput } from "@reintersect/agent-memory/prompts";
import type { MinutePerson, MinuteStoredItem } from "./minuteInputs";
import type { GenerateCallMinuteOptions } from "./minuteModel";
import type { CircleMember, ListenerCall, LiveTranscriptSegment } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { callLiveMinuteBudgetKey } from "@reintersect/effect/calls";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { BRUNO_MEMBER_ID } from "@reintersect/zero/test";
import { Array, Deferred, Effect, Fiber, HashMap, Layer, Option, TestClock } from "effect";
import { CallTestLayer, seedCall } from "#calls/callTestFixtures";
import { CallMinuteModel } from "./minuteModel";
import { groundMinuteOutput, runMinutePass } from "./minutePass";

const CALL_ID = "call_minute_1";

const settle = Effect.forEach(Array.range(1, 25), () => Effect.yieldNow(), { discard: true });

const spoken = (
  seq: number,
  text: string,
  overrides: Partial<LiveTranscriptSegment> = {},
): LiveTranscriptSegment => ({
  id: `segment_${seq}`,
  seq,
  participantIdentity: "member:mem_bruno",
  name: "Bruno",
  startMs: seq * 5000,
  endMs: seq * 5000 + 4000,
  text,
  final: true,
  participantId: "participant_bruno",
  listenSessionId: "session_1",
  trackSid: "TR_bruno",
  transcriptVersion: 2,
  ...overrides,
});

const FINALS = [
  spoken(4, "Okay so on billing, Grace owns the billing migration from now on."),
  spoken(5, "We should leave a note for Austin, he should check out the calls feature.", {
    startMs: 25_500,
  }),
  spoken(6, "Can someone pull last month's churn numbers?", {
    participantId: "participant_greta",
    participantIdentity: "guest:participant_greta",
    name: "Greta Guest",
  }),
];

const person = (
  handle: string,
  name: string,
  overrides: Partial<MinutePerson> = {},
): MinutePerson => ({
  handle,
  name,
  status: "here",
  guest: false,
  participantId: Option.none(),
  memberId: Option.none(),
  externalPersonId: Option.none(),
  ...overrides,
});

const PEOPLE = [
  person("m1", "Bruno", {
    participantId: Option.some("participant_bruno"),
    memberId: Option.some("mem_bruno"),
  }),
  person("m2", "Fabia", {
    participantId: Option.some("participant_fabia"),
    memberId: Option.some("mem_fabia"),
  }),
  person("m3", "Nadia", {
    status: "away",
    participantId: Option.some("participant_nadia"),
    memberId: Option.some("mem_nadia"),
  }),
  person("g1", "Greta Guest", {
    guest: true,
    participantId: Option.some("participant_greta"),
    externalPersonId: Option.some("person_greta"),
  }),
  person("w1", "Austin Lee", { status: "absent", memberId: Option.some("mem_austin") }),
];

const heard = (overrides: Partial<CallMinuteOutput> = {}): CallMinuteOutput => ({
  headline: null,
  topics: [],
  items: [],
  covered: [],
  ...overrides,
});

const item = (
  kind: CallMinuteItem["kind"],
  cite: number,
  overrides: Partial<CallMinuteItem> = {},
): CallMinuteItem => ({
  kind,
  text: "Check out the calls feature",
  owner: null,
  addressee: null,
  cite,
  ...overrides,
});

const stored = (
  kind: MinuteStoredItem["kind"],
  segmentSeq: number,
  overrides: Partial<MinuteStoredItem> = {},
): MinuteStoredItem => ({
  id: `${CALL_ID}_${kind}_${segmentSeq}_stored`,
  kind,
  text: "Check out the calls feature",
  segmentSeq,
  ownerParticipantId: null,
  addresseeMemberId: null,
  addresseePersonId: null,
  ...overrides,
});

interface GroundOptions {
  readonly held?: ReadonlyArray<MinuteStoredItem>;
  readonly people?: ReadonlyArray<MinutePerson>;
}

const ground = (output: CallMinuteOutput, { held = [], people = PEOPLE }: GroundOptions = {}) =>
  groundMinuteOutput({
    callId: CALL_ID,
    output,
    finals: FINALS,
    people,
    agenda: HashMap.make(["i1", "question_last_0"], ["i2", "point_decision_q1"]),
    stored: held,
    names: ["Bruno", "Fabia", "Nadia"],
  });

const targets = (output: CallMinuteOutput, options?: GroundOptions) =>
  ground(output, options).items.map(({ id, kind, ownerParticipantId, addresseeMemberId }) => ({
    id,
    kind,
    owner: Option.getOrNull(ownerParticipantId),
    addressee: Option.getOrNull(addresseeMemberId),
  }));

describe("groundMinuteOutput", () => {
  it("keeps an item only when it cites a line in the window and quotes that line", () => {
    const { items } = ground(
      heard({ items: [item("note", 5, { addressee: "w1" }), item("ask", 99)] }),
    );

    expect(items).toStrictEqual([
      {
        id: `${CALL_ID}_note_5_mem_austin`,
        kind: "note",
        text: "Check out the calls feature",
        quote: FINALS[1]?.text,
        seq: 5,
        atMs: 25_500,
        transcriptVersion: 2,
        speakerParticipantId: "participant_bruno",
        ownerParticipantId: Option.none(),
        addresseeMemberId: Option.some("mem_austin"),
        addresseePersonId: Option.none(),
        addresseeParticipantId: Option.none(),
      },
    ]);
  });

  it("turns a note for someone listening into an action they own", () => {
    expect(targets(heard({ items: [item("note", 5, { addressee: "M2" })] }))).toStrictEqual([
      {
        id: `${CALL_ID}_action_5_participant_fabia`,
        kind: "action",
        owner: "participant_fabia",
        addressee: null,
      },
    ]);
  });

  it("leaves a note for a member who stepped away or is not on the call", () => {
    expect(
      targets(
        heard({
          items: [item("note", 4, { addressee: "m3" }), item("note", 5, { addressee: "w1" })],
        }),
      ),
    ).toStrictEqual([
      { id: `${CALL_ID}_note_4_mem_nadia`, kind: "note", owner: null, addressee: "mem_nadia" },
      { id: `${CALL_ID}_note_5_mem_austin`, kind: "note", owner: null, addressee: "mem_austin" },
    ]);
  });

  it("never addresses a note to a guest, an unknown handle or nobody", () => {
    expect(
      targets(
        heard({
          items: [
            item("note", 4, { addressee: "g1" }),
            item("note", 5, { addressee: "w9" }),
            item("note", 6),
          ],
        }),
      ),
    ).toStrictEqual([]);
  });

  it("gives an action its owner on the call and never names a workspace member who is not on it", () => {
    expect(
      targets(
        heard({
          items: [
            item("action", 4, { owner: "m1" }),
            item("action", 5, { owner: "w1" }),
            item("action", 6, { owner: "g1" }),
          ],
        }),
      ),
    ).toStrictEqual([
      {
        id: `${CALL_ID}_action_4_participant_bruno`,
        kind: "action",
        owner: "participant_bruno",
        addressee: null,
      },
      { id: `${CALL_ID}_action_5_none`, kind: "action", owner: null, addressee: null },
      {
        id: `${CALL_ID}_action_6_participant_greta`,
        kind: "action",
        owner: "participant_greta",
        addressee: null,
      },
    ]);
  });

  it("keeps an action without a known owner unowned, and asks and agreements never owned", () => {
    expect(
      targets(
        heard({
          items: [
            item("action", 4, { owner: "x7" }),
            item("ask", 6, { owner: "m1", addressee: "m2" }),
            item("agreement", 5, { owner: "m2" }),
          ],
        }),
      ),
    ).toStrictEqual([
      { id: `${CALL_ID}_action_4_none`, kind: "action", owner: null, addressee: null },
      { id: `${CALL_ID}_ask_6_none`, kind: "ask", owner: null, addressee: null },
      { id: `${CALL_ID}_agreement_5_none`, kind: "agreement", owner: null, addressee: null },
    ]);
  });

  it("gives an ask a Person only for an outsider, and keeps the voice it was put to for anyone on the call", () => {
    const asked = ground(
      heard({
        items: [
          item("ask", 6, { text: "Send the security questionnaire", addressee: "g1" }),
          item("ask", 4, { text: "Send the board deck", addressee: "m2" }),
          item("ask", 5, { text: "Check out the calls feature", addressee: "w1" }),
        ],
      }),
    ).items.map(({ id, kind, addresseeMemberId, addresseePersonId, addresseeParticipantId }) => ({
      id,
      kind,
      member: Option.getOrNull(addresseeMemberId),
      person: Option.getOrNull(addresseePersonId),
      participant: Option.getOrNull(addresseeParticipantId),
    }));

    expect(asked).toStrictEqual([
      {
        id: `${CALL_ID}_ask_6_person_greta`,
        kind: "ask",
        member: null,
        person: "person_greta",
        participant: "participant_greta",
      },
      {
        id: `${CALL_ID}_ask_4_none`,
        kind: "ask",
        member: null,
        person: null,
        participant: "participant_fabia",
      },
      { id: `${CALL_ID}_ask_5_none`, kind: "ask", member: null, person: null, participant: null },
    ]);
  });

  it("drops what the call already holds and repeats within the minute", () => {
    const { items } = ground(
      heard({
        items: [
          item("ask", 6),
          item("ask", 6, { text: "Pull the churn numbers" }),
          item("action", 4, { owner: "m1" }),
        ],
      }),
      { held: [stored("action", 4, { ownerParticipantId: "participant_bruno" })] },
    );

    expect(items.map(({ id, text }) => [id, text])).toStrictEqual([
      [`${CALL_ID}_ask_6_none`, "Check out the calls feature"],
    ]);
  });

  it("keeps a second item said on the same line for someone else", () => {
    expect(
      targets(
        heard({
          items: [item("action", 4, { owner: "m1" }), item("action", 4, { owner: "m2" })],
        }),
        { held: [stored("action", 4, { ownerParticipantId: "participant_bruno" })] },
      ),
    ).toStrictEqual([
      {
        id: `${CALL_ID}_action_4_participant_fabia`,
        kind: "action",
        owner: "participant_fabia",
        addressee: null,
      },
    ]);
  });

  it("drops an item the room dismissed or reassigned when the model hears it again", () => {
    expect(
      targets(
        heard({
          items: [
            item("ask", 6, { text: "Pull the churn numbers" }),
            item("agreement", 6),
            item("action", 5, { owner: "m1" }),
            item("action", 4, { owner: "x7" }),
          ],
        }),
        {
          held: [
            stored("ask", 6, { id: `${CALL_ID}_ask_6_none` }),
            stored("action", 5, {
              id: `${CALL_ID}_action_5_participant_bruno`,
              ownerParticipantId: "participant_fabia",
            }),
            stored("action", 4, { ownerParticipantId: "participant_fabia" }),
          ],
        },
      ),
    ).toStrictEqual([
      { id: `${CALL_ID}_agreement_6_none`, kind: "agreement", owner: null, addressee: null },
    ]);
  });

  it("does not bring back a note as an action once the person it was for joins", () => {
    const joined = [
      ...PEOPLE,
      person("m4", "Austin Lee", {
        participantId: Option.some("participant_austin"),
        memberId: Option.some("mem_austin"),
      }),
    ];

    expect(
      targets(
        heard({
          items: [item("note", 5, { addressee: "m4" }), item("action", 5, { owner: "m4" })],
        }),
        { held: [stored("note", 5, { addresseeMemberId: "mem_austin" })], people: joined },
      ),
    ).toStrictEqual([]);
  });

  it("never keeps a note a guest left, but keeps it as an action for someone listening", () => {
    expect(
      targets(
        heard({
          items: [item("note", 6, { addressee: "w1" }), item("note", 6, { addressee: "m2" })],
        }),
      ),
    ).toStrictEqual([
      {
        id: `${CALL_ID}_action_6_participant_fabia`,
        kind: "action",
        owner: "participant_fabia",
        addressee: null,
      },
    ]);
  });

  it("tidies the text, caps it at 160 characters and drops an empty one", () => {
    const { items } = ground(
      heard({
        items: [
          item("ask", 4, { text: "  Pull   the\nchurn numbers  " }),
          item("ask", 5, { text: `Write ${"the long brief ".repeat(20)}` }),
          item("ask", 6, { text: "   " }),
        ],
      }),
    );

    expect(items.map(({ text }) => text)).toStrictEqual([
      "Pull the churn numbers",
      expect.stringMatching(/^Write the long brief/),
    ]);
    expect(items[1]?.text.length).toBeLessThanOrEqual(160);
  });

  it("keeps at most three distinct topics of at most sixty characters", () => {
    const { topics } = ground(
      heard({
        topics: [
          "  R&D tax credit   sign-off ",
          "r&d tax credit sign-off",
          "",
          "Pricing tiers",
          `Annual plan ${"discount ".repeat(10)}`,
          "Churn report",
        ],
      }),
    );

    expect(topics).toHaveLength(3);
    expect(topics.slice(0, 2)).toStrictEqual(["R&D tax credit sign-off", "Pricing tiers"]);
    expect(topics[2]?.length).toBeLessThanOrEqual(60);
  });

  it("ticks an agenda item only for a quote said word for word in the window", () => {
    const { covered } = ground(
      heard({
        covered: [
          { item: "I1", quote: "Grace owns the billing migration" },
          { item: "i1", quote: "Grace owns the billing migration from now on" },
          { item: "i2", quote: "the annual discount is settled" },
          { item: "i9", quote: "pull last month's churn numbers" },
        ],
      }),
    );

    expect(covered).toStrictEqual([{ itemId: "question_last_0", seq: 4, quote: FINALS[0]?.text }]);
  });

  it("cleans the headline and refuses one that names someone", () => {
    expect(ground(heard({ headline: "The billing migration." })).headline).toStrictEqual(
      Option.some("the billing migration"),
    );
    expect(ground(heard({ headline: "What Nadia owns" })).headline).toStrictEqual(Option.none());
    expect(ground(heard()).headline).toStrictEqual(Option.none());
  });
});

const callFor = (callId: string): ListenerCall => ({
  callId,
  roomName: `call_${callId}`,
  organizationId: "organization",
  teamId: "team",
  postId: `${callId}-post`,
  teamSlug: "all-hands",
  createdByMemberId: BRUNO_MEMBER_ID,
  createdByUserId: "user",
});

const AUSTIN: CircleMember = {
  memberId: "mem_austin",
  firstName: "Austin",
  lastName: "Lee",
  name: "Austin Lee",
  inCircle: false,
};

const NADIA: CircleMember = {
  memberId: "mem_nadia",
  firstName: "Nadia",
  lastName: "Park",
  name: "Nadia Park",
  inCircle: true,
};

const modelLayer = (
  generate: (options: GenerateCallMinuteOptions) => Effect.Effect<CallMinuteOutput>,
) => Layer.succeed(CallMinuteModel, { generate }).pipe(Layer.provideMerge(CallTestLayer));

describe("runMinutePass", () => {
  it.effect(
    "hears a note for someone who isn't on the call and counts the pass",
    () => {
      const callId = "minute-pass-note";
      const prompts: Array<string> = [];

      return Effect.gen(function* () {
        const redis = yield* RedisClientService;

        yield* seedCall({ callId, status: "live" });

        const line = spoken(3, "Let's leave a note for Austin to try the calls feature.", {
          participantId: `${callId}-member`,
          participantIdentity: `member:${BRUNO_MEMBER_ID}`,
        });
        const pass = yield* runMinutePass({
          call: callFor(callId),
          segments: [line],
          roster: [AUSTIN],
          present: [{ identity: `member:${BRUNO_MEMBER_ID}`, kind: "member", microphone: true }],
          away: [],
          previousHeadline: Option.none(),
        });

        expect(prompts).toHaveLength(1);
        expect(prompts[0]).toContain(line.text);
        expect(prompts[0]).toContain("Austin Lee");
        expect(yield* redis.get(callLiveMinuteBudgetKey(callId))).toBe("1");
        expect(Option.map(pass, ({ headline }) => headline)).toStrictEqual(
          Option.some(Option.some("the calls feature")),
        );
        expect(
          Option.map(pass, ({ items }) =>
            items.map(({ id, kind, speakerParticipantId, addresseeMemberId }) => ({
              id,
              kind,
              speakerParticipantId,
              addresseeMemberId,
            })),
          ),
        ).toStrictEqual(
          Option.some([
            {
              id: `${callId}_note_3_mem_austin`,
              kind: "note",
              speakerParticipantId: `${callId}-member`,
              addresseeMemberId: Option.some("mem_austin"),
            },
          ]),
        );
      }).pipe(
        Effect.provide(
          modelLayer(({ prompt }) =>
            Effect.sync(() => prompts.push(prompt)).pipe(
              Effect.as(
                heard({
                  headline: "The calls feature",
                  items: [item("note", 3, { text: "Try the calls feature", addressee: "w1" })],
                }),
              ),
            ),
          ),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "lists dismissed items as already captured and never brings one back",
    () => {
      const callId = "minute-pass-known";
      const speakerParticipantId = `${callId}-member`;
      const prompts: Array<string> = [];

      return Effect.gen(function* () {
        const db = yield* PrismaService;

        yield* seedCall({ callId, status: "live" });
        yield* db.callLiveItem.createMany({
          data: [
            {
              id: `${callId}_ask_2_none`,
              callId,
              kind: "ask",
              text: "Pull the churn numbers",
              quote: "Can someone pull the churn numbers?",
              speakerParticipantId,
              transcriptVersion: 2,
              segmentSeq: 2,
              atMs: 10_000,
            },
            {
              id: `${callId}_action_3_none`,
              callId,
              kind: "action",
              status: "dismissed",
              text: "Book the offsite venue",
              quote: "Someone should book the offsite venue.",
              speakerParticipantId,
              transcriptVersion: 2,
              segmentSeq: 3,
              atMs: 15_000,
            },
          ],
        });

        const pass = yield* runMinutePass({
          call: callFor(callId),
          segments: [
            spoken(3, "Someone should book the offsite venue.", {
              participantId: speakerParticipantId,
            }),
          ],
          roster: [],
          present: [],
          away: [],
          previousHeadline: Option.none(),
        });

        expect(prompts[0]).toContain("ask: Pull the churn numbers");
        expect(prompts[0]).toContain("action: Book the offsite venue");
        expect(Option.map(pass, ({ items }) => items)).toStrictEqual(Option.some([]));
      }).pipe(
        Effect.provide(
          modelLayer(({ prompt }) =>
            Effect.sync(() => prompts.push(prompt)).pipe(
              Effect.as(
                heard({ items: [item("action", 3, { text: "Book a venue for the offsite" })] }),
              ),
            ),
          ),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "refuses a headline naming the circle or a speaker, not the rest of the workspace",
    () => {
      const callId = "minute-pass-names";
      const headlines = ["Calls feature for Austin", "Pricing tiers with Nadia", "What Bruno owns"];

      return Effect.gen(function* () {
        yield* seedCall({ callId, status: "live" });

        const pass = runMinutePass({
          call: callFor(callId),
          segments: [spoken(1, "Pricing tiers again.", { participantId: `${callId}-member` })],
          roster: [AUSTIN, NADIA],
          present: [],
          away: [],
          previousHeadline: Option.none(),
        }).pipe(Effect.map(Option.flatMap(({ headline }) => headline)));

        expect(yield* Effect.all([pass, pass, pass])).toStrictEqual([
          Option.some("calls feature for Austin"),
          Option.none(),
          Option.none(),
        ]);
      }).pipe(
        Effect.provide(
          modelLayer(() => Effect.sync(() => heard({ headline: headlines.shift() ?? null }))),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "asks no model once the call has spent its passes",
    () => {
      const callId = "minute-pass-budget";
      const prompts: Array<string> = [];

      return Effect.gen(function* () {
        const redis = yield* RedisClientService;

        yield* redis.set(callLiveMinuteBudgetKey(callId), "240");

        const pass = yield* runMinutePass({
          call: callFor(callId),
          segments: [spoken(1, "Pricing tiers again.")],
          roster: [],
          present: [],
          away: [],
          previousHeadline: Option.none(),
        });

        expect(pass).toStrictEqual(Option.none());
        expect(prompts).toStrictEqual([]);
        expect(yield* redis.get(callLiveMinuteBudgetKey(callId))).toBe("241");
      }).pipe(
        Effect.provide(
          modelLayer(({ prompt }) =>
            Effect.sync(() => prompts.push(prompt)).pipe(Effect.as(heard())),
          ),
        ),
      );
    },
    { timeout: 60_000 },
  );

  it.effect(
    "hears nothing when the model takes longer than twelve seconds",
    () => {
      const callId = "minute-pass-slow";

      return Effect.gen(function* () {
        const asked = yield* Deferred.make<void>();

        return yield* Effect.gen(function* () {
          yield* seedCall({ callId, status: "live" });

          const running = yield* Effect.fork(
            runMinutePass({
              call: callFor(callId),
              segments: [spoken(1, "Pricing tiers again.", { participantId: `${callId}-member` })],
              roster: [],
              present: [],
              away: [],
              previousHeadline: Option.none(),
            }),
          );

          yield* Deferred.await(asked);
          yield* settle;
          yield* TestClock.adjust("12 seconds");

          expect(yield* Fiber.join(running)).toStrictEqual(Option.none());
        }).pipe(
          Effect.provide(
            modelLayer(() =>
              Deferred.succeed(asked, undefined).pipe(Effect.zipRight(Effect.never)),
            ),
          ),
        );
      });
    },
    { timeout: 60_000 },
  );
});
