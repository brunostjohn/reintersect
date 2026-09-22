import { JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { CODING_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { CodingToolkit } from "./tools";

interface ToolJsonSchema {
  readonly required?: ReadonlyArray<string>;
  readonly properties: Record<string, { readonly description?: string } | undefined>;
}

const toolJsonSchema = (schema: Schema.Schema.AnyNoContext) =>
  JSONSchema.make(schema) as unknown as ToolJsonSchema;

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
    expect(Schema.is(CodingToolkit.tools.GitStatus.parametersSchema)({})).toBe(true);
    expect(Schema.is(CodingToolkit.tools.OpenRepository.parametersSchema)({})).toBe(false);
  });

  it("drops repositoryId from every file tool while OpenRepository still requires it", () => {
    const fileTools = [
      CodingToolkit.tools.ReadFile,
      CodingToolkit.tools.ListFiles,
      CodingToolkit.tools.SearchFiles,
      CodingToolkit.tools.CreateFile,
      CodingToolkit.tools.EditFile,
      CodingToolkit.tools.DeleteFile,
      CodingToolkit.tools.PublishFiles,
    ];

    for (const tool of fileTools) {
      expect(toolJsonSchema(tool.parametersSchema).properties.repositoryId).toBeUndefined();
    }
    expect(toolJsonSchema(CodingToolkit.tools.OpenRepository.parametersSchema).required).toContain(
      "repositoryId",
    );
  });

  it("points the model at absolute sandbox paths and an explicit working directory", () => {
    const read = toolJsonSchema(CodingToolkit.tools.ReadFile.parametersSchema);
    const run = toolJsonSchema(CodingToolkit.tools.RunCode.parametersSchema);
    const list = toolJsonSchema(CodingToolkit.tools.ListFiles.parametersSchema);
    const search = toolJsonSchema(CodingToolkit.tools.SearchFiles.parametersSchema);

    expect(read.properties.path?.description).toMatch(/^Absolute sandbox path/);
    expect(run.properties.cwd).toBeDefined();
    expect(list.properties.path?.description).toMatch(/^Absolute sandbox path/);
    expect(list.properties.path?.description).toMatch(/Omit to list the base directory\.$/);
    expect(search.properties.path?.description).toMatch(/^Absolute sandbox path/);
    expect(search.properties.path?.description).toMatch(/Omit to search the base directory\.$/);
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

describe("task tool contract", () => {
  it("bounds the wait and the number of task ids", () => {
    const awaitTasks = CodingToolkit.tools.AwaitTasks.parametersSchema;
    const ids = (count: number) => Array.from({ length: count }, (_, index) => `task-${index}`);

    expect(Schema.is(awaitTasks)({})).toBe(true);
    expect(Schema.is(awaitTasks)({ taskIds: ids(50) })).toBe(true);
    expect(Schema.is(awaitTasks)({ taskIds: ids(51) })).toBe(false);
    expect(Schema.is(awaitTasks)({ taskIds: [""] })).toBe(false);
    expect(Schema.is(awaitTasks)({ waitMilliseconds: 250 })).toBe(true);
    expect(Schema.is(awaitTasks)({ waitMilliseconds: 600_000 })).toBe(true);
    expect(Schema.is(awaitTasks)({ waitMilliseconds: 249 })).toBe(false);
    expect(Schema.is(awaitTasks)({ waitMilliseconds: 600_001 })).toBe(false);
    expect(Schema.is(awaitTasks)({ waitMilliseconds: 1000.5 })).toBe(false);
  });

  it("lets CheckTasks run without arguments and rejects a wait", () => {
    const checkTasks = CodingToolkit.tools.CheckTasks.parametersSchema;

    expect(Schema.is(checkTasks)({})).toBe(true);
    expect(Schema.is(checkTasks)({ taskIds: ["task-1"] })).toBe(true);
    expect(toolJsonSchema(checkTasks).properties.waitMilliseconds).toBeUndefined();
  });

  it("describes the task ids and the wait bound for the model", () => {
    const schema = toolJsonSchema(CodingToolkit.tools.AwaitTasks.parametersSchema);

    expect(schema.properties.taskIds?.description).toMatch(/^Task ids from OpenRepository/);
    expect(schema.properties.waitMilliseconds?.description).toMatch(/250 to 600000/);
  });
});

describe("PublishFiles contract", () => {
  it("tells the model that the sandbox is not a repository and which paths to publish", () => {
    const schema = toolJsonSchema(CodingToolkit.tools.PublishFiles.parametersSchema);

    expect(schema.required).toContain("paths");
    expect(schema.properties.repositoryId).toBeUndefined();
    expect(schema.properties.paths?.description).toMatch(/\/reintersect\/sandbox/);
  });
});

describe("command tool contract", () => {
  it("bounds the RunCommand wait and names its default", () => {
    const runCommand = CodingToolkit.tools.RunCommand.parametersSchema;
    const command = { command: "pnpm build", interactive: false };

    expect(Schema.is(runCommand)(command)).toBe(true);
    expect(Schema.is(runCommand)({ ...command, waitMilliseconds: 250 })).toBe(true);
    expect(Schema.is(runCommand)({ ...command, waitMilliseconds: 600_000 })).toBe(true);
    expect(Schema.is(runCommand)({ ...command, waitMilliseconds: 249 })).toBe(false);
    expect(Schema.is(runCommand)({ ...command, waitMilliseconds: 600_001 })).toBe(false);
    expect(Schema.is(runCommand)({ ...command, waitMilliseconds: 1000.5 })).toBe(false);

    const schema = toolJsonSchema(runCommand);
    expect(schema.properties.waitMilliseconds?.description).toMatch(/250 to 600000, default 60000/);
    expect(schema.properties.waitMilliseconds?.description).toMatch(
      /keeps running in the background/,
    );
  });

  it("no longer exposes a tool for waiting on one command", () => {
    expect(Object.keys(CodingToolkit.tools)).not.toContain("WaitCommand");
  });
});
