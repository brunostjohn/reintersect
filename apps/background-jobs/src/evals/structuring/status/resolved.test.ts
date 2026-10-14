import type { SettledOutput, StatusOutput } from "@reintersect/chat-structuring/contract";
import type {
  ResolvedConversationOptions,
  SecondKey,
  SnapshotOutputs,
} from "#evals/structuring/status/resolved";
import { CORPUS } from "@reintersect/chat-structuring/corpus";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { NO_SECOND_KEY, resolvedConversation } from "#evals/structuring/status/resolved";

const script = Option.getOrThrow(Array.findFirst(CORPUS, ({ id }) => id === "waiting-on-kai"));

const status = (output: Partial<StatusOutput>) =>
  Option.some<StatusOutput>({
    statusId: "discussing",
    waitingOn: [],
    waitingOnRoom: false,
    evidenceMessageIds: [],
    confidence: 0.8,
    ...output,
  });

const settled = (output: Partial<SettledOutput>) =>
  Option.some<SettledOutput>({
    agreed: true,
    statement: "Retry for 24 hours, then dead letter with a replay button",
    evidenceMessageIds: ["w055", "w056", "w057", "w058"],
    confidence: 0.9,
    ...output,
  });

const readingsOf = (
  conversation: string,
  snapshots: ReadonlyArray<SnapshotOutputs>,
  confirms: SecondKey = NO_SECOND_KEY,
) =>
  Array.map(
    resolvedConversation({ script, conversation, snapshots, confirms }),
    ({ atMs, phase, waitingOn, agreedMessageId, ask }) => ({
      atMs,
      phase,
      waitingOn,
      agreedMessageId,
      asked: Option.isSome(ask),
    }),
  );

const statusWith = (conversation: string, atMs: number, output: Partial<StatusOutput>) =>
  Option.map(
    Array.head(
      readingsOf(conversation, [{ atMs, status: status(output), settled: Option.none() }]),
    ),
    ({ phase, waitingOn }) => ({ phase, waitingOn }),
  );

describe("frontier status output resolved the way a card refresh resolves it", () => {
  it("never takes Agreed from the status task without a confirmed agreement", () => {
    expect(
      statusWith("rate-limits", 13_210_000, { statusId: "agreed", evidenceMessageIds: ["w082"] }),
    ).toEqual(Option.some({ phase: "discussing", waitingOn: [] }));
  });

  it("lets Kai's reaction after the question clear a Waiting on Kai the model still reads", () => {
    expect(
      statusWith("sdk-release", 13_560_000, {
        statusId: "waiting",
        waitingOn: ["kai"],
        evidenceMessageIds: ["w029"],
      }),
    ).toEqual(Option.some({ phase: "discussing", waitingOn: [] }));
  });

  it("takes a room wait the model reads only while the question to the room is unanswered", () => {
    const roomWait = { statusId: "waiting", waitingOnRoom: true, evidenceMessageIds: ["w017"] };

    expect(statusWith("pg-pool", 965_000, roomWait)).toEqual(
      Option.some({ phase: "waiting", waitingOn: [] }),
    );
    expect(statusWith("pg-pool", 1_060_000, roomWait)).toEqual(
      Option.some({ phase: "discussing", waitingOn: [] }),
    );
  });

  it("keeps a Waiting on Kai the model reads while nobody has answered him", () => {
    expect(
      statusWith("sdk-release", 2_320_000, {
        statusId: "waiting",
        waitingOn: ["kai"],
        evidenceMessageIds: ["w029"],
      }),
    ).toEqual(Option.some({ phase: "waiting", waitingOn: ["kai"] }));
  });

  it("carries the agreement a snapshot recorded into the next, which neither asks nor drops it", () => {
    expect(
      readingsOf("webhook-timeouts", [
        { atMs: 5_890_000, status: status({ statusId: "agreed" }), settled: settled({}) },
        {
          atMs: 7_000_000,
          status: status({}),
          settled: settled({ agreed: false, evidenceMessageIds: [] }),
        },
      ]),
    ).toEqual([
      {
        atMs: 5_890_000,
        phase: "agreed",
        waitingOn: [],
        agreedMessageId: "w055",
        asked: true,
      },
      {
        atMs: 7_000_000,
        phase: "agreed",
        waitingOn: [],
        agreedMessageId: "w055",
        asked: false,
      },
    ]);
  });

  it("moves the carried agreement into Doing when the linked issue starts", () => {
    expect(
      Array.map(
        readingsOf("webhook-timeouts", [
          { atMs: 5_890_000, status: status({ statusId: "agreed" }), settled: settled({}) },
          { atMs: 7_940_000, status: status({}), settled: Option.none() },
        ]),
        ({ phase, agreedMessageId }) => ({ phase, agreedMessageId }),
      ),
    ).toEqual([
      { phase: "agreed", agreedMessageId: "w055" },
      { phase: "doing", agreedMessageId: null },
    ]);
  });

  it("holds Agreed back while Jev refuses the agreement and asks again at the next refresh", () => {
    const refusedFirst: SecondKey = (atMs) => atMs > 5_890_000;
    const snapshots = [
      { atMs: 5_890_000, status: status({ statusId: "agreed" }), settled: settled({}) },
      { atMs: 7_000_000, status: status({}), settled: settled({}) },
    ];

    expect(
      Array.map(
        readingsOf("webhook-timeouts", snapshots, refusedFirst),
        ({ phase, agreedMessageId, asked }) => ({ phase, agreedMessageId, asked }),
      ),
    ).toEqual([
      { phase: "discussing", agreedMessageId: null, asked: true },
      { phase: "agreed", agreedMessageId: "w055", asked: true },
    ]);
    expect(
      Array.map(
        readingsOf("webhook-timeouts", snapshots, () => false),
        ({ phase }) => phase,
      ),
    ).toEqual(["discussing", "discussing"]);
  });
});

