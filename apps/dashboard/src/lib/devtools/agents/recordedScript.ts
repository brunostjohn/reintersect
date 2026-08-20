import type { RecordedChunk } from "$lib/devtools/agentChatDevTools.svelte";

interface RecordedTool {
  name: string;
  input: unknown;
  output?: unknown;
  errorText?: string;
}

type RecordedSegment =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | { kind: "stepStart" }
  | { kind: "tool"; tool: RecordedTool }
  | { kind: "data"; type: string; id?: string; data: unknown };

interface RecordedTurn {
  segments: RecordedSegment[];
  errorText?: string;
}

const asChunk = (chunk: unknown) =>
  typeof chunk === "object" && chunk !== null && "type" in chunk && typeof chunk.type === "string"
    ? (chunk as { type: string } & Record<string, unknown>)
    : null;

const collectTurns = (recorded: readonly RecordedChunk[]) => {
  const turns: RecordedTurn[] = [];
  const state = {
    turn: { segments: [] } as RecordedTurn,
    buffers: new Map<string, { kind: "text" | "reasoning"; text: string }>(),
    tools: new Map<string, RecordedTool>(),
  };

  const flushBuffer = (id: string) => {
    const buffer = state.buffers.get(id);

    if (buffer === undefined) return;

    state.turn.segments.push({ kind: buffer.kind, text: buffer.text });
    state.buffers.delete(id);
  };

  const flushTurn = () => {
    for (const id of [...state.buffers.keys()]) flushBuffer(id);
    for (const tool of state.tools.values()) state.turn.segments.push({ kind: "tool", tool });

    state.tools.clear();

    if (state.turn.segments.length > 0 || state.turn.errorText !== undefined) {
      turns.push(state.turn);
    }

    state.turn = { segments: [] };
  };

  for (const { chunk } of recorded) {
    const parsed = asChunk(chunk);

    if (parsed === null) continue;

    const id = typeof parsed.id === "string" ? parsed.id : "anonymous";
    const toolCallId = typeof parsed.toolCallId === "string" ? parsed.toolCallId : "anonymous";

    if (parsed.type === "start") flushTurn();
    if (parsed.type === "step-start") state.turn.segments.push({ kind: "stepStart" });
    if (parsed.type === "text-delta" || parsed.type === "reasoning-delta") {
      const kind = parsed.type === "text-delta" ? ("text" as const) : ("reasoning" as const);
      const buffer = state.buffers.get(id) ?? { kind, text: "" };

      buffer.text += typeof parsed.delta === "string" ? parsed.delta : "";
      state.buffers.set(id, buffer);
    }
    if (parsed.type === "text-end" || parsed.type === "reasoning-end") flushBuffer(id);
    if (parsed.type === "tool-input-available") {
      state.tools.set(toolCallId, {
        name: typeof parsed.toolName === "string" ? parsed.toolName : "unknownTool",
        input: parsed.input,
      });
    }
    if (parsed.type === "tool-output-available" || parsed.type === "tool-output-error") {
      const tool = state.tools.get(toolCallId);

      if (tool !== undefined) {
        state.tools.delete(toolCallId);
        state.turn.segments.push({
          kind: "tool",
          tool: {
            ...tool,
            ...(parsed.type === "tool-output-available"
              ? { output: parsed.output }
              : { errorText: typeof parsed.errorText === "string" ? parsed.errorText : "" }),
          },
        });
      }
    }
    if (parsed.type.startsWith("data-")) {
      state.turn.segments.push({
        kind: "data",
        type: parsed.type,
        ...(typeof parsed.id === "string" ? { id: parsed.id } : {}),
        data: parsed.data,
      });
    }
    if (parsed.type === "error") {
      state.turn.errorText = typeof parsed.errorText === "string" ? parsed.errorText : "";
    }
  }

  flushTurn();

  return turns;
};

const toolResolution = (tool: RecordedTool) => {
  if (tool.errorText !== undefined) return `, errorText: ${JSON.stringify(tool.errorText)}`;
  if (tool.output !== undefined) return `, output: ${JSON.stringify(tool.output)}`;

  return "";
};

const segmentSource = (segment: RecordedSegment) => {
  if (segment.kind === "stepStart") return "      writer.stepStart();";
  if (segment.kind === "text") return `      writer.text(${JSON.stringify(segment.text)});`;
  if (segment.kind === "reasoning") {
    return `      writer.reasoning(${JSON.stringify(segment.text)});`;
  }
  if (segment.kind === "data") {
    const idField = segment.id === undefined ? "" : ` id: ${JSON.stringify(segment.id)},`;

    return `      writer.data({ type: ${JSON.stringify(segment.type)},${idField} data: ${JSON.stringify(segment.data)} });`;
  }

  const resolution = toolResolution(segment.tool);

  return `      writer.tool(${JSON.stringify(segment.tool.name)}, { input: ${JSON.stringify(segment.tool.input)}${resolution} });`;
};

const turnSource = (turn: RecordedTurn, index: number) => {
  const user = `    .user(${JSON.stringify(`Recorded prompt ${index + 1}`)})`;

  if (turn.errorText !== undefined && turn.segments.length === 0) {
    return `${user}\n    .error(${JSON.stringify(turn.errorText)})`;
  }

  const body = turn.segments.map(segmentSource).join("\n");

  return `${user}\n    .assistant(({ writer }) => {\n${body}\n    })`;
};

export const recordedToScriptSource = (recorded: readonly RecordedChunk[]) => {
  const turns = collectTurns(recorded);

  if (turns.length === 0) return null;

  return [
    'import { createChat } from "@shadcn/helpers/ai-sdk";',
    "",
    "export const recordedScript = () =>",
    "  createChat()",
    turns.map(turnSource).join("\n"),
    "",
  ].join("\n");
};
