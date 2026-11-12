import { Either, JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import { CODING_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { CodingToolkit } from "./tools";

interface ToolJsonSchema {
  readonly required?: ReadonlyArray<string>;
  readonly properties: Record<
    string,
    { readonly description?: string; readonly anyOf?: ReadonlyArray<unknown> } | undefined
  >;
}

const toolJsonSchema = (schema: Schema.Schema.AnyNoContext) =>
  JSONSchema.make(schema) as unknown as ToolJsonSchema;

const decodeParameters = (tool: { readonly parametersSchema: Schema.Schema.AnyNoContext }) =>
  Schema.decodeUnknownEither(tool.parametersSchema);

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

describe("OpenRepository new-branch contract", () => {
  it("describes independent repositories and repository-scoped PR tracking", () => {
    const { description } = CodingToolkit.tools.OpenRepository;

    expect(description).toContain(
      "One chat can work in multiple repositories, each with its own checkout, branch, and PR",
    );
    expect(description).toContain(
      "pass its repositoryId or workDir to Git and pull request tools when several are open",
    );
    expect(description).toContain("Starting a new branch affects only the selected repository");
    expect(description).toContain("chat tracks the current PR for each repository");
  });

  it("accepts an optional explicit new-branch request and rejects non-booleans", () => {
    const input = { repositoryId: "123", branchName: "reintersect/add-product-search" };
    const schema = CodingToolkit.tools.OpenRepository.parametersSchema;

    expect(Schema.is(schema)(input)).toBe(true);
    expect(Schema.is(schema)({ ...input, startNewBranch: true })).toBe(true);
    expect(Schema.is(schema)({ ...input, startNewBranch: false })).toBe(true);
    expect(Schema.is(schema)({ ...input, startNewBranch: "true" })).toBe(false);
    expect(toolJsonSchema(schema).properties.startNewBranch?.description).toContain(
      "Earlier pull requests stay open",
    );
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

describe("placeholder arguments", () => {
  it("accepts an empty taskIds list the handler resolves to every running task", () => {
    expect(Schema.is(CodingToolkit.tools.AwaitTasks.parametersSchema)({ taskIds: [] })).toBe(true);
    expect(Schema.is(CodingToolkit.tools.CheckTasks.parametersSchema)({ taskIds: [] })).toBe(true);
  });

  it("reads a placeholder snapshot ref or preview path on the navigation tools as absent", () => {
    const snapshot = decodeParameters(CodingToolkit.tools.BrowserSnapshot);
    const openPreview = decodeParameters(CodingToolkit.tools.BrowserOpenPreview);

    expect(snapshot({ ref: "none" })).toStrictEqual(Either.right({}));
    expect(snapshot({ ref: null })).toStrictEqual(Either.right({}));
    expect(snapshot({ ref: "   " })).toStrictEqual(Either.right({}));
    expect(snapshot({ ref: " e12 " })).toStrictEqual(Either.right({ ref: "e12" }));
    expect(openPreview({ previewId: "preview-1", path: "n/a" })).toStrictEqual(
      Either.right({ previewId: "preview-1", origin: "loopback" }),
    );
    expect(openPreview({ previewId: "preview-1", path: "/dashboard" })).toStrictEqual(
      Either.right({ previewId: "preview-1", path: "/dashboard", origin: "loopback" }),
    );
  });

  it("keeps the navigation bounds behind the placeholders", () => {
    const snapshot = decodeParameters(CodingToolkit.tools.BrowserSnapshot);
    const openPreview = decodeParameters(CodingToolkit.tools.BrowserOpenPreview);

    expect(Either.isLeft(snapshot({ ref: "e".repeat(65) }))).toBe(true);
    expect(Either.isLeft(snapshot({ depth: 51 }))).toBe(true);
    expect(Either.isLeft(openPreview({ previewId: "preview-1", path: "/".repeat(2049) }))).toBe(
      true,
    );
  });

  it("reads a placeholder wait text or prompt text on the input tools as absent", () => {
    const waitFor = decodeParameters(CodingToolkit.tools.BrowserWaitFor);
    const handleDialog = decodeParameters(CodingToolkit.tools.BrowserHandleDialog);

    expect(waitFor({ until: "time", text: "undefined", seconds: 2 })).toStrictEqual(
      Either.right({ until: "time", seconds: 2 }),
    );
    expect(waitFor({ until: "textVisible", text: " Saved " })).toStrictEqual(
      Either.right({ until: "textVisible", text: "Saved" }),
    );
    expect(handleDialog({ accept: true, promptText: "none" })).toStrictEqual(
      Either.right({ accept: true }),
    );
    expect(handleDialog({ accept: true, promptText: null })).toStrictEqual(
      Either.right({ accept: true }),
    );
  });

  it("keeps the input bounds and literals behind the placeholders", () => {
    const waitFor = decodeParameters(CodingToolkit.tools.BrowserWaitFor);
    const click = decodeParameters(CodingToolkit.tools.BrowserClick);

    expect(Either.isLeft(waitFor({ until: "time", text: "x".repeat(501) }))).toBe(true);
    expect(Either.isLeft(waitFor({ until: "whenever" }))).toBe(true);
    expect(Either.isLeft(click({ ref: "e1", element: "Save", button: "sideways" }))).toBe(true);
  });

  it("reads a placeholder ref, element, filter, or tab url on the inspect tools as absent", () => {
    const screenshot = decodeParameters(CodingToolkit.tools.BrowserScreenshot);
    const networkRequests = decodeParameters(CodingToolkit.tools.BrowserNetworkRequests);
    const evaluate = decodeParameters(CodingToolkit.tools.BrowserEvaluate);
    const tabs = decodeParameters(CodingToolkit.tools.BrowserTabs);

    expect(screenshot({ ref: "null", element: "", fullPage: true })).toStrictEqual(
      Either.right({ fullPage: true }),
    );
    expect(screenshot({ ref: " e7 ", element: " Save button " })).toStrictEqual(
      Either.right({ ref: "e7", element: "Save button" }),
    );
    expect(networkRequests({ filter: "n/a" })).toStrictEqual(Either.right({ static: false }));
    expect(evaluate({ function: "() => document.title", ref: null, element: "   " })).toStrictEqual(
      Either.right({ function: "() => document.title" }),
    );
    expect(tabs({ action: "new", url: "undefined" })).toStrictEqual(
      Either.right({ action: "new" }),
    );
  });

  it("keeps the inspect bounds and literals behind the placeholders", () => {
    const screenshot = decodeParameters(CodingToolkit.tools.BrowserScreenshot);
    const networkRequests = decodeParameters(CodingToolkit.tools.BrowserNetworkRequests);
    const tabs = decodeParameters(CodingToolkit.tools.BrowserTabs);

    expect(Either.isLeft(screenshot({ ref: "e".repeat(65) }))).toBe(true);
    expect(Either.isLeft(screenshot({ element: "e".repeat(257) }))).toBe(true);
    expect(Either.isLeft(screenshot({ type: "gif" }))).toBe(true);
    expect(Either.isLeft(networkRequests({ filter: "x".repeat(501) }))).toBe(true);
    expect(Either.isLeft(tabs({ action: "new", url: "u".repeat(2049) }))).toBe(true);
  });

  it("keeps the script timeout strict, since it is an integer no placeholder layer guards", () => {
    const evalScript = decodeParameters(CodingToolkit.tools.EvalPlaywrightScript);

    expect(evalScript({ script: "async () => 1" })).toStrictEqual(
      Either.right({ script: "async () => 1", timeoutSeconds: 60 }),
    );
    expect(evalScript({ script: "async () => 1", timeoutSeconds: 5 })).toStrictEqual(
      Either.right({ script: "async () => 1", timeoutSeconds: 5 }),
    );
    expect(Either.isLeft(evalScript({ script: "async () => 1", timeoutSeconds: 121 }))).toBe(true);
    expect(Either.isLeft(evalScript({ script: "", timeoutSeconds: 5 }))).toBe(true);
  });

  it("leaves the boolean, integer, literal, and array optionals typed for the model", () => {
    const click = decodeParameters(CodingToolkit.tools.BrowserClick);
    const screenshot = decodeParameters(CodingToolkit.tools.BrowserScreenshot);
    const target = { ref: "e1", element: "Save button" };

    expect(
      click({ ...target, button: "right", doubleClick: true, modifiers: ["Shift"] }),
    ).toStrictEqual(
      Either.right({ ...target, button: "right", doubleClick: true, modifiers: ["Shift"] }),
    );
    expect(Either.isLeft(click({ ...target, doubleClick: "none" }))).toBe(true);
    expect(Either.isLeft(click({ ...target, modifiers: "none" }))).toBe(true);
    expect(Either.isLeft(screenshot({ fullPage: "none" }))).toBe(true);
    expect(Either.isLeft(screenshot({ scale: "none" }))).toBe(true);
  });

  it("offers the captured element as a nullable string the model can always fill", () => {
    const screenshot = toolJsonSchema(CodingToolkit.tools.BrowserScreenshot.parametersSchema);
    const description = "Description of the captured element.";

    expect(screenshot.required ?? []).not.toContain("element");
    expect(screenshot.properties.element?.description).toBe(description);
    expect(screenshot.properties.element?.anyOf).toStrictEqual([
      { type: "string", description },
      { type: "null" },
    ]);
  });
});

describe("PublishFiles contract", () => {
  it("tells the model that the sandbox is not a repository and which paths to publish", () => {
    const schema = toolJsonSchema(CodingToolkit.tools.PublishFiles.parametersSchema);

    expect(schema.required).toContain("paths");
    expect(schema.properties.repositoryId).toBeUndefined();
    expect(schema.properties.paths?.description).toMatch(/\/reintersect\/sandbox/);
  });

  it("renders a published video with Video and cites its moments with AssetRef time", () => {
    const { description } = CodingToolkit.tools.PublishFiles;

    expect(description).toContain(
      'A published video (mp4, mov, webm) renders with <Video assetId="<attachmentId>" /> instead',
    );
    expect(description).toContain('<AssetRef assetId="<attachmentId>" time="83" />');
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

  it("tells the model where a downloaded video came from", () => {
    const download = CodingToolkit.tools.DownloadAsset;
    const success = toolJsonSchema(download.successSchema);

    expect(download.description).toMatch(/the processed mp4 when ready/);
    expect(success.properties.durationMs?.description).toBe(
      "Video length in milliseconds, for videos.",
    );
    expect(success.properties.source?.description).toMatch(/^Videos only\. mux:/);
    expect(success.required).not.toContain("source");
  });

  it("no longer exposes a tool for waiting on one command", () => {
    expect(Object.keys(CodingToolkit.tools)).not.toContain("WaitCommand");
  });
});
