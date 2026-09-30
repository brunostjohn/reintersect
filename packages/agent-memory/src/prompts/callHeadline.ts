export const CALL_HEADLINE_PROMPT_VERSION = "2026-09-27.1";

export const CALL_HEADLINE_DECLINED = "NO_HEADLINE";

const CALL_HEADLINE_LINE_CHAR_CAP = 400;

const CONTROL_CHARACTER = /\p{Cc}/gu;

export const CALL_HEADLINE_INSTRUCTIONS = `The lines below are what people said on a live call in the last minute and a half, oldest first, one line per turn. Say what the room is talking about right now as one short phrase of at most sixty characters that starts in lower case, such as "on the pricing page now" or "planning the October launch". Name the topic, never a person, and never quote anyone. Reply with the phrase alone: no trailing period, no quotation marks and nothing else. When the lines carry no topic, such as greetings, small talk or someone checking their microphone, reply with exactly ${CALL_HEADLINE_DECLINED}.`;

const headlineLine = (text: string) =>
  `- ${text
    .replaceAll(CONTROL_CHARACTER, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, CALL_HEADLINE_LINE_CHAR_CAP)}`;

export interface CallHeadlinePromptOptions {
  readonly lines: ReadonlyArray<string>;
}

export const buildCallHeadlinePrompt = ({ lines }: CallHeadlinePromptOptions) =>
  [CALL_HEADLINE_INSTRUCTIONS, `Lines:\n${lines.map(headlineLine).join("\n")}`].join("\n\n");
