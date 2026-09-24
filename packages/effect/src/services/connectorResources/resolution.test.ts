import type { ExternalReferenceError } from "#schema/externalReferences/index";
import { describe, expect, it } from "@effect/vitest";
import {
  ExternalReferenceDisconnected,
  ExternalReferenceInvalidTarget,
  ExternalReferenceNotFound,
  ExternalReferenceRateLimited,
  ExternalReferenceUnavailable,
  ExternalReferenceWorkspaceMismatch,
  LinearAccountRequired,
  LinearAccountWorkspaceMismatch,
} from "#schema/externalReferences/index";
import { type ConnectorResourceResolution, resolutionOfReferenceError } from "./resolution";

const message = "Provider detail that never reaches a row";

const TABLE: ReadonlyArray<
  readonly [typeof ExternalReferenceError.Type, ConnectorResourceResolution]
> = [
  [new ExternalReferenceNotFound({ message }), { _tag: "gone" }],
  [new ExternalReferenceDisconnected({ message }), { _tag: "unauthenticated" }],
  [new LinearAccountRequired({ message }), { _tag: "unauthenticated" }],
  [new LinearAccountWorkspaceMismatch({ message }), { _tag: "unauthenticated" }],
  [
    new ExternalReferenceRateLimited({ message, retryAt: 1_700_000_000_000 }),
    { _tag: "deferred", retryAt: 1_700_000_000_000 },
  ],
  [new ExternalReferenceInvalidTarget({ message }), { _tag: "failed" }],
  [new ExternalReferenceUnavailable({ message }), { _tag: "failed" }],
  [new ExternalReferenceWorkspaceMismatch({ message }), { _tag: "failed" }],
];

describe("resolutionOfReferenceError", () => {
  for (const [error, resolution] of TABLE) {
    it(`answers ${resolution._tag} for ${error._tag}`, () => {
      expect(resolutionOfReferenceError(error)).toStrictEqual(resolution);
    });
  }
});
