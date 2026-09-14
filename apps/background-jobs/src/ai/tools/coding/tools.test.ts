import { JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { CODING_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { CodingToolkit } from "./tools";

describe("CodingToolkit", () => {
  it("exposes exactly the tool names the dashboard renders", () => {
    expect([...CODING_TOOL_NAMES].sort()).toEqual(Object.keys(CodingToolkit.tools).sort());
  });

  it("accepts repository-free file operations while retaining required Git repository identity", () => {
    const inputs = {
      ReadFile: { path: "/tmp/input.png" },
      ListFiles: { path: "/tmp" },
      SearchFiles: { query: "needle", path: "/tmp" },
      CreateFile: { path: "/tmp/output.txt", content: "output" },
      EditFile: {
        path: "/tmp/output.txt",
        expectedHash: "hash",
        edits: [{ oldText: "old", newText: "new" }],
      },
      DeleteFile: { path: "/tmp/output.txt", expectedHash: "hash" },
      PublishFiles: { paths: ["/tmp/output.pdf"] },
    };
    expect(Schema.is(CodingToolkit.tools.ReadFile.parametersSchema)(inputs.ReadFile)).toBe(true);
    expect(Schema.is(CodingToolkit.tools.ListFiles.parametersSchema)(inputs.ListFiles)).toBe(true);
    expect(Schema.is(CodingToolkit.tools.SearchFiles.parametersSchema)(inputs.SearchFiles)).toBe(
      true,
    );
    expect(Schema.is(CodingToolkit.tools.CreateFile.parametersSchema)(inputs.CreateFile)).toBe(
      true,
    );
    expect(Schema.is(CodingToolkit.tools.EditFile.parametersSchema)(inputs.EditFile)).toBe(true);
    expect(Schema.is(CodingToolkit.tools.DeleteFile.parametersSchema)(inputs.DeleteFile)).toBe(
      true,
    );
    expect(Schema.is(CodingToolkit.tools.PublishFiles.parametersSchema)(inputs.PublishFiles)).toBe(
      true,
    );
    expect(Schema.is(CodingToolkit.tools.GitStatus.parametersSchema)({})).toBe(false);
  });
});

describe("OpenRepository cache contract", () => {
  it("accepts explicit bypass and omission while rejecting non-booleans", () => {
    const input = { repositoryId: "123", branchName: "reintersect/fix-command-streaming" };
    const schema = CodingToolkit.tools.OpenRepository.parametersSchema;
    expect(Schema.is(schema)(input)).toBe(true);
    expect(Schema.is(schema)({ ...input, bypassCache: true })).toBe(true);
    expect(Schema.is(schema)({ ...input, bypassCache: false })).toBe(true);
    expect(Schema.is(schema)({ ...input, bypassCache: "true" })).toBe(false);
  });
});

describe("PublishFiles contract", () => {
  it("tells the model that the sandbox is not a repository and which paths to publish", () => {
    const schema = JSONSchema.make(
      CodingToolkit.tools.PublishFiles.parametersSchema,
    ) as unknown as {
      required?: ReadonlyArray<string>;
      properties: Record<string, { description?: string }>;
    };

    expect(schema.required).toContain("paths");
    expect(schema.required).not.toContain("repositoryId");
    expect(schema.properties.repositoryId?.description).toMatch(/^Omit for sandbox files/);
    expect(schema.properties.repositoryId?.description).toContain("not a repository");
    expect(schema.properties.paths?.description).toContain("/reintersect/sandbox/");
  });
});
