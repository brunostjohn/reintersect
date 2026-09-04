import { JSONSchema, Schema } from "effect";
import { describe, expect, it } from "vitest";
import {
  WORKSPACE_CONFIGURATION_APPROVAL_REPLY,
  workspaceConfigurationApprovalQuestion,
} from "#services/codingWorkspaceConfigurationPullRequest";
import { SubmitWorkspaceConfigurationPullRequest } from "./gitTools";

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
});
