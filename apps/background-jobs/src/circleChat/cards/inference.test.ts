import type {
  ChatMessage,
  SettledProposal,
  StatusOutput,
  StatusSet,
} from "@reintersect/chat-structuring/contract";
import type { AgreedProposal } from "@reintersect/chat-structuring/status";
import { describe, expect, it } from "@effect/vitest";
import { actOver, DEFAULT_STATUS_SET, deriveWaitingOn } from "@reintersect/chat-structuring/status";
import { Array, Option } from "effect";
import { inferStatus, settledVerdict } from "#circleChat/cards/inference";
import { BASE_MS, chatMessage, minutesAfter } from "#circleChat/testFixtures";

const proposal = chatMessage({
  id: "m-1",
  authorId: "maya",
  text: "let's ship the pricing page on friday",
  createdAt: minutesAfter(0),
});
const yes = chatMessage({
  id: "m-2",
  authorId: "kai",
  text: "agreed, friday works",
  replyToId: "m-1",
  createdAt: minutesAfter(1),
});
const thanks = chatMessage({
  id: "m-3",
  authorId: "ada",
  text: "great, thanks all",
  createdAt: minutesAfter(30),
});

describe("settledVerdict", () => {
  const microAgreement = [
    chatMessage({
      id: "m-6",
      authorId: "ada",
      text: "the release notes draft is in the doc now",
      createdAt: minutesAfter(50),
    }),
    chatMessage({ id: "m-7", authorId: "kai", text: "perfect", createdAt: minutesAfter(51) }),
  ];
  const messages = Array.appendAll(Array.make(proposal, yes, thanks), microAgreement);
  const acted = actOver(messages);
  const discussing = {
    phase: "discussing" as const,
    phaseSource: "machine" as const,
    phaseChangedAtMs: BASE_MS,
    agreedMessageId: null,
    agreedAtMs: null,
  };
  const shipFriday: SettledProposal = {
    proposalId: "m-1",
    kind: "plan",
    commits: true,
    acceptanceIds: ["m-2"],
    objectionIds: [],
    statement: "Ship the pricing page on Friday",
  };
  const draftUp: SettledProposal = {
    proposalId: "m-6",
    kind: "status_update",
    commits: false,
    acceptanceIds: ["m-7"],
    objectionIds: [],
    statement: "The release notes draft is in the doc",
  };
  const verdictFor = (...proposals: ReadonlyArray<SettledProposal>) =>
    settledVerdict({
      acted,
      state: discussing,
      cleared: Option.none(),
      output: Option.some({ proposals }),
    });
  const anchoredBy = (...proposals: ReadonlyArray<SettledProposal>) =>
    Option.map(verdictFor(...proposals).agreement, ({ candidate }) => candidate.proposalId);

  it("anchors the newest proposal the answer names that passes the code gate", () => {
    expect(anchoredBy(shipFriday)).toEqual(Option.some("m-1"));
    expect(anchoredBy(shipFriday, draftUp)).toEqual(Option.some("m-1"));
    expect(anchoredBy(shipFriday, { ...draftUp, kind: "plan", commits: true })).toEqual(
      Option.some("m-6"),
    );
  });

  it("anchors nothing, and keeps the answer as the verdict, when no named proposal passes", () => {
    expect(verdictFor(draftUp)).toEqual({
      verdict: Option.some({ proposals: [draftUp] }),
      agreement: Option.none(),
    });
    expect(verdictFor({ ...shipFriday, kind: "principle" }).agreement).toEqual(Option.none());
    expect(verdictFor({ ...shipFriday, commits: false }).agreement).toEqual(Option.none());
    expect(verdictFor({ ...shipFriday, acceptanceIds: [] }).agreement).toEqual(Option.none());
    expect(verdictFor().agreement).toEqual(Option.none());
    expect(
      settledVerdict({ acted, state: discussing, cleared: Option.none(), output: Option.none() }),
    ).toEqual({ verdict: Option.none(), agreement: Option.none() });
  });

  it("records nothing once an objection follows the last acceptance, but not for one before it", () => {
    expect(anchoredBy({ ...shipFriday, objectionIds: ["m-3"] })).toEqual(Option.none());
    expect(
      anchoredBy({ ...shipFriday, acceptanceIds: ["m-2", "m-7"], objectionIds: ["m-3"] }),
    ).toEqual(Option.some("m-1"));
  });
});

