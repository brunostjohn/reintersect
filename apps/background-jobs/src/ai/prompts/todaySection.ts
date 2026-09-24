import { promptMemoryText } from "./contextValue";

export interface MemoryTodayEntry {
  readonly id: string;
  readonly text: string;
  readonly date: string;
}

export interface MemoryTodayOptions {
  readonly date: string;
  readonly due: ReadonlyArray<MemoryTodayEntry>;
  readonly expiring: ReadonlyArray<MemoryTodayEntry>;
}

const TODAY_INTRO = (date: string) => `## Today

Today is ${date}. These are the dated things you hold for the people in this conversation. Bring one up only when it bears on what's being discussed or when the person seems to have forgotten it. Never list them unprompted and never say they were stored.`;

const subsection = (
  heading: string,
  preposition: string,
  entries: ReadonlyArray<MemoryTodayEntry>,
) =>
  entries.length === 0
    ? []
    : [
        `${heading}\n${entries
          .map(
            ({ id, text, date }) =>
              `- ${promptMemoryText(text)} (${preposition} ${date}, id ${id})`,
          )
          .join("\n")}`,
      ];

export const todaySection = ({ date, due, expiring }: MemoryTodayOptions) => {
  const subsections = [
    ...subsection("Due soon:", "due", due),
    ...subsection("Expiring soon:", "until", expiring),
  ];

  return subsections.length === 0 ? "" : `${TODAY_INTRO(date)}\n\n${subsections.join("\n\n")}`;
};
