export const CALL_AGENDA_CHECK_PROMPT_VERSION = "2026-09-28.1";

export const CALL_AGENDA_CHECK_NONE = "NONE";

export const CALL_AGENDA_CHECK_COVERED = "COVERED";

const CALL_AGENDA_CHECK_CHAR_CAP = 400;

const CONTROL_CHARACTER = /\p{Cc}/gu;

export const CALL_AGENDA_CHECK_INSTRUCTIONS = `A live call is working through a list of things still open from earlier: questions the last call left unanswered and points a decision left unresolved. Below are some of those items, each with an id, and what people said on the call in the last minute and a half, oldest first, one line per turn as "Name: words". An item is covered only when the room answered it, settled it or explicitly agreed how it will be handled. Merely naming the topic, asking it again or saying it still needs work does not cover it. For each covered item write one line in the form ${CALL_AGENDA_CHECK_COVERED} <id> | <quote>, where the quote is copied word for word from a single line's words, without the speaker's name, and shows the item being covered. Never invent, paraphrase or join words from different lines. When no item is covered, reply with exactly ${CALL_AGENDA_CHECK_NONE}. Reply with those lines alone and nothing else.`;

const oneLine = (text: string) =>
  text
    .replaceAll(CONTROL_CHARACTER, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, CALL_AGENDA_CHECK_CHAR_CAP);

export interface CallAgendaCheckItem {
  readonly id: string;
  readonly text: string;
}

export interface CallAgendaCheckLine {
  readonly name: string;
  readonly text: string;
}

export interface CallAgendaCheckPromptOptions {
  readonly items: ReadonlyArray<CallAgendaCheckItem>;
  readonly lines: ReadonlyArray<CallAgendaCheckLine>;
}

export const buildCallAgendaCheckPrompt = ({ items, lines }: CallAgendaCheckPromptOptions) =>
  [
    CALL_AGENDA_CHECK_INSTRUCTIONS,
    `Items:\n${items.map(({ id, text }) => `- ${id}: ${oneLine(text)}`).join("\n")}`,
    `Lines:\n${lines.map(({ name, text }) => `- ${oneLine(name)}: ${oneLine(text)}`).join("\n")}`,
  ].join("\n\n");
