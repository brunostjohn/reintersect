import { Array, Option, pipe, String } from "effect";

export const CALL_REQUEST_PROMPT_VERSION = "2026-09-28.1";

export const CALL_REQUEST_DECLINED = "NO_TASK";

export const CALL_REQUEST_TASK_PREFIX = "TASK:";

export const CALL_REQUEST_TASK_MAX_CHARS = 80;

const CALL_REQUEST_LINE_CHAR_CAP = 400;

const CONTROL_CHARACTER = /\p{Cc}/gu;

const SURROUNDING_QUOTES = /^["'“”‘’`]+|["'“”‘’`]+$/g;

const TRAILING_PUNCTUATION = /[\s.!…,;:]+$/;

export const CALL_REQUEST_INSTRUCTIONS = `Someone on a live call just made the request below. The lines after it are what the room said around it, oldest first, one line per turn. Decide whether the request asks for something an assistant with the team's workspace, documents and connected tools could go and do right now, such as pulling numbers, looking something up or finding a document. If it does, reply with ${CALL_REQUEST_TASK_PREFIX} followed by the task as a short instruction of at most eighty characters that starts with a verb and a capital letter, such as "${CALL_REQUEST_TASK_PREFIX} Get the Q2 revenue numbers" or "${CALL_REQUEST_TASK_PREFIX} Find the latest draft of the pricing page". Name the work, never who asked, and add no trailing period. When the request is rhetorical, is something a person in the room said they would do themselves, needs a decision rather than information, or is small talk, reply with exactly ${CALL_REQUEST_DECLINED}. Reply with that one line and nothing else.`;

const promptLine = (text: string) =>
  text
    .replaceAll(CONTROL_CHARACTER, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, CALL_REQUEST_LINE_CHAR_CAP);

export interface CallRequestPromptOptions {
  readonly request: string;
  readonly lines: ReadonlyArray<string>;
}

export const buildCallRequestPrompt = ({ request, lines }: CallRequestPromptOptions) =>
  [
    CALL_REQUEST_INSTRUCTIONS,
    `Request: ${promptLine(request)}`,
    `Lines:\n${lines.map((line) => `- ${promptLine(line)}`).join("\n")}`,
  ].join("\n\n");

const withinTaskLimit = (task: string) => {
  if (task.length <= CALL_REQUEST_TASK_MAX_CHARS) return task;

  const cut = task.slice(0, CALL_REQUEST_TASK_MAX_CHARS + 1);

  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 0)).replace(TRAILING_PUNCTUATION, "");
};

export const parseCallRequestTask = (reply: string) =>
  pipe(
    Array.findFirst(reply.split("\n"), (line) => String.isNonEmpty(line.trim())),
    Option.map(String.trim),
    Option.filter((line) => line.toUpperCase().startsWith(CALL_REQUEST_TASK_PREFIX)),
    Option.map((line) =>
      line
        .slice(CALL_REQUEST_TASK_PREFIX.length)
        .trim()
        .replace(SURROUNDING_QUOTES, "")
        .replace(TRAILING_PUNCTUATION, "")
        .replaceAll(/\s+/g, " ")
        .trim(),
    ),
    Option.map(withinTaskLimit),
    Option.filter(String.isNonEmpty),
  );
