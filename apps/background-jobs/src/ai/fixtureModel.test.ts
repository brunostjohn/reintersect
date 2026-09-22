import type { LanguageModelV4CallOptions, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import {
  SYSTEM_MESSAGE_TAG,
  SYSTEM_METADATA_CLOSE_TAG,
  SYSTEM_METADATA_OPEN_TAG,
} from "@reintersect/effect/utils";
import { APICallError } from "ai";
import { describe, expect, it } from "vitest";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { createFixtureAdapter } from "#ai/fixtureModel";
import { COMPACTION_REQUEST_KIND } from "#ai/prompts/index";

const CALL_OPTIONS = {
  prompt: [
    {
      role: "user",
      content: [{ type: "text", text: "Summarise the billing changes." }],
    },
  ],
} as LanguageModelV4CallOptions;

const drain = async (stream: ReadableStream<LanguageModelV4StreamPart>) => {
  const parts: LanguageModelV4StreamPart[] = [];
  const reader = stream.getReader();

  while (true) {
    const { done, value } = await reader.read();

    if (done) return parts;

    parts.push(value);
  }
};

describe("createFixtureAdapter", () => {
  it("renders validated reference input as Markdown links without echoing saved titles", async () => {
    const url = "https://linear.app/example/issue/DEMO-123/fixture-issue#comment-one&two";
    const input = agentDocToMarkdown({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            {
              type: "externalReference",
              attrs: {
                provider: "linear",
                identifier: "DEMO-123",
                url,
                title: 'Saved "title" <Mention />',
              },
            },
          ],
        },
      ],
    });
    const { stream } = await createFixtureAdapter()("fixture:echo").doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: input }] }],
    });
    const text = (await drain(stream))
      .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
      .join("");

    expect(text).toBe(`You said:\n\n> [DEMO-123](<${url}>)`);
  });

  it.each([
    ["https://github.com/acme/repo", "acme/repo"],
    ["https://github.com/acme/repo/pull/123", "acme/repo#123"],
    ["https://github.com/acme/repo/actions/workflows/ci.yml", "acme/repo/actions/workflows/ci.yml"],
    ["https://github.com/acme/repo/actions/runs/456", "acme/repo/actions/runs/456"],
    ["https://github.com/acme/repo/actions/runs/456/job/789", "acme/repo/actions/runs/456/job/789"],
  ])(
    "preserves GitHub references through prompt serialization and fixture replies: %s",
    async (url, identifier) => {
      const input = agentDocToMarkdown({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [
              {
                type: "externalReference",
                attrs: { provider: "github", identifier, url, title: "Saved title" },
              },
            ],
          },
        ],
      });
      const { stream } = await createFixtureAdapter()("fixture:echo").doStream({
        prompt: [{ role: "user", content: [{ type: "text", text: input }] }],
      });
      const text = (await drain(stream))
        .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
        .join("");

      expect(input).toBe(
        `<ExternalReference provider="github" identifier="${identifier}" url="${url}" title="Saved title" />`,
      );
      expect(text).toBe(`You said:\n\n> [${identifier}](<${url}>)`);
    },
  );

  it.each([
    '<ExternalReference provider="linear" identifier="DEMO-123" url="javascript:alert(1)" />',
    '<ExternalReference provider="linear" identifier="DEMO-123" url="https://linear.app/example/issue/DEMO-456" />',
    '<ExternalReference provider="github" identifier="DEMO-123" url="https://linear.app/example/issue/DEMO-123" />',
    '<ExternalReference provider="linear" identifier="DEMO-123" url="https://linear.app.evil.test/example/issue/DEMO-123" />',
  ])("does not manufacture a link from an invalid reference: %s", async (input) => {
    const { stream } = await createFixtureAdapter()("fixture:echo").doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: input }] }],
    });
    const text = (await drain(stream))
      .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
      .join("");

    expect(text).toBe(`You said:\n\n> ${input}`);
  });

  it("echoes the prompt with reasoning and a finish part", async () => {
    const model = createFixtureAdapter()("fixture:echo");
    const { stream } = await model.doStream(CALL_OPTIONS);
    const parts = await drain(stream);
    const text = parts.map((part) => (part.type === "text-delta" ? part.delta : "")).join("");

    expect(parts[0]?.type).toBe("stream-start");
    expect(parts.at(-1)?.type).toBe("finish");
    expect(parts.some((part) => part.type === "reasoning-delta")).toBe(true);
    expect(text).toContain("Summarise the billing changes.");
  });

  it("echoes what the sender wrote, not the sender block", async () => {
    const model = createFixtureAdapter()("fixture:echo");
    const { stream } = await model.doStream({
      prompt: [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `${SYSTEM_METADATA_OPEN_TAG}\nsender: Ada Lovelace\n${SYSTEM_METADATA_CLOSE_TAG}\n\nShip it.`,
            },
          ],
        },
      ],
    } as LanguageModelV4CallOptions);
    const text = (await drain(stream))
      .map((part) => (part.type === "text-delta" ? part.delta : ""))
      .join("");

    expect(text).toBe("You said:\n\n> Ship it.");
  });

  it("echoes the message before a compaction request instead of the request", async () => {
    const model = createFixtureAdapter()("fixture:echo");
    const { stream } = await model.doStream({
      prompt: [
        { role: "user", content: [{ type: "text", text: "Ship it." }] },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: `<${SYSTEM_MESSAGE_TAG} kind="${COMPACTION_REQUEST_KIND}">\nCompact now.\n</${SYSTEM_MESSAGE_TAG}>`,
            },
          ],
        },
      ],
    } as LanguageModelV4CallOptions);
    const text = (await drain(stream))
      .flatMap((part) => (part.type === "text-delta" ? [part.delta] : []))
      .join("");

    expect(text).toBe("You said:\n\n> Ship it.");
  });

  it("alternates the flaky stream between an overload and a recovery", async () => {
    const model = createFixtureAdapter()("fixture:flaky");

    const first = await model.doStream(CALL_OPTIONS);
    const failure = await drain(first.stream).then(
      () => null,
      (error: unknown) => error,
    );

    expect(APICallError.isInstance(failure)).toBe(true);
    expect(failure).toMatchObject({ statusCode: 529, isRetryable: false });

    const second = await createFixtureAdapter()("fixture:flaky").doStream(CALL_OPTIONS);
    const text = (await drain(second.stream))
      .map((part) => (part.type === "text-delta" ? part.delta : ""))
      .join("");

    expect(text).toContain("Recovered after the overload.");
  });

  it("emits a pending multi-choice tool call from the question fixture", async () => {
    const model = createFixtureAdapter()("fixture:question");
    const { stream } = await model.doStream(CALL_OPTIONS);
    const parts = await drain(stream);

    const [toolCall] = parts.flatMap((part) => (part.type === "tool-call" ? [part] : []));
    expect(toolCall).toMatchObject({ toolName: "multiChoice" });
    expect(parts.at(-1)).toMatchObject({ finishReason: { unified: "tool-calls" } });

    const input = JSON.parse(toolCall?.input ?? "{}") as {
      questions: { title: string; replies: { reply: string; replySubtitle: string }[] }[];
    };
    expect(input.questions).toHaveLength(1);
    expect(input.questions[0]?.title).toBe("Which environment should I target?");
    expect(input.questions[0]?.replies.length).toBeGreaterThanOrEqual(2);
  });

  it("always errors the error fixture's stream", async () => {
    const adapter = createFixtureAdapter();
    const model = adapter("fixture:error");

    for (const attempt of [1, 2, 3]) {
      const { stream } = await model.doStream(CALL_OPTIONS);
      const failure = await drain(stream).then(
        () => null,
        (error: unknown) => error,
      );

      expect(APICallError.isInstance(failure), `attempt ${attempt}`).toBe(true);
    }
  });
});
