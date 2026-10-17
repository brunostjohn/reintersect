/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { isMoveTarget, moveCirclesStatus } from "./moveTargets";

jest.mock("@reintersect/database/circleChat", () =>
  jest.requireActual("../../../../../packages/database/src/circleChat/connected"),
);

describe("isMoveTarget", () => {
  it("takes a chat circle with no connection", () => {
    expect(isMoveTarget({ kind: "chat", connectPeer: undefined })).toBe(true);
  });

  it("skips a circle that still holds conversations only", () => {
    expect(isMoveTarget({ kind: "posts", connectPeer: undefined })).toBe(false);
  });
});

describe("moveCirclesStatus", () => {
  it("is ready as soon as a chat circle the two share is known", () => {
    expect(moveCirclesStatus({ targets: 2, failed: false, complete: false })).toBe("ready");
    expect(moveCirclesStatus({ targets: 1, failed: true, complete: false })).toBe("ready");
  });

  it("reports a failed load before an empty one", () => {
    expect(moveCirclesStatus({ targets: 0, failed: true, complete: true })).toBe("error");
  });

  it("is empty only once the server has answered", () => {
    expect(moveCirclesStatus({ targets: 0, failed: false, complete: true })).toBe("empty");
    expect(moveCirclesStatus({ targets: 0, failed: false, complete: false })).toBe("loading");
  });
});
