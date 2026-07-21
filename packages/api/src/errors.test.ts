import { HttpApiSchema } from "@effect/platform";
import { Data, Equal, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  makeReintersectApiErrorPath,
  makeReintersectApiValidationIssue,
  ReintersectApiError,
  ReintersectApiUnsafeLinkError,
} from "./errors";

describe("Reintersect API errors", () => {
  it("round-trips a direct semantic error through the total union", () => {
    const error = new ReintersectApiUnsafeLinkError({
      href: "javascript:alert(1)",
      message: "The link is unsafe.",
      path: makeReintersectApiErrorPath(["content", 0, "marks", 0]),
    });
    const decoded = Schema.decodeUnknownSync(ReintersectApiError)(
      Schema.encodeSync(ReintersectApiError)(error),
    );

    expect(Equal.equals(decoded, error)).toBe(true);
    expect(HttpApiSchema.getStatusError(ReintersectApiUnsafeLinkError)).toBe(422);
  });

  it("creates Effect-equality-aware validation paths", () => {
    const first = makeReintersectApiValidationIssue("Invalid value", ["payload", 1]);
    const second = Data.struct({
      message: "Invalid value",
      path: makeReintersectApiErrorPath(["payload", 1]),
    });

    expect(Equal.equals(first, second)).toBe(true);
    expect(JSON.stringify(ReintersectApiError.ast)).not.toContain("UnknownKeyword");
  });
});
