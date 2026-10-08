/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { hasLegacyReply } from "./transcriptUpgrade";

it("asks for an upgrade only when a root reply still uses the legacy schema", () => {
  expect(hasLegacyReply([{ assistantMessage: { schemaVersion: 1 } }])).toBe(true);
  expect(hasLegacyReply([{ assistantMessage: { schemaVersion: 2 } }])).toBe(false);
  expect(hasLegacyReply([{ parentId: "event-1", assistantMessage: { schemaVersion: 1 } }])).toBe(
    false,
  );
  expect(hasLegacyReply([])).toBe(false);
});
