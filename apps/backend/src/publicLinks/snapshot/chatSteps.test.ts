import type { TranscriptItemPreview } from "@reintersect/database/agentTranscript";
import type { PublicChatPart, PublicChatStepIcon } from "@reintersect/effect/types";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { HashMap } from "effect";
import { connectorToolSlugs, mergeChatParts, publicChatSteps } from "./chatSteps";

const NO_NAMES = HashMap.empty<string, string>();

const toolPreview = (type: `tool-${string}`, fields: object = {}): TranscriptItemPreview => ({
  type,
  toolCallId: `call-${type}`,
  state: "output-available",
  hasDetail: false,
  ...fields,
});

const stepsOf = (preview: TranscriptItemPreview, toolkitNames = NO_NAMES) =>
  publicChatSteps({ preview, toolkitNames, taskDescriptions: NO_NAMES });

const step = (title: string, icon: PublicChatStepIcon, count = 1): PublicChatPart => ({
  _tag: "step",
  title,
  icon,
  count,
});

describe("publicChatSteps", () => {
  it("maps tools to category titles without their inputs", () => {
    expect(stepsOf(toolPreview("tool-bash", { input: { command: "rm -rf /tmp/x" } }))).toEqual([
      step(m.public_links_steps_command(), "terminal"),
    ]);
    expect(stepsOf(toolPreview("tool-RunCommand"))).toEqual([
      step(m.public_links_steps_command(), "terminal"),
    ]);
    expect(stepsOf(toolPreview("tool-read", { input: { file_path: "/secret.ts" } }))).toEqual([
      step(m.public_links_steps_read_files(), "file"),
    ]);
    expect(stepsOf(toolPreview("tool-grep"))).toEqual([
      step(m.public_links_steps_search_files(), "folderSearch"),
    ]);
    expect(stepsOf(toolPreview("tool-EditFile"))).toEqual([
      step(m.public_links_steps_edit_files(), "pencil"),
    ]);
    expect(stepsOf(toolPreview("tool-webSearch", { input: { query: "private plans" } }))).toEqual([
      step(m.public_links_steps_web_search(), "search"),
    ]);
    expect(stepsOf(toolPreview("tool-ViewLink"))).toEqual([
      step(m.public_links_steps_web_page(), "globe"),
    ]);
    expect(stepsOf(toolPreview("tool-SetTodos"))).toEqual([
      step(m.public_links_steps_plan(), "listTodo"),
    ]);
    expect(stepsOf(toolPreview("tool-multiChoice"))).toEqual([
      step(m.public_links_steps_question(), "questions"),
    ]);
    expect(stepsOf(toolPreview("tool-ViewAsset"))).toEqual([
      step(m.public_links_steps_attachment(), "file"),
    ]);
    expect(stepsOf(toolPreview("tool-LookupEmoji"))).toEqual([
      step(m.public_links_steps_emoji(), "smile"),
    ]);
    expect(stepsOf(toolPreview("tool-BrowserClick"))).toEqual([
      step(m.public_links_steps_browser(), "pointer"),
    ]);
    expect(stepsOf(toolPreview("tool-mcp__linear__list_issues"))).toEqual([
      step(m.public_links_steps_connected_app(), "toolkit"),
    ]);
    expect(
      stepsOf({
        type: "dynamic-tool",
        toolName: "Mystery",
        toolCallId: "call-dynamic",
        state: "output-available",
        hasDetail: false,
      }),
    ).toEqual([step(m.public_links_steps_tool(), "tools")]);
  });

  it("says whether a video wait ended with the video seen, without its name", () => {
    expect(
      stepsOf(
        toolPreview("tool-WaitForVideo", {
          input: { assetId: "asset-1" },
          output: { fileName: "Board offsite.mp4" },
        }),
      ),
    ).toEqual([step(m.public_links_steps_video_watched(), "eye")]);
    expect(
      stepsOf(toolPreview("tool-WaitForVideo", { output: { status: "still_processing" } })),
    ).toEqual([step(m.public_links_steps_video_waited(), "eye")]);
    expect(stepsOf(toolPreview("tool-WaitForVideo", { output: { status: "failed" } }))).toEqual([
      step(m.public_links_steps_video_waited(), "eye"),
    ]);
    expect(JSON.stringify(stepsOf(toolPreview("tool-WaitForVideo")))).not.toContain("asset-1");
  });

  it("skips reasoning and hidden items", () => {
    expect(
      stepsOf({ type: "reasoning", text: "Thinking", headed: true, empty: false, hasDetail: true }),
    ).toEqual([]);
    expect(stepsOf({ type: "tool-SearchReintersect", hidden: true, hasDetail: true })).toEqual([]);
  });

  it("keeps a subagent's description, falling back to its task", () => {
    expect(
      stepsOf(toolPreview("tool-Agent", { input: { description: "Explore the repo" } })),
    ).toEqual([step(m.public_links_steps_subagent({ description: "Explore the repo" }), "bot")]);
    expect(
      publicChatSteps({
        preview: toolPreview("tool-Task"),
        toolkitNames: NO_NAMES,
        taskDescriptions: HashMap.make(["call-tool-Task", "Audit the copy"]),
      }),
    ).toEqual([step(m.public_links_steps_subagent({ description: "Audit the copy" }), "bot")]);
    expect(stepsOf(toolPreview("tool-Agent", { input: { description: "  " } }))).toEqual([
      step(m.public_links_steps_subagent_untitled(), "bot"),
    ]);
  });

  it("names each toolkit a connector call used, once per call", () => {
    const preview = toolPreview("tool-ExecuteConnectorTools", {
      input: {
        tools: [
          { tool_slug: "LINEAR_LIST_ISSUES" },
          { tool_slug: "LINEAR_GET_ISSUE" },
          { tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "pricing" } },
          { tool_slug: "GMAIL_SEND_EMAIL" },
        ],
      },
    });
    const names = HashMap.make(["LINEAR_LIST_ISSUES", "Linear"], ["LINEAR_GET_ISSUE", "Linear"]);

    expect(stepsOf(preview, names)).toEqual([
      step(m.public_links_steps_toolkit({ toolkit: "Linear" }), "toolkit"),
      step(m.public_links_steps_web_search(), "search"),
      step(m.public_links_steps_connected_app(), "toolkit"),
    ]);
    expect(connectorToolSlugs(preview)).toEqual([
      "LINEAR_LIST_ISSUES",
      "LINEAR_GET_ISSUE",
      "GMAIL_SEND_EMAIL",
    ]);
    expect(connectorToolSlugs(toolPreview("tool-bash", { input: { tools: [] } }))).toEqual([]);
  });
});

describe("mergeChatParts", () => {
  it("merges consecutive equal step titles into a count", () => {
    const command = step(m.public_links_steps_command(), "terminal");
    const read = step(m.public_links_steps_read_files(), "file");
    const text: PublicChatPart = { _tag: "text", markdown: "Done." };

    expect(mergeChatParts([command, command, read, command, text, command])).toEqual([
      step(m.public_links_steps_command(), "terminal", 2),
      step(m.public_links_steps_read_files(), "file"),
      step(m.public_links_steps_command(), "terminal"),
      text,
      step(m.public_links_steps_command(), "terminal"),
    ]);
    expect(mergeChatParts([text, text])).toEqual([text, text]);
    expect(mergeChatParts([])).toEqual([]);
  });
});
