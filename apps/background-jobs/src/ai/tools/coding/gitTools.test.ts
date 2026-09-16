import { JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
  workspaceConfigurationApprovalQuestion,
} from "#services/codingWorkspaceConfigurationPullRequest";
import { CommitChanges, GitStatus, SubmitWorkspaceConfigurationPullRequest } from "./gitTools";

const WORK_DIR = "/reintersect/sandbox/repositories/acme-widget";

describe("Git repository selector", () => {
  it("accepts an omitted repositoryId and a workDir selector", () => {
    const status = GitStatus.parametersSchema;
    const changes = CommitChanges.parametersSchema;

    expect(Schema.is(status)({})).toBe(true);
    expect(Schema.is(status)({ repositoryId: WORK_DIR })).toBe(true);
    expect(Schema.is(status)({ repositoryId: "123" })).toBe(true);
    expect(Schema.is(changes)({ message: "fix(agent): keep output visible" })).toBe(true);
    expect(
      Schema.is(changes)({ repositoryId: WORK_DIR, message: "fix(agent): keep output visible" }),
    ).toBe(true);
  });

  it("describes the selector and the commit message without requiring either identity", () => {
    const schema = JSONSchema.make(GitStatus.parametersSchema) as unknown as {
      required?: ReadonlyArray<string>;
      properties: Record<string, { description?: string }>;
    };
    const message = JSONSchema.make(CommitChanges.parametersSchema) as unknown as {
      properties: Record<string, { description?: string }>;
    };

    expect(schema.required ?? []).not.toContain("repositoryId");
    expect(schema.properties.repositoryId?.description).toMatch(/Omit when exactly one repository/);
    expect(message.properties.message?.description).toMatch(/^Conventional Commit summary/);
  });

  it("keeps the repository required where the tool works on a repository that is not open", () => {
    const schema = JSONSchema.make(
      SubmitWorkspaceConfigurationPullRequest.parametersSchema,
    ) as unknown as { required?: ReadonlyArray<string> };

    expect(schema.required).toContain("repositoryId");
    expect(Schema.is(SubmitWorkspaceConfigurationPullRequest.parametersSchema)({})).toBe(false);
  });
});

describe("SubmitWorkspaceConfigurationPullRequest", () => {
  it("describes the approval prompt the service actually enforces", () => {
    const description = SubmitWorkspaceConfigurationPullRequest.description ?? "";

    expect(description).toContain(workspaceConfigurationApprovalQuestion("<owner>/<repository>"));
    expect(description).toContain(WORKSPACE_CONFIGURATION_APPROVAL_REPLY);
  });

  it("exposes a complete structured workspace configuration contract", () => {
    const schema = JSONSchema.make(SubmitWorkspaceConfigurationPullRequest.parametersSchema);

    expect(schema).toMatchObject({
      properties: {
        configuration: {
          type: "object",
          required: ["version"],
          additionalProperties: false,
          properties: {
            version: { enum: [1] },
            toolchain: {
              type: "object",
              properties: {
                tools: { type: "array" },
                versions: { type: "object" },
                system_packages: { type: "array" },
                setup: { type: "array" },
              },
            },
            docker: { type: "object", properties: { images: { type: "array" } } },
            workspace: {
              type: "object",
              properties: { init: { type: "array" }, timeout_seconds: { maximum: 1800 } },
            },
            cache: {
              type: "array",
              items: {
                type: "object",
                required: ["name", "paths"],
                properties: {
                  name: { type: "string" },
                  paths: { type: "array" },
                  key_files: { type: "array" },
                },
              },
            },
          },
        },
      },
    });
    expect(JSON.stringify(schema)).toContain("Repository-relative cache path");
    expect(JSON.stringify(schema)).toContain("global package-manager stores are unsupported");
    expect(JSON.stringify(schema)).toContain("node_modules/.pnpm");
  });

  it("accepts structured configuration and rejects opaque TOML", () => {
    const decode = Schema.decodeUnknownSync(
      SubmitWorkspaceConfigurationPullRequest.parametersSchema,
    );
    const input = {
      repositoryId: "repository-id",
      configuration: {
        version: 1,
        toolchain: { tools: ["node", "pnpm"] },
        workspace: { init: ["pnpm install --frozen-lockfile"] },
        cache: [
          {
            name: "pnpm-virtual-store",
            paths: ["node_modules/.pnpm"],
            key_files: ["pnpm-lock.yaml"],
          },
        ],
      },
      title: "Configure workspace",
      description: "Prepare dependencies and caches.",
    };

    expect(decode(input)).toEqual(input);
    expect(() => decode({ ...input, configuration: "version = 1" })).toThrow();
  });

  it("exposes optional script IDs and accepts anonymous commands with dependencies", () => {
    const schema = JSONSchema.make(SubmitWorkspaceConfigurationPullRequest.parametersSchema);
    const input = {
      repositoryId: "repository-id",
      configuration: {
        version: 1,
        toolchain: { setup: [{ command: "echo prepare", after: [], requires: {} }] },
        workspace: {
          init: [
            { command: "pnpm install", id: "install", requires: { tools: ["pnpm"] } },
            { parallel: ["echo a", "echo b"], requires: { images: ["redis:7"] } },
            { command: "pnpm build", after: ["install"] },
          ],
        },
      },
      title: "Configure concurrent setup",
      description: "Prepare independent resources concurrently.",
    };

    expect(
      Schema.decodeUnknownSync(SubmitWorkspaceConfigurationPullRequest.parametersSchema)(input),
    ).toEqual(input);
    expect(schema).toMatchObject({
      properties: {
        configuration: {
          properties: {
            workspace: {
              properties: {
                init: {
                  items: {
                    anyOf: expect.arrayContaining([
                      expect.objectContaining({
                        type: "object",
                        required: ["command"],
                        properties: expect.objectContaining({
                          id: expect.objectContaining({ type: "string" }),
                          after: expect.objectContaining({ type: "array" }),
                          requires: expect.objectContaining({ type: "object" }),
                        }),
                      }),
                    ]),
                  },
                },
              },
            },
          },
        },
      },
    });
  });
});
