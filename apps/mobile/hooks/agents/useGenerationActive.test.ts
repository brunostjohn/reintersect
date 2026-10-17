/// <reference types="jest" />

import { generationStaleAt } from "./useGenerationActive";

const STALE_MS = 30_000;

jest.mock("@reintersect/zero/mutations", () => ({
  GENERATION_REQUEST_STALE_MS: 30_000,
  isGenerationActive: jest.fn(),
}));

it("goes stale only for a requested generation that has no stream yet", () => {
  const requestedAt = 1_000_000;

  expect(generationStaleAt(undefined)).toBeNull();
  expect(generationStaleAt({ ongoingStreamId: null, generationRequestedAt: null })).toBeNull();
  expect(
    generationStaleAt({ ongoingStreamId: "stream", generationRequestedAt: requestedAt }),
  ).toBeNull();
  expect(generationStaleAt({ ongoingStreamId: null, generationRequestedAt: requestedAt })).toBe(
    requestedAt + STALE_MS,
  );
});
