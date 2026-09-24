import { describe, expect, it } from "@effect/vitest";
import { Schema } from "effect";
import {
  LinearReferenceTarget,
  parseLinearCycleReferenceUrl,
  parseLinearProjectReferenceUrl,
  parseLinearTargetUrl,
} from "./linear";

describe("Linear external reference recognition", () => {
  it.each([
    [
      "https://linear.app/acme/project/memory-extras-f66c7ae332ee",
      {
        kind: "project",
        id: "f66c7ae332ee",
        identifier: "memory-extras-f66c7ae332ee",
        url: "https://linear.app/acme/project/memory-extras-f66c7ae332ee",
      },
    ],
    [
      "https://linear.app/acme/project/memory-extras-f66c7ae332ee/overview?tab=1",
      {
        kind: "project",
        id: "f66c7ae332ee",
        identifier: "memory-extras-f66c7ae332ee",
        url: "https://linear.app/acme/project/memory-extras-f66c7ae332ee/overview",
      },
    ],
    [
      "https://linear.app/acme/project/f66c7ae332ee",
      {
        kind: "project",
        id: "f66c7ae332ee",
        identifier: "f66c7ae332ee",
        url: "https://linear.app/acme/project/f66c7ae332ee",
      },
    ],
    [
      "https://linear.app/acme/team/ENG/cycle/12",
      {
        kind: "cycle",
        id: "ENG-12",
        identifier: "ENG-12",
        url: "https://linear.app/acme/team/ENG/cycle/12",
      },
    ],
    [
      "https://linear.app/acme/team/eng/cycle/12?utm=slack",
      {
        kind: "cycle",
        id: "ENG-12",
        identifier: "ENG-12",
        url: "https://linear.app/acme/team/eng/cycle/12",
      },
    ],
  ])("parses %s", (value, expected) => {
    const parsed = parseLinearTargetUrl(value);

    expect(parsed).toStrictEqual({ provider: "linear", ...expected });
    expect(Schema.is(LinearReferenceTarget)(parsed)).toBe(true);
  });

  it("keeps an issue URL on the issue kind so stored targets without a kind still decode", () => {
    const parsed = parseLinearTargetUrl("https://linear.app/acme/issue/ABC-123/title?utm=1");

    expect(parsed).toStrictEqual({
      provider: "linear",
      identifier: "ABC-123",
      url: "https://linear.app/acme/issue/ABC-123/title",
    });
    expect(Schema.is(LinearReferenceTarget)(parsed)).toBe(true);
    expect(Schema.is(LinearReferenceTarget)({ provider: "linear", identifier: "ABC-123" })).toBe(
      true,
    );
    expect(
      Schema.is(LinearReferenceTarget)({
        provider: "linear",
        kind: "issue",
        identifier: "ABC-123",
      }),
    ).toBe(true);
  });

  it.each([
    "https://linear.app/acme/project/",
    "https://linear.app/acme/project/memory-extras-",
    "https://linear.app/acme/project/memory-extras-f66c7ae332ee/overview/extra",
    "https://linear.app.evil/acme/project/memory-extras-f66c7ae332ee",
    "https://linear.app:443/acme/project/memory-extras-f66c7ae332ee",
    "https://user@linear.app/acme/project/memory-extras-f66c7ae332ee",
    "https://linear.app/acme/cycle/12",
    "https://linear.app/acme/team/ENG/cycle/0",
    "https://linear.app/acme/team/ENG/cycle/active",
    "https://linear.app/acme/settings",
  ])("does not recognize unsafe or unsupported URL %s", (value) => {
    expect(parseLinearProjectReferenceUrl(value)).toBeUndefined();
    expect(parseLinearCycleReferenceUrl(value)).toBeUndefined();
  });

  it("rejects a target whose URL and identity disagree", () => {
    const project = parseLinearProjectReferenceUrl(
      "https://linear.app/acme/project/memory-extras-f66c7ae332ee",
    );
    const cycle = parseLinearCycleReferenceUrl("https://linear.app/acme/team/ENG/cycle/12");

    expect(project).toBeDefined();
    expect(cycle).toBeDefined();
    expect(Schema.is(LinearReferenceTarget)({ ...project, id: "aaaaaaaaaaaa" })).toBe(false);
    expect(Schema.is(LinearReferenceTarget)({ ...project, identifier: "memory-extras" })).toBe(
      false,
    );
    expect(Schema.is(LinearReferenceTarget)({ ...cycle, id: "ENG-13" })).toBe(false);
    expect(
      Schema.is(LinearReferenceTarget)({
        ...cycle,
        url: "https://linear.app/acme/team/ENG/cycle/13",
      }),
    ).toBe(false);
  });
});
