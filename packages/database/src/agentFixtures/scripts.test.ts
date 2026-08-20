import type { UIMessageChunk } from "ai";
import type { AgentScriptMessage } from "./scriptTypes";
import { describe, expect, it } from "vitest";
import { scriptRequestTranscript } from "./align";
import { AGENT_SCRIPTS, happyPathScript, pausedChoiceScript, streamErrorScript } from "./scripts";
import {
  chunksToSSEBody,
  drainScriptChunks,
  scriptToSSEBody,
  scriptTranscriptForTurn,
} from "./sse";

const chunkTypes = (chunks: readonly UIMessageChunk[]) => chunks.map((chunk) => chunk.type);

const streamedText = (chunks: readonly UIMessageChunk[]) =>
  chunks.map((chunk) => (chunk.type === "text-delta" ? chunk.delta : "")).join("");

const realisticUser = (id: string): AgentScriptMessage => ({
  id,
  role: "user",
  parts: [{ type: "data-userContent", data: { type: "doc", content: [] } }],
});

describe("agent script transports", () => {
  it("streams the first assistant turn with reasoning and text", async () => {
    const chunks = await drainScriptChunks(happyPathScript());
    const types = chunkTypes(chunks);

    expect(types[0]).toBe("start");
    expect(types.at(-1)).toBe("finish");
    expect(types).toContain("reasoning-delta");
    expect(streamedText(chunks)).toContain("card retries now back off over four hours");
  });

  it("streams deterministically across builds", async () => {
    const first = await drainScriptChunks(happyPathScript());
    const second = await drainScriptChunks(happyPathScript());

    expect(second).toStrictEqual(first);
  });

  it("rewrites the start chunk to the client-minted assistant message id", async () => {
    const chunks = await drainScriptChunks(happyPathScript(), {
      assistantMessageId: "clientaid1",
    });

    expect(chunks[0]).toStrictEqual({ type: "start", messageId: "clientaid1" });
  });

  it("streams the second turn for a scripted two-turn transcript", async () => {
    const chunks = await drainScriptChunks(happyPathScript(), {
      transcript: scriptTranscriptForTurn(happyPathScript(), 1),
    });

    expect(streamedText(chunks)).toContain("Heads up: card-retry backoff");
  });

  it("replays the first turn for transcripts the helper cannot align", async () => {
    const scripted = happyPathScript().get(2);
    const chunks = await drainScriptChunks(happyPathScript(), {
      transcript: [
        realisticUser("localu1"),
        { ...scripted[1], id: "clientaid1" },
        realisticUser("localu2"),
      ],
    });

    expect(streamedText(chunks)).toContain("Two of the three merged branches were refactors");
  });

  it("aligns real transcripts onto scripted prefixes positionally", async () => {
    const scripted = happyPathScript().get(2);
    const aligned = scriptRequestTranscript(happyPathScript(), [
      realisticUser("localu1"),
      { ...scripted[1], id: "clientaid1" },
      realisticUser("localu2"),
    ]);

    expect(aligned?.map(({ id }) => id)).toStrictEqual(
      happyPathScript()
        .get(3)
        .map(({ id }) => id),
    );

    const chunks = await drainScriptChunks(happyPathScript(), { transcript: aligned ?? [] });

    expect(streamedText(chunks)).toContain("Heads up: card-retry backoff");
  });

  it("clamps positional alignment at script exhaustion", () => {
    const aligned = scriptRequestTranscript(happyPathScript(), [
      realisticUser("u1"),
      realisticUser("u2"),
      realisticUser("u3"),
      realisticUser("u4"),
    ]);

    expect(aligned).toHaveLength(happyPathScript().get().length);
  });

  it("passes continuation transcripts through untouched", () => {
    const scripted = pausedChoiceScript().get(2);

    expect(scriptRequestTranscript(pausedChoiceScript(), scripted)).toBeNull();
  });

  it("pauses on the unresolved multiChoice tool and resumes on resolution", async () => {
    const paused = await drainScriptChunks(pausedChoiceScript());
    const pausedTypes = chunkTypes(paused);

    expect(pausedTypes).toContain("tool-input-available");
    expect(pausedTypes).not.toContain("tool-output-available");

    const scripted = pausedChoiceScript().get(2);
    const resolved = {
      ...scripted[1],
      id: "clientaid9",
      parts: scripted[1].parts.map((part) =>
        part.type === "tool-multiChoice"
          ? {
              ...part,
              state: "output-available" as const,
              output: {
                answers: [
                  {
                    question: "Which tone should the announcement take?",
                    selected: "reply" as const,
                    reply: "Matter-of-fact",
                  },
                ],
              },
            }
          : part,
      ),
    } as AgentScriptMessage;
    const continuation = await drainScriptChunks(pausedChoiceScript(), {
      transcript: [realisticUser("localu1"), resolved],
    });

    expect(streamedText(continuation)).toContain("Done — posted below");
  });

  it("streams a bare error chunk for the stream error script", async () => {
    const chunks = await drainScriptChunks(streamErrorScript());

    expect(chunkTypes(chunks)).toStrictEqual(["start", "error"]);
  });

  it("serializes chunks with the backend SSE framing and no terminator", async () => {
    const body = await scriptToSSEBody(happyPathScript(), { assistantMessageId: "clientaid1" });

    expect(body.startsWith('data: {"type":"start","messageId":"clientaid1"}\n\n')).toBe(true);
    expect(body.endsWith("\n\n")).toBe(true);
    expect(body).not.toContain("[DONE]");
    expect(chunksToSSEBody([{ type: "finish" }])).toBe('data: {"type":"finish"}\n\n');
  });

  it("builds every manifest script", async () => {
    for (const { build } of Object.values(AGENT_SCRIPTS)) {
      const chunks = await drainScriptChunks(build());

      expect(chunks.length).toBeGreaterThan(1);
      expect(chunkTypes(chunks)[0]).toBe("start");
    }
  });
});
