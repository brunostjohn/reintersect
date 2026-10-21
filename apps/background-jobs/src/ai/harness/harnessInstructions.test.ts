import { describe, expect, it } from "@effect/vitest";
import { dev } from "@reintersect/effect";
import { PosthogService } from "@reintersect/effect/services/posthog";
import { appUrl, SYSTEM_METADATA_OPEN_TAG } from "@reintersect/effect/utils";
import { Array, Effect, Layer, pipe } from "effect";
import { CAPABILITY_SECTION } from "#ai/prompts/capabilitySection";
import {
  CHAT_ROLE_LINE,
  CUSTOM_EMOJI_NOTATION_SECTION,
  DEV_HARNESS_EXECUTE_PROMPT,
  DEV_HARNESS_PROMPT,
  EXECUTE_ROLE_LINE,
  EXECUTE_RUNS_SECTION,
  EXTERNAL_REFERENCES_SECTION,
  HARNESS_QUESTION_TOOL_NOTE,
  HARNESS_SANDBOX_SECTION,
} from "#ai/prompts/index";
import {
  ATTACHMENTS_CODING_TOOLS_PARAGRAPHS,
  ATTACHMENTS_READING_SECTION,
  PROGRESS_UPDATES_SECTION,
  TASK_TRACKING_SECTION,
  WEB_RESEARCH_SECTION,
} from "#ai/prompts/sections";
import { CAPABILITY_GUIDE } from "#ai/tools/capabilityGuide";
import {
  FullReintersectToolkit,
  MEMORY_EXTRAS_TOOL_NAMES,
  MEMORY_TOOL_NAMES,
} from "#ai/tools/reintersectToolkit";
import { CODING_TOOL_NAMES } from "#exports/ai/codingToolNames";
import { buildHarnessInstructions } from "./harnessInstructions";
import {
  HARNESS_CLIENT_TOOL_NAMES,
  HARNESS_CODING_TOOL_NAMES,
  HARNESS_EXECUTE_TOOL_NAMES,
  HARNESS_KNOWLEDGE_TOOL_NAMES,
  HARNESS_PRIVATE_TOOL_NAMES,
} from "./harnessTools";

const context = {
  agentSessionUrl: "{{agentSessionUrl}}",
  userFirstName: "{{userFirstName}}",
  workspaceName: "{{workspaceName}}",
};

const EXCLUDED_TOOL_NAMES = pipe(
  [...Object.keys(FullReintersectToolkit.tools), ...CODING_TOOL_NAMES],
  Array.difference<string>([
    ...HARNESS_KNOWLEDGE_TOOL_NAMES,
    ...MEMORY_TOOL_NAMES,
    ...MEMORY_EXTRAS_TOOL_NAMES,
    ...HARNESS_PRIVATE_TOOL_NAMES,
    ...HARNESS_CODING_TOOL_NAMES,
    ...HARNESS_CLIENT_TOOL_NAMES.codex,
    ...HARNESS_EXECUTE_TOOL_NAMES,
  ]),
);

const mentionedExcludedTools = (prompt: string) =>
  Array.filter(EXCLUDED_TOOL_NAMES, (name) => new RegExp(`\\b${name}\\b`).test(prompt));

const DEV_PROMPTS = [DEV_HARNESS_PROMPT(context), DEV_HARNESS_EXECUTE_PROMPT(context)];

interface PromptRequest {
  readonly name: string;
  readonly args: unknown;
}

const instructionsFor = (purpose: "chat" | "execute") => {
  const requests: Array<PromptRequest> = [];
  const posthogLayer = Layer.succeed(PosthogService, {
    prompts: {
      get: (name: string, args: unknown) => {
        requests.push({ name, args });

        return Effect.succeed({
          compiledPrompt: `Published ${name}\n${SYSTEM_METADATA_OPEN_TAG}`,
          prompt: { source: "api", name, version: 2 },
        });
      },
    },
  } as never);

  return buildHarnessInstructions({
    purpose,
    conversationId: "conversation-1",
    user: { email: "ada@example.com", firstName: "Ada <b>", id: "user-1", lastName: "Lovelace" },
    workspace: { id: "workspace-1", name: "R&D" },
  }).pipe(
    Effect.map((instructions) => ({ instructions, requests })),
    Effect.provide(posthogLayer),
  );
};

