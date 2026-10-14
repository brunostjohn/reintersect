import type { PeopleSectionKey } from "./personRanking";
import type { LastMessage, PersonSignal } from "./personSignals";
import { Array, Option, String } from "effect";
import { contentText } from "$lib/components/circleChat/rowContent";
import { createMatchIndex } from "$lib/search/fuzzyMatch";
import { normalize } from "$lib/search/textMatch";

export type MessageSnippet =
  | { readonly kind: "text"; readonly text: string; readonly mine: boolean }
  | { readonly kind: "call"; readonly mine: boolean }
  | { readonly kind: "attachment"; readonly mine: boolean };

export type PersonRowLine =
  | { readonly kind: "waiting"; readonly snippet: MessageSnippet | null }
  | { readonly kind: "promise"; readonly text: string; readonly overdue: boolean }
  | { readonly kind: "unread"; readonly count: number; readonly snippet: MessageSnippet | null }
  | { readonly kind: "message"; readonly snippet: MessageSnippet }
  | { readonly kind: "title"; readonly text: string }
  | { readonly kind: "none" };

export interface RowLineOptions {
  readonly signal: PersonSignal;
  readonly section: PeopleSectionKey;
  readonly now: number;
}

export const messageSnippet = ({ message, mine }: LastMessage): Option.Option<MessageSnippet> => {
  const text = contentText(message.content);

  if (String.isNonEmpty(text)) return Option.some({ kind: "text", text, mine });
  if (message.kind === "call") return Option.some({ kind: "call", mine });
  if (message.kind === undefined || message.kind === "message") {
    return Option.some({ kind: "attachment", mine });
  }

  return Option.none();
};

const snippetOf = (signal: PersonSignal) =>
  Option.flatMap(Option.fromNullable(signal.lastMessage), messageSnippet);

const titleOf = ({ person }: PersonSignal) =>
  Option.filter(Option.fromNullable(person.subtitle?.trim()), String.isNonEmpty);

const titleLine = (signal: PersonSignal) =>
  Option.match(titleOf(signal), {
    onNone: (): PersonRowLine => ({ kind: "none" }),
    onSome: (text): PersonRowLine => ({ kind: "title", text }),
  });

const messageOrTitle = (signal: PersonSignal) =>
  Option.match(snippetOf(signal), {
    onNone: () => titleLine(signal),
    onSome: (snippet): PersonRowLine => ({ kind: "message", snippet }),
  });

export const rowLine = ({ signal, section, now }: RowLineOptions): PersonRowLine => {
  if (section === "everyone") {
    return Option.match(titleOf(signal), {
      onNone: () => messageOrTitle(signal),
      onSome: (text): PersonRowLine => ({ kind: "title", text }),
    });
  }
  if (!signal.muted && signal.waitingOnYou) {
    return { kind: "waiting", snippet: Option.getOrNull(snippetOf(signal)) };
  }
  if (!signal.muted && signal.duePromise !== null) {
    return {
      kind: "promise",
      text: signal.duePromise.text,
      overdue: signal.duePromise.dueAt < now,
    };
  }
  if (!signal.muted && signal.unreadCount > 0) {
    return {
      kind: "unread",
      count: signal.unreadCount,
      snippet: Option.getOrNull(snippetOf(signal)),
    };
  }

  return messageOrTitle(signal);
};

export const searchPeople = <S extends PersonSignal>(signals: ReadonlyArray<S>, query: string) => {
  if (normalize(query).length === 0) return signals;

  const index = createMatchIndex(signals, ({ name, person }) => ({
    title: name,
    aliases: [person.subtitle ?? ""],
  }));
  const matched = new Set(Array.map(index.search(query), ({ item }) => item.personId));

  return Array.filter(signals, ({ personId }) => matched.has(personId));
};
