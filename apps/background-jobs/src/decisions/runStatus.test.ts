import { DecisionGenerationStatus } from "@reintersect/database/generatedClient";
import {
  ActiveDecisionRunStatusSchema,
  TerminalDecisionRunStatusSchema,
} from "@reintersect/decisions";
import { describe, expect, it } from "vitest";

describe("decision run status contract", () => {
  it("matches the Prisma enum values and progression order", () => {
    expect([
      ...ActiveDecisionRunStatusSchema.literals,
      ...TerminalDecisionRunStatusSchema.literals,
    ]).toEqual(Object.values(DecisionGenerationStatus));
  });
});
