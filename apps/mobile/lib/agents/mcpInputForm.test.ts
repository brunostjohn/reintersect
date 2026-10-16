import type { ConnectorExecuteInputRequest } from "@reintersect/database/agentTranscript";
import { Either, Option } from "effect";
import { initialInputValues, inputAnswersOf, serverInputIssuesOf } from "./mcpInputForm";
import { inputSectionsOf } from "./mcpInputSections";

const requestWith = (requestedSchema: Record<string, unknown>): ConnectorExecuteInputRequest => ({
  status: "input-requested",
  requestId: "request-1",
  connectorId: "connector-1",
  connectorName: "Linear",
  toolTitle: "Create issue",
  memberId: "member-1",
  requests: [
    { key: "issue", method: "elicitation/create", message: "Pick a team", requestedSchema },
  ],
  expiresAt: 1,
});

const SCHEMA = {
  type: "object",
  required: ["title", "team"],
  properties: {
    title: { type: "string", title: "Title" },
    body: { type: "string", maxLength: 4000 },
    estimate: { type: "integer", default: 2 },
    urgent: { type: "boolean", default: true },
    team: { type: "string", enum: ["design", "platform"] },
    stage: {
      oneOf: [
        { const: "todo", title: "To do" },
        { const: "done", title: "Done" },
      ],
    },
    note: { anyOf: [{ type: "string" }, { type: "null" }] },
  },
};

describe("inputSectionsOf", () => {
  it("builds native fields for every supported kind", () => {
    const [section] = Option.getOrThrow(inputSectionsOf(requestWith(SCHEMA)));

    expect(section?.message).toBe("Pick a team");
    expect(section?.fields.map(({ key, kind }) => [key, kind])).toEqual([
      ["title", "text"],
      ["body", "text"],
      ["estimate", "number"],
      ["urgent", "boolean"],
      ["team", "choice"],
      ["stage", "choice"],
      ["note", "text"],
    ]);
    expect(section?.fields[1]).toMatchObject({ multiline: true, required: false });
    expect(section?.fields[0]).toMatchObject({ label: "Title", required: true });
    expect(section?.fields[5]).toMatchObject({
      choices: [
        { id: '"todo"', label: "To do", value: "todo" },
        { id: '"done"', label: "Done", value: "done" },
      ],
    });
  });

  it("won't answer requests for secrets or required fields it can't show", () => {
    expect(
      Option.isNone(
        inputSectionsOf(
          requestWith({ type: "object", properties: { password: { type: "string" } } }),
        ),
      ),
    ).toBe(true);
    expect(
      Option.isNone(
        inputSectionsOf(
          requestWith({
            type: "object",
            required: ["tags"],
            properties: { tags: { type: "array", items: { type: "string" } } },
          }),
        ),
      ),
    ).toBe(true);
  });
});

describe("inputAnswersOf", () => {
  const sections = Option.getOrThrow(inputSectionsOf(requestWith(SCHEMA)));
  const initial = initialInputValues(sections);

  it("starts from the schema defaults", () => {
    expect(initial).toEqual({
      issue: { title: "", body: "", estimate: "2", urgent: true, note: "" },
    });
  });

  it("flags missing and malformed answers per field", () => {
    const answers = inputAnswersOf(sections, {
      issue: { ...initial.issue, estimate: "2.5" },
    });

    expect(Either.getLeft(answers)).toEqual(
      Option.some({
        issue: { title: "Fill this in", estimate: "Enter a number", team: "Fill this in" },
      }),
    );
  });

  it("returns typed answers for the request", () => {
    const answers = inputAnswersOf(sections, {
      issue: { ...initial.issue, title: "  Ship it ", team: '"platform"', stage: '"done"' },
    });

    expect(Either.getRight(answers)).toEqual(
      Option.some({
        issue: { title: "Ship it", estimate: 2, urgent: true, team: "platform", stage: "done" },
      }),
    );
  });
});

it("maps the server's invalid-answer issues back onto the fields", () => {
  expect(
    serverInputIssuesOf({
      _tag: "AgentToolInputInvalidError",
      requestId: "request-1",
      issues: [
        { key: "issue", field: "team", problem: "choice" },
        { key: "issue", field: "", problem: "unexpected" },
      ],
    }),
  ).toEqual(Option.some({ issue: { team: "This answer doesn't fit what was asked." } }));
});
