import type {
  MemoryExtractionSourceKind,
  MemoryMessageRole,
  MemoryModelInput,
  MemoryNewMessageSource,
} from "@reintersect/agent-memory";
import { Array, HashMap, HashSet, Option, Order, pipe } from "effect";
import { clip } from "#memory/transcript";

export const MEMORY_GATE_STATE_MAX_CHARS = 24_000;

export const MEMORY_GATE_PERSON_MESSAGE_MAX_CHARS = 2000;

export const MEMORY_GATE_AGENT_MESSAGE_MAX_CHARS = 800;

export const MEMORY_GATE_TOOL_HEAD_CHARS = 300;

export const MEMORY_GATE_TOOL_TAIL_CHARS = 300;

export const MEMORY_GATE_TOOL_KEY_LINES = 3;

export const MEMORY_GATE_TOOL_KEY_LINE_MAX_CHARS = 160;

export const MEMORY_GATE_PRIOR_MESSAGES = 4;

export const MEMORY_GATE_PRIOR_MESSAGE_MAX_CHARS = 200;

const OMITTED_MARKER = "[omitted]";

const KEY_LINE =
  /^\[exit \d+\]|error|fail|exception|denied|refused|not found|cannot|unable|missing|invalid/iu;

const SOURCE_DESCRIPTIONS: Readonly<Record<MemoryExtractionSourceKind, string>> = {
  agent_chat: "A person's private chat with their own AI agent.",
  call_transcript: "The spoken turns of a video call, transcribed by speech-to-text.",
  circle_conversation:
    "A shared conversation among colleagues in a circle, sometimes with an AI agent.",
  coding_session:
    "A coding agent on the person's own machine, working in a checkout of the repository: the person's prompts, the agent's replies, and the commands it ran with their output.",
  connector: "A pull request, an issue or a meeting from a connected tool, with its comments.",
};

const ROLE_TIERS: Readonly<Record<MemoryMessageRole, number>> = {
  person: 0,
  agent: 1,
  system: 2,
  tool: 2,
};

const ROLE_LIMITS: Readonly<Record<Exclude<MemoryMessageRole, "tool">, number>> = {
  person: MEMORY_GATE_PERSON_MESSAGE_MAX_CHARS,
  agent: MEMORY_GATE_AGENT_MESSAGE_MAX_CHARS,
  system: MEMORY_GATE_AGENT_MESSAGE_MAX_CHARS,
};

const KEEP_ORDER = Order.struct({
  rank: Order.number,
  edgeDistance: Order.number,
  index: Order.number,
});

const toolText = (text: string) => {
  if (text.length <= MEMORY_GATE_TOOL_HEAD_CHARS + MEMORY_GATE_TOOL_TAIL_CHARS) return text;

  const keyLines = pipe(
    text.slice(MEMORY_GATE_TOOL_HEAD_CHARS, text.length - MEMORY_GATE_TOOL_TAIL_CHARS).split("\n"),
    Array.map((line) => line.trim()),
    Array.filter((line) => KEY_LINE.test(line)),
    Array.take(MEMORY_GATE_TOOL_KEY_LINES),
    Array.map((line) => clip(line, MEMORY_GATE_TOOL_KEY_LINE_MAX_CHARS)),
  );

  return Array.join(
    [
      text.slice(0, MEMORY_GATE_TOOL_HEAD_CHARS),
      OMITTED_MARKER,
      ...keyLines,
      ...(Array.isNonEmptyReadonlyArray(keyLines) ? [OMITTED_MARKER] : []),
      text.slice(text.length - MEMORY_GATE_TOOL_TAIL_CHARS),
    ],
    "\n",
  );
};

const messageText = ({ reactions, role, text }: MemoryNewMessageSource) => {
  const body = role === "tool" ? toolText(text) : clip(text, ROLE_LIMITS[role]);
  const reacted = Array.map(reactions ?? [], ({ count, emoji }) => `${emoji} ${count}`);

  return Array.isNonEmptyReadonlyArray(reacted)
    ? `${body}\n[reactions] ${Array.join(reacted, ", ")}`
    : body;
};

const serializedLength = (value: unknown) => JSON.stringify(value).length;

const totalLength = (values: ReadonlyArray<unknown>) =>
  Array.reduce(values, 0, (total, value) => total + serializedLength(value));

export const memoryGateState = ({
  mode,
  newMessages,
  people,
  priorMessages,
  repositories,
}: MemoryModelInput) => {
  const names = HashMap.fromIterable(
    Array.map(people, ({ handle, name }) => [handle, name] as const),
  );
  const speakerOf = (from: string | null, role: MemoryMessageRole) =>
    pipe(
      Option.fromNullable(from),
      Option.flatMap((handle) => HashMap.get(names, handle)),
      Option.getOrElse(() => role),
    );
  const admissible = Array.filter(newMessages, ({ context }) => !context);
  const lastIndex = admissible.length - 1;
  const entries = Array.map(admissible, (message, index) => ({
    index,
    rank: ROLE_TIERS[message.role],
    edgeDistance: Math.min(index, lastIndex - index),
    message: { speaker: speakerOf(message.from, message.role), text: messageText(message) },
  }));
  const earlier = Array.map(
    Array.takeRight(priorMessages, MEMORY_GATE_PRIOR_MESSAGES),
    (prior) => ({
      speaker: speakerOf(prior.from, prior.role),
      text: clip(prior.text, MEMORY_GATE_PRIOR_MESSAGE_MAX_CHARS),
    }),
  );
  const messages = Array.map(entries, ({ message }) => message);
  const fits = totalLength(earlier) + totalLength(messages) <= MEMORY_GATE_STATE_MAX_CHARS;
  const kept = fits
    ? HashSet.fromIterable(Array.map(entries, ({ index }) => index))
    : pipe(
        entries,
        Array.sort(KEEP_ORDER),
        Array.reduce({ used: 0, indexes: HashSet.empty<number>() }, (selection, entry) => {
          const used = selection.used + serializedLength(entry.message);

          return used > MEMORY_GATE_STATE_MAX_CHARS
            ? selection
            : { used, indexes: HashSet.add(selection.indexes, entry.index) };
        }),
        ({ indexes }) => indexes,
      );
  const keptMessages = Array.filterMap(entries, ({ index, message }) =>
    HashSet.has(kept, index) ? Option.some(message) : Option.none(),
  );

  return {
    source: SOURCE_DESCRIPTIONS[mode.sourceKind],
    repositories: Array.map(repositories, ({ label }) => label),
    earlier_messages: fits ? earlier : Array.empty<(typeof earlier)[number]>(),
    messages: keptMessages,
    omitted_messages: entries.length - keptMessages.length,
  };
};