describe("inferStatus", () => {
  const ask = chatMessage({
    id: "q-1",
    authorId: "maya",
    text: "@Kai can you send the copy?",
    mentions: ["kai"],
    createdAt: minutesAfter(5),
  });
  const waiting = {
    acted: actOver([proposal, yes, ask]),
    waitingOn: ["kai"],
    evidence: [{ personId: "kai", messageIds: ["q-1"] as const }],
    roomAsks: [],
  };
  const noWaiting = { acted: actOver([proposal, yes]), waitingOn: [], evidence: [], roomAsks: [] };
  const base = {
    statusSet: DEFAULT_STATUS_SET,
    agreement: Option.none(),
    keptAgreedAtMs: Option.none(),
    carried: [],
    carriedRoom: "none" as const,
  };
  const confirmed = Option.some<AgreedProposal>({
    candidate: {
      proposalId: "m-1",
      proposerId: "maya",
      implied: false,
      supporters: ["kai"],
      evidenceMessageIds: ["m-1", "m-2"],
      reactionSupporters: [],
      disputed: false,
    },
    proposal: {
      proposalId: "m-1",
      kind: "plan",
      commits: true,
      acceptanceIds: ["m-2"],
      objectionIds: [],
      statement: "Ship on Friday",
    },
    reachedAtMs: Date.parse(yes.createdAt),
  });
  const status = (output: Partial<StatusOutput>) =>
    Option.some<StatusOutput>({
      statusId: "discussing",
      waitingOn: [],
      waitingOnRoom: false,
      evidenceMessageIds: [],
      confidence: 0.8,
      ...output,
    });

  it("waits on the people the rules or the model name", () => {
    expect(
      inferStatus({
        ...base,
        waiting,
        status: status({ statusId: "waiting", waitingOn: ["ada"], evidenceMessageIds: [ask.id] }),
      }),
    ).toMatchObject(
      Option.some({ phase: "waiting", waitingOn: ["kai", "ada"], evidenceMessageIds: ["q-1"] }),
    );
  });

  it("only calls it agreed when the settled task confirmed it or an agreement holds", () => {
    expect(
      Option.map(
        inferStatus({ ...base, waiting: noWaiting, status: status({ statusId: "agreed" }) }),
        ({ phase }) => phase,
      ),
    ).toEqual(Option.some("discussing"));
    expect(
      inferStatus({ ...base, waiting: noWaiting, status: Option.none(), agreement: confirmed }),
    ).toMatchObject(
      Option.some({ phase: "agreed", evidenceMessageIds: ["m-1", "m-2"], confidence: 1 }),
    );
    expect(
      Option.map(
        inferStatus({
          ...base,
          waiting,
          status: status({}),
          keptAgreedAtMs: Option.some(BASE_MS + 10 * 60_000),
        }),
        ({ phase }) => phase,
      ),
    ).toEqual(Option.some("agreed"));
  });

  it("waits on a person asked after the agreement instead of showing Agreed", () => {
    expect(
      inferStatus({
        ...base,
        waiting,
        status: status({ statusId: "agreed" }),
        keptAgreedAtMs: Option.some(Date.parse(minutesAfter(1))),
      }),
    ).toMatchObject(
      Option.some({ phase: "waiting", waitingOn: ["kai"], evidenceMessageIds: ["q-1"] }),
    );
    expect(
      inferStatus({ ...base, waiting, status: Option.none(), agreement: confirmed }),
    ).toMatchObject(
      Option.some({ phase: "waiting", waitingOn: ["kai"], evidenceMessageIds: ["q-1"] }),
    );
  });

  it("waits on a person the status task cites after the agreement, though the rules miss it", () => {
    const lastLook = chatMessage({
      id: "q-2",
      authorId: "maya",
      text: "@Ada one last look? then I'll schedule it",
      mentions: ["ada"],
      createdAt: minutesAfter(5),
    });
    const missed = {
      acted: actOver([proposal, yes, lastLook]),
      waitingOn: [],
      evidence: [],
      roomAsks: [],
    };
    const waitingOnAda = status({
      statusId: "waiting",
      waitingOn: ["ada"],
      evidenceMessageIds: ["q-2"],
    });

    expect(
      inferStatus({ ...base, waiting: missed, status: waitingOnAda, agreement: confirmed }),
    ).toMatchObject(
      Option.some({ phase: "waiting", waitingOn: ["ada"], evidenceMessageIds: ["q-2"] }),
    );
    expect(
      Option.map(
        inferStatus({
          ...base,
          waiting: missed,
          status: waitingOnAda,
          keptAgreedAtMs: Option.some(Date.parse(minutesAfter(6))),
        }),
        ({ phase }) => phase,
      ),
    ).toEqual(Option.some("agreed"));
  });

  it("keeps Agreed when the ask rides on the message that completed the agreement", () => {
    expect(
      Option.map(
        inferStatus({
          ...base,
          waiting: {
            acted: actOver([proposal, yes]),
            waitingOn: ["theo"],
            evidence: [{ personId: "theo", messageIds: ["m-2"] as const }],
            roomAsks: [],
          },
          status: Option.none(),
          agreement: confirmed,
        }),
        ({ phase }) => phase,
      ),
    ).toEqual(Option.some("agreed"));
  });

  it("carries Waiting on forward and says nothing new when the status task has no answer", () => {
    expect(
      inferStatus({ ...base, waiting: noWaiting, status: Option.none(), carried: ["ada"] }),
    ).toMatchObject(Option.some({ phase: "waiting", waitingOn: ["ada"] }));
    expect(
      inferStatus({ ...base, waiting, status: Option.none(), carried: ["ada"] }),
    ).toMatchObject(Option.some({ phase: "waiting", waitingOn: ["kai", "ada"] }));
    expect(inferStatus({ ...base, waiting: noWaiting, status: Option.none() })).toEqual(
      Option.none(),
    );
  });

  it("ignores carried people once the status task answers", () => {
    expect(
      inferStatus({ ...base, waiting: noWaiting, status: status({}), carried: ["ada"] }),
    ).toMatchObject(Option.some({ phase: "discussing", waitingOn: [] }));
  });

  describe("a question to the room", () => {
    const roomAsk = chatMessage({
      id: "r-1",
      authorId: "maya",
      text: "anyone know how to fix this?",
      createdAt: minutesAfter(5),
    });
    const plainAsk = chatMessage({
      id: "r-2",
      authorId: "maya",
      text: "how do I get the build green again?",
      createdAt: minutesAfter(6),
    });
    const roomOver = (messages: ReadonlyArray<ChatMessage>) => {
      const acted = actOver(messages);

      return { ...deriveWaitingOn(acted), acted };
    };

    it("waits for an answer from the room on a cued question nobody has answered", () => {
      expect(
        inferStatus({ ...base, waiting: roomOver([proposal, roomAsk]), status: status({}) }),
      ).toMatchObject(
        Option.some({
          phase: "waiting",
          waitingOn: [],
          waitingOnRoom: true,
          evidenceMessageIds: ["r-1"],
        }),
      );
    });

    it("puts a named person ahead of the room", () => {
      expect(
        inferStatus({
          ...base,
          waiting: {
            ...roomOver([proposal, roomAsk]),
            waitingOn: ["kai"],
            evidence: waiting.evidence,
          },
          status: status({}),
        }),
      ).toMatchObject(Option.some({ phase: "waiting", waitingOn: ["kai"], waitingOnRoom: false }));
    });

    it("takes the status task's room wait only on an open question to nobody", () => {
      const roomWait = (evidenceMessageIds: ReadonlyArray<string>) =>
        inferStatus({
          ...base,
          waiting: roomOver([proposal, plainAsk]),
          status: status({ statusId: "waiting", waitingOnRoom: true, evidenceMessageIds }),
        });

      expect(roomWait(["r-2"])).toMatchObject(
        Option.some({ phase: "waiting", waitingOnRoom: true, evidenceMessageIds: ["r-2"] }),
      );
      expect(roomWait(["m-1"])).toMatchObject(Option.some({ phase: "discussing" }));
      expect(
        inferStatus({ ...base, waiting: roomOver([proposal, plainAsk]), status: status({}) }),
      ).toMatchObject(Option.some({ phase: "discussing", waitingOnRoom: false }));
    });

    it("carries a room wait while the status task has no answer, and clears it once answered", () => {
      const answer = chatMessage({
        id: "r-3",
        authorId: "kai",
        text: "the runner is out of memory",
        createdAt: minutesAfter(7),
      });

      expect(
        inferStatus({
          ...base,
          waiting: roomOver([proposal, plainAsk]),
          status: Option.none(),
          carriedRoom: "held",
        }),
      ).toMatchObject(Option.some({ phase: "waiting", waitingOnRoom: true }));
      expect(
        inferStatus({
          ...base,
          waiting: roomOver([proposal, plainAsk, answer]),
          status: Option.none(),
          carriedRoom: "held",
        }),
      ).toMatchObject(Option.some({ phase: "discussing", waitingOnRoom: false }));
      expect(
        inferStatus({ ...base, waiting: roomOver([proposal, plainAsk]), status: Option.none() }),
      ).toEqual(Option.none());
    });

    it("stops carrying a room wait once someone else has been heard, though an ask is still open", () => {
      expect(
        inferStatus({
          ...base,
          waiting: roomOver([proposal, plainAsk]),
          status: Option.none(),
          carriedRoom: "heard",
        }),
      ).toMatchObject(Option.some({ phase: "discussing", waitingOn: [], waitingOnRoom: false }));
    });

    it("waits for an answer to a room question asked after the agreement", () => {
      expect(
        inferStatus({
          ...base,
          waiting: roomOver([proposal, yes, roomAsk]),
          status: status({ statusId: "agreed" }),
          keptAgreedAtMs: Option.some(Date.parse(minutesAfter(1))),
        }),
      ).toMatchObject(Option.some({ phase: "waiting", waitingOn: [], waitingOnRoom: true }));
      expect(
        inferStatus({
          ...base,
          waiting: roomOver([proposal, yes, roomAsk]),
          status: status({ statusId: "agreed" }),
          keptAgreedAtMs: Option.some(Date.parse(minutesAfter(6))),
        }),
      ).toMatchObject(Option.some({ phase: "agreed" }));
    });
  });

  it("keeps a circle status pinned to the inferred phase", () => {
    const statusSet: StatusSet = {
      statuses: Array.append(
        Array.map(DEFAULT_STATUS_SET.statuses, (entry): StatusSet["statuses"][number] => entry),
        { id: "status-review", label: "In review", phase: "waiting" },
      ),
    };

    expect(
      Option.flatMap(
        inferStatus({
          ...base,
          waiting,
          statusSet,
          status: status({
            statusId: "status-review",
            waitingOn: ["kai"],
            evidenceMessageIds: ["q-1"],
          }),
        }),
        ({ circleStatusId }) => circleStatusId,
      ),
    ).toEqual(Option.some("status-review"));
  });
});
