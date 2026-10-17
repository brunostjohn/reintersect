/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { dmWaitingStatus, waitingEvidenceId } from "./waitingChip";

jest.mock("ics", () => ({ createEvent: jest.fn() }));
jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("@/components/chat/model/jestMocks").effectSchemaMock(),
);
jest.mock("@reintersect/tiptap/isomorphic", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapIsomorphicMock(),
);
jest.mock("@reintersect/tiptap/isomorphic/validators", () =>
  jest.requireActual("@/components/chat/model/jestMocks").tiptapValidatorsMock(),
);

const VIEWER = "member-me";

const PARTNER = "member-alex";

const partner = {
  id: PARTNER,
  user: { firstName: "Alex", lastName: "Morgan", image: null, imageTransformedAt: null },
};

const evidence = {
  id: "dm-2",
  content: {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "text", text: "Can you send the list?" }] }],
  },
  createdAt: 1_760_000_000_000,
  fromMemberId: PARTNER,
  fromMember: partner,
};

const state = (waitingOnMemberIds: string[]) => ({
  waitingOnMemberIds,
  waitingEvidenceMessageIds: ["dm-1", "dm-2"],
  waitingSince: 1_760_000_060_000,
  updatedAt: 1_760_000_120_000,
});

const statusFor = (waitingOnMemberIds: string[]) =>
  dmWaitingStatus({
    state: state(waitingOnMemberIds),
    partner,
    evidence,
    viewerId: VIEWER,
    partnerId: PARTNER,
  });

describe("waitingEvidenceId", () => {
  it("takes the newest evidence message", () => {
    expect(waitingEvidenceId(state([VIEWER]))).toBe("dm-2");
    expect(
      waitingEvidenceId({ ...state([VIEWER]), waitingEvidenceMessageIds: [] }),
    ).toBeUndefined();
    expect(waitingEvidenceId(undefined)).toBeUndefined();
  });
});

describe("dmWaitingStatus", () => {
  it("shows nothing when nobody owes a reply", () => {
    expect(statusFor([])).toBeNull();
    expect(statusFor(["member-someone-else"])).toBeNull();
    expect(
      dmWaitingStatus({
        state: undefined,
        partner,
        evidence: undefined,
        viewerId: VIEWER,
        partnerId: PARTNER,
      }),
    ).toBeNull();
  });

  it("waits on the viewer with the message behind it", () => {
    const status = statusFor([VIEWER]);

    expect(status).toMatchObject({
      phase: "waiting",
      label: null,
      setBy: { kind: "machine" },
      changedAt: 1_760_000_060_000,
      why: { messageId: "dm-2", snippet: "Can you send the list?", at: 1_760_000_000_000 },
    });
    expect(status?.waitingOn.map(({ isViewer }) => isViewer)).toEqual([true]);
    expect(status?.why?.author).toMatchObject({ shortName: "Alex", isViewer: false });
  });

  it("waits on the other person by their first name", () => {
    const status = statusFor([PARTNER]);

    expect(status?.label).toBeNull();
    expect(status?.waitingOn).toEqual([
      expect.objectContaining({ actorId: PARTNER, shortName: "Alex", isViewer: false }),
    ]);
  });

  it("names both people in one label", () => {
    const status = statusFor([PARTNER, VIEWER]);

    expect(status?.label).toBe("Waiting on you both");
    expect(status?.waitingOn.map(({ isViewer }) => isViewer)).toEqual([true, false]);
  });

  it("leaves the why out until the evidence message is the current one", () => {
    const stale = dmWaitingStatus({
      state: state([VIEWER]),
      partner,
      evidence: { ...evidence, id: "dm-1" },
      viewerId: VIEWER,
      partnerId: PARTNER,
    });

    expect(stale?.why).toBeNull();
  });

  it("falls back to the last update when the waiting time is missing", () => {
    const status = dmWaitingStatus({
      state: { ...state([VIEWER]), waitingSince: null },
      partner,
      evidence: undefined,
      viewerId: VIEWER,
      partnerId: PARTNER,
    });

    expect(status).toMatchObject({ changedAt: 1_760_000_120_000, why: null });
  });
});
