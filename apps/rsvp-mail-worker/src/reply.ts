import { Array, Option, pipe, Schema, String } from "effect";

export const ReplyPartstat = Schema.Literal("ACCEPTED", "TENTATIVE", "DECLINED");
export type ReplyPartstat = Schema.Schema.Type<typeof ReplyPartstat>;

export interface CalendarReply {
  readonly uid: string;
  readonly email: string;
  readonly partstat: ReplyPartstat;
}

interface ContentLine {
  readonly name: string;
  readonly params: ReadonlyMap<string, string>;
  readonly value: string;
}

interface ParseCalendarReplyOptions {
  readonly ics: string;
  readonly sender: Option.Option<string>;
}

const MAILTO = /^mailto:/i;

const isPartstat = Schema.is(ReplyPartstat);

interface SplitState {
  readonly done: ReadonlyArray<string>;
  readonly current: string;
  readonly quoted: boolean;
}

const EMPTY_SPLIT: SplitState = { done: [], current: "", quoted: false };

const splitOutsideQuotes = (text: string, separator: string) => {
  const state = Array.reduce(
    text.split(""),
    EMPTY_SPLIT,
    ({ done, current, quoted }, character): SplitState => {
      if (character === separator && !quoted)
        return { done: [...done, current], current: "", quoted };

      return { done, current: current + character, quoted: character === '"' ? !quoted : quoted };
    },
  );

  return [...state.done, state.current];
};

const unquote = (value: string) => value.replace(/^"(.*)"$/s, "$1");

const parseContentLine = (line: string): Option.Option<ContentLine> => {
  const [head, ...rest] = splitOutsideQuotes(line, ":");
  const [name, ...params] = splitOutsideQuotes(head ?? "", ";");

  if (rest.length === 0 || !name) return Option.none();

  return Option.some({
    name: name.trim().toUpperCase(),
    params: new Map(
      Array.filterMap(params, (param) => {
        const index = param.indexOf("=");

        return index < 0
          ? Option.none()
          : Option.some([
              param.slice(0, index).trim().toUpperCase(),
              unquote(param.slice(index + 1).trim()),
            ] as const);
      }),
    ),
    value: rest.join(":").trim(),
  });
};

const contentLines = (ics: string) =>
  pipe(ics.replace(/\r?\n[ \t]/g, "").split(/\r?\n/), Array.filterMap(parseContentLine));

const firstEvent = (lines: ReadonlyArray<ContentLine>) =>
  pipe(
    lines,
    Array.dropWhile((line) => !(line.name === "BEGIN" && line.value.toUpperCase() === "VEVENT")),
    Array.drop(1),
    Array.takeWhile((line) => !(line.name === "END" && line.value.toUpperCase() === "VEVENT")),
  );

const attendeeOf = (line: ContentLine) =>
  Option.all({
    email: pipe(
      Option.some(line.value),
      Option.filter((value) => MAILTO.test(value)),
      Option.map((value) => String.toLowerCase(value.replace(MAILTO, "").trim())),
      Option.filter(String.isNonEmpty),
    ),
    partstat: pipe(
      Option.fromNullable(line.params.get("PARTSTAT")),
      Option.map(String.toUpperCase),
      Option.filter(isPartstat),
    ),
  });

export const parseCalendarReply = ({ ics, sender }: ParseCalendarReplyOptions) => {
  const lines = contentLines(ics);
  const isReply = Array.some(
    lines,
    ({ name, value }) => name === "METHOD" && value.toUpperCase() === "REPLY",
  );

  if (!isReply) return Option.none<CalendarReply>();

  const event = firstEvent(lines);
  const attendees = pipe(
    event,
    Array.filter(({ name }) => name === "ATTENDEE"),
    Array.filterMap(attendeeOf),
  );
  const senderAddress = Option.map(sender, String.toLowerCase);

  return Option.all({
    uid: pipe(
      Array.findFirst(event, ({ name }) => name === "UID"),
      Option.map(({ value }) => value),
      Option.filter(String.isNonEmpty),
    ),
    attendee: pipe(
      Array.findFirst(attendees, ({ email }) => Option.contains(senderAddress, email)),
      Option.orElse(() => Array.head(attendees)),
    ),
  }).pipe(
    Option.map(
      ({ uid, attendee }): CalendarReply => ({
        uid,
        email: attendee.email,
        partstat: attendee.partstat,
      }),
    ),
  );
};
