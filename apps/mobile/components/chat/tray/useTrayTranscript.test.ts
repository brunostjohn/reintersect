/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { transcriptPanelState } from "./useTrayTranscript";

jest.mock("@/lib/effect/api", () => ({ APIClient: {} }));
jest.mock("@/lib/effect/client", () => ({ ReintersectClientRuntime: {} }));

describe("transcriptPanelState", () => {
  it("loads until the transcript arrives and stops loading once it's ready", () => {
    expect(transcriptPanelState({ isError: false, status: undefined })).toBe("loading");
    expect(transcriptPanelState({ isError: false, status: "Pending" })).toBe("loading");
    expect(transcriptPanelState({ isError: false, status: "Ready" })).toBe("ready");
    expect(transcriptPanelState({ isError: true, status: undefined })).toBe("error");
  });
});