describe("corpus moments resolved under option B and the addressee rule", () => {
  const readingsIn = (
    scriptId: string,
    options: Pick<ResolvedConversationOptions, "conversation" | "snapshots">,
  ) =>
    Array.map(
      resolvedConversation({
        script: Option.getOrThrow(Array.findFirst(CORPUS, ({ id }) => id === scriptId)),
        confirms: NO_SECOND_KEY,
        ...options,
      }),
      ({ atMs, phase, waitingOn, agreedMessageId }) => ({
        atMs,
        phase,
        waitingOn,
        agreedMessageId,
      }),
    );

  it("waits on Ada for a last look at the welcome email, then returns to the agreement", () => {
    expect(
      readingsIn("acks-and-turn-taking", {
        conversation: "welcome-email",
        snapshots: [
          {
            atMs: 160_700,
            status: status({
              statusId: "waiting",
              waitingOn: ["ada"],
              evidenceMessageIds: ["a43"],
            }),
            settled: settled({ evidenceMessageIds: ["a26", "a27", "a30", "a31"] }),
          },
          {
            atMs: 181_000,
            status: status({
              statusId: "agreed",
              evidenceMessageIds: ["a30", "a31", "a43", "a44"],
            }),
            settled: settled({ evidenceMessageIds: ["a30", "a31", "a43", "a44"] }),
          },
        ],
      }),
    ).toEqual([
      { atMs: 160_700, phase: "waiting", waitingOn: ["ada"], agreedMessageId: "a30" },
      { atMs: 181_000, phase: "agreed", waitingOn: [], agreedMessageId: "a30" },
    ]);
  });

  it("waits on Juno for the deadline while the Trustpane plan stands", () => {
    expect(
      readingsIn("same-topic-two-circles", {
        conversation: "soc2-evidence",
        snapshots: [
          {
            atMs: 1_270_000,
            status: status({ statusId: "agreed", evidenceMessageIds: ["t035", "t036", "t037"] }),
            settled: settled({ evidenceMessageIds: ["t031", "t032", "t035", "t036", "t037"] }),
          },
          {
            atMs: 4_320_000,
            status: status({
              statusId: "waiting",
              waitingOn: ["juno"],
              evidenceMessageIds: ["t075"],
            }),
            settled: Option.none(),
          },
          {
            atMs: 4_390_000,
            status: status({ statusId: "agreed", evidenceMessageIds: ["t035", "t076"] }),
            settled: Option.none(),
          },
        ],
      }),
    ).toEqual([
      { atMs: 1_270_000, phase: "agreed", waitingOn: [], agreedMessageId: "t035" },
      { atMs: 4_320_000, phase: "waiting", waitingOn: ["juno"], agreedMessageId: "t035" },
      { atMs: 4_390_000, phase: "agreed", waitingOn: [], agreedMessageId: "t035" },
    ]);
  });

  it("reads Kai's yep and Ada's yes please as answers to questions, not agreements", () => {
    expect(
      readingsIn("acks-and-turn-taking", {
        conversation: "reactions-migration",
        snapshots: [
          {
            atMs: 0,
            status: status({
              statusId: "waiting",
              waitingOn: ["kai"],
              evidenceMessageIds: ["a01"],
            }),
            settled: Option.none(),
          },
          {
            atMs: 7800,
            status: status({ statusId: "agreed", evidenceMessageIds: ["a01", "a03"] }),
            settled: settled({ evidenceMessageIds: ["a01", "a03"] }),
          },
          {
            atMs: 49_300,
            status: status({
              statusId: "waiting",
              waitingOn: ["ada"],
              evidenceMessageIds: ["a21"],
            }),
            settled: settled({ evidenceMessageIds: ["a01", "a03"] }),
          },
          {
            atMs: 52_800,
            status: status({
              statusId: "agreed",
              evidenceMessageIds: ["a01", "a03", "a21", "a22"],
            }),
            settled: settled({ evidenceMessageIds: ["a01", "a03", "a21", "a22"] }),
          },
        ],
      }),
    ).toEqual([
      { atMs: 0, phase: "waiting", waitingOn: ["kai"], agreedMessageId: null },
      { atMs: 7800, phase: "discussing", waitingOn: [], agreedMessageId: null },
      { atMs: 49_300, phase: "waiting", waitingOn: ["ada"], agreedMessageId: null },
      { atMs: 52_800, phase: "discussing", waitingOn: [], agreedMessageId: null },
    ]);
  });

  it("drops a room wait the model reads on a question someone else already reacted to", () => {
    const roomWait = status({
      statusId: "waiting",
      waitingOnRoom: true,
      evidenceMessageIds: ["q011"],
    });

    expect(
      Array.map(
        readingsIn("room-questions", {
          conversation: "settings-page",
          snapshots: [
            { atMs: 1_200_000, status: roomWait, settled: Option.none() },
            { atMs: 1_260_000, status: roomWait, settled: Option.none() },
          ],
        }),
        ({ phase, waitingOn }) => ({ phase, waitingOn }),
      ),
    ).toEqual([
      { phase: "waiting", waitingOn: [] },
      { phase: "discussing", waitingOn: [] },
    ]);
  });

  it("never waits for an answer on a question that puts a choice to the group", () => {
    expect(
      Array.map(
        readingsIn("reopened-decision", {
          conversation: "queue-choice",
          snapshots: [
            {
              atMs: 20_000,
              status: status({
                statusId: "waiting",
                waitingOnRoom: true,
                evidenceMessageIds: ["d002"],
              }),
              settled: Option.none(),
            },
          ],
        }),
        ({ phase }) => phase,
      ),
    ).toEqual(["discussing"]);
  });

  it("doesn't wait on someone a reply only answers", () => {
    expect(
      Array.map(
        readingsIn("stuck-agreed", {
          conversation: "oncall-rota",
          snapshots: [
            {
              atMs: 88_020_000,
              status: status({
                statusId: "waiting",
                waitingOn: ["mira"],
                evidenceMessageIds: ["k052"],
              }),
              settled: Option.none(),
            },
            {
              atMs: 88_810_000,
              status: status({
                statusId: "waiting",
                waitingOn: ["ada"],
                evidenceMessageIds: ["k053"],
              }),
              settled: Option.none(),
            },
          ],
        }),
        ({ phase, waitingOn }) => ({ phase, waitingOn }),
      ),
    ).toEqual([
      { phase: "waiting", waitingOn: ["mira"] },
      { phase: "discussing", waitingOn: [] },
    ]);
  });
});
