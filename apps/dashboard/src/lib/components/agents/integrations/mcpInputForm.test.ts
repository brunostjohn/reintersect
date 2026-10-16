import { m } from "@reintersect/copy/messages";
import { Either, Option } from "effect";
import { describe, expect, it } from "vitest";
import { inputAnswersOf, inputSectionsOf, serverInputIssuesOf } from "./mcpInputForm";
import { storyInputRequest } from "./storyFixtures";

describe("inputSectionsOf", () => {
  it("builds a form for each request from its schema", () => {
    const sections = Option.getOrThrow(inputSectionsOf(storyInputRequest()));

    expect(sections.map(({ key, message }) => ({ key, message }))).toEqual([
      { key: "details", message: "Which project should the issue go in, and how urgent is it?" },
    ]);
    expect(sections[0]?.form.fields.map(({ key, kind }) => [key, kind])).toEqual([
      ["project", "choice"],
      ["title", "text"],
      ["urgent", "boolean"],
    ]);
  });

  it("refuses a request that asks for a secret", () => {
    const request = storyInputRequest({
      requests: [
        {
          key: "login",
          method: "elicitation/create",
          mode: "form",
          requestedSchema: { type: "object", properties: { password: { type: "string" } } },
        },
      ],
    });

    expect(inputSectionsOf(request)).toEqual(Option.none());
  });

  it("refuses a request whose required fields this form can't show", () => {
    const request = storyInputRequest({
      requests: [
        {
          key: "tags",
          method: "elicitation/create",
          mode: "form",
          requestedSchema: {
            type: "object",
            properties: { tags: { type: "array", items: { type: "string" } } },
            required: ["tags"],
          },
        },
      ],
    });

    expect(inputSectionsOf(request)).toEqual(Option.none());
  });
});

describe("inputAnswersOf", () => {
  const sections = Option.getOrThrow(inputSectionsOf(storyInputRequest()));

  it("turns filled fields into answers per request", () => {
    expect(
      inputAnswersOf(sections, {
        details: { project: '"web"', title: " Fix login ", urgent: true },
      }),
    ).toEqual(Either.right({ details: { project: "web", title: "Fix login", urgent: true } }));
  });

  it("points at required fields left empty", () => {
    expect(inputAnswersOf(sections, { details: { title: "" } })).toEqual(
      Either.left({
        details: {
          project: m.integration_blocks_props_required(),
          title: m.integration_blocks_props_required(),
        },
      }),
    );
  });
});

describe("serverInputIssuesOf", () => {
  it("maps the server's field problems onto the form", () => {
    expect(
      serverInputIssuesOf({
        _tag: "AgentToolInputInvalidError",
        requestId: "input-1",
        issues: [
          { key: "details", field: "project", problem: "choice" },
          { key: "details", field: "title", problem: "missing" },
          { key: "other", field: "", problem: "unexpected" },
        ],
      }),
    ).toEqual(
      Option.some({
        details: {
          project: m.agent_approvals_input_field_invalid(),
          title: m.integration_blocks_props_required(),
        },
      }),
    );
  });

  it("ignores other failures", () => {
    expect(serverInputIssuesOf({ _tag: "AgentToolInputNotFoundError" })).toEqual(Option.none());
  });
});