describe("harness dev prompts", () => {
  it("renders the chat and execute mirrors with the sandbox section", () => {
    const [chat, execute] = DEV_PROMPTS;

    expect(chat?.startsWith(CHAT_ROLE_LINE)).toBe(true);
    expect(execute?.startsWith(EXECUTE_ROLE_LINE)).toBe(true);
    for (const prompt of DEV_PROMPTS) {
      expect(prompt).toContain(HARNESS_SANDBOX_SECTION);
      expect(prompt).toContain(SYSTEM_METADATA_OPEN_TAG);
      expect(prompt).toContain(ATTACHMENTS_READING_SECTION);
      expect(prompt).toContain(PROGRESS_UPDATES_SECTION);
      expect(prompt).toContain("[Reintersect Agent]({{agentSessionUrl}})");
    }
  });

  it("names no file, search, command, todo or component tool the agent lacks", () => {
    expect(EXCLUDED_TOOL_NAMES).toEqual(
      expect.arrayContaining(["ReadFile", "RunCommand", "SetTodos", "AwaitTasks"]),
    );
    for (const prompt of DEV_PROMPTS) {
      expect(mentionedExcludedTools(prompt)).toStrictEqual([]);
      expect(prompt).not.toContain(ATTACHMENTS_CODING_TOOLS_PARAGRAPHS);
      expect(prompt).not.toContain(TASK_TRACKING_SECTION);
      expect(prompt).not.toContain(WEB_RESEARCH_SECTION);
    }
  });

  it("adds the execute brief and outcome tools only to the execute mirror", () => {
    const [chat, execute] = DEV_PROMPTS;

    expect(chat).not.toContain(EXECUTE_RUNS_SECTION);
    expect(chat).not.toContain(HARNESS_QUESTION_TOOL_NOTE);
    expect(execute).toContain(EXECUTE_RUNS_SECTION);
    expect(execute).toContain(HARNESS_QUESTION_TOOL_NOTE);
    expect(execute).toContain("TaskComplete");
    expect(execute).toContain("TaskFailed");
  });

  it("keeps sandbox guidance to the host tools the agent has", () => {
    for (const name of [
      "OpenRepository",
      "CommitChanges",
      "SubmitDraftPullRequest",
      "PublishFiles",
    ]) {
      expect(HARNESS_SANDBOX_SECTION).toContain(name);
    }
    expect(HARNESS_SANDBOX_SECTION).toContain("./repositories");
    expect(HARNESS_SANDBOX_SECTION).toContain("StartPreview");
    expect(HARNESS_SANDBOX_SECTION).toContain("cannot push");
    expect(HARNESS_SANDBOX_SECTION).toContain("secret");
    expect(HARNESS_SANDBOX_SECTION).not.toContain("—");
  });
});

describe("buildHarnessInstructions", () => {
  it.effect.each(["chat", "execute"] as const)(
    "renders the %s instructions with external references and emoji notation once",
    (purpose) =>
      instructionsFor(purpose).pipe(
        Effect.tap(({ instructions }) =>
          Effect.sync(() => {
            expect(instructions.split(EXTERNAL_REFERENCES_SECTION)).toHaveLength(2);
            expect(instructions.split(CAPABILITY_SECTION)).toHaveLength(2);
            expect(instructions).not.toContain(CAPABILITY_GUIDE);
            expect(instructions.split(CUSTOM_EMOJI_NOTATION_SECTION)).toHaveLength(2);
            expect(mentionedExcludedTools(instructions)).toStrictEqual([]);
          }),
        ),
      ),
  );

  it.effect.each(["chat", "execute"] as const)(
    "fetches the %s prompt with only the frozen-safe variables",
    (purpose) =>
      instructionsFor(purpose).pipe(
        Effect.tap(({ instructions, requests }) =>
          Effect.sync(() => {
            const name = purpose === "chat" ? "reintersect-harness" : "reintersect-harness-execute";

            if (dev) {
              expect(requests).toStrictEqual([]);
              expect(instructions).toContain("User: Ada &lt;b&gt;");
              expect(instructions).toContain("Workspace: R&amp;D");
              expect(instructions).toContain(`${appUrl}/agents/conversation-1`);

              return;
            }

            expect(requests).toStrictEqual([
              {
                name,
                args: {
                  agentSessionUrl: `${appUrl}/agents/conversation-1`,
                  userFirstName: "Ada &lt;b&gt;",
                  userLastName: "Lovelace",
                  userEmail: "ada@example.com",
                  workspaceName: "R&amp;D",
                },
              },
            ]);
            expect(instructions.startsWith(`Published ${name}`)).toBe(true);
          }),
        ),
      ),
  );
});
