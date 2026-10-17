import type { MessageSnippet } from "@/components/peopleAll/peopleAllRows";
import type { PersonMessageInput } from "@/components/peopleAll/personSignals";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { messageSnippet } from "@/components/peopleAll/peopleAllRows";

const snippetText = (snippet: MessageSnippet) => {
  if (snippet.kind === "call") return m.people_all_line_call();
  if (snippet.kind === "attachment") {
    return snippet.mine ? m.people_all_line_attachment_mine() : m.people_all_line_attachment();
  }

  return snippet.mine ? m.people_all_line_mine({ line: snippet.text }) : snippet.text;
};

export const dmPreviewText = (message: PersonMessageInput, mine: boolean) =>
  Option.match(messageSnippet({ message, mine }), { onNone: () => "", onSome: snippetText });
