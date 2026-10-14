import type { IrcSplit } from "#evals/structuring/irc/manifest";
import {
  ChatScriptSchema,
  type ScriptMessage,
  validateScript,
} from "@reintersect/chat-structuring/script";
import { Array, Either, Option, Order, ParseResult, pipe, Record, Schema, String } from "effect";

const TIMED = /^\[(\d{2}):(\d{2})\]\s+(.*)$/;

const SAID = /^<([^>]*)>\s?(.*)$/;

const ACTION = /^\*\s+(\S+)/;

const SYSTEM = /^===\s+(\S+)/;

const ADDRESSED = /^([^\s:,]+)[:,]/;

const DAY_MINUTES = 24 * 60;

const HALF_DAY_HOURS = 12;

const MINUTE_MS = 60_000;

export class IrcConvertError extends Schema.TaggedError<IrcConvertError>()("IrcConvertError", {
  file: Schema.String,
  issues: Schema.Array(Schema.String),
}) {}

export interface IrcSource {
  readonly split: IrcSplit;
  readonly name: string;
  readonly ascii: string;
  readonly annotation: string;
}

export interface IrcLine {
  readonly minute: Option.Option<number>;
  readonly nick: string;
  readonly text: string;
}

export interface IrcLink {
  readonly child: number;
  readonly parents: ReadonlyArray<number>;
}

const nickOf = (match: RegExpExecArray | null) =>
  pipe(
    Option.fromNullable(match?.[1]),
    Option.filter((nick) => nick !== ""),
  );

export const parseIrcLine = (line: string): IrcLine =>
  Option.match(Option.fromNullable(TIMED.exec(line)), {
    onNone: () => ({
      minute: Option.none(),
      nick: Option.getOrElse(nickOf(SYSTEM.exec(line)), () => "system"),
      text: line.replace(/^===\s*/, ""),
    }),
    onSome: ([, hours = "0", minutes = "0", rest = ""]) => {
      const said = SAID.exec(rest);

      return {
        minute: Option.some(Number(hours) * 60 + Number(minutes)),
        nick: Option.getOrElse(
          Option.orElse(nickOf(said), () => nickOf(ACTION.exec(rest))),
          () => "system",
        ),
        text: said === null ? rest : (said[2] ?? ""),
      };
    },
  });

export const parseIrcLinks = (annotation: string) =>
  Array.filterMap(String.split(annotation, "\n"), (line): Option.Option<IrcLink> => {
    const numbers = Array.filterMap(String.split(String.trim(line), /\s+/), (token) =>
      /^\d+$/.test(token) ? Option.some(Number(token)) : Option.none(),
    );

    if (!Array.isNonEmptyReadonlyArray(numbers)) return Option.none();

    const child = Math.max(...numbers);

    return Option.some({ child, parents: Array.filter(numbers, (value) => value !== child) });
  });

export const linkComponents = (links: ReadonlyArray<IrcLink>) =>
  Array.reduce(
    Array.flatMap(links, ({ child, parents }) =>
      Array.map(
        Array.match(parents, { onEmpty: () => [child], onNonEmpty: (all) => all }),
        (parent) => [parent, child] as const,
      ),
    ),
    new Map<number, number>(),
    (components, [left, right]) => {
      const leftRoot = components.get(left) ?? left;
      const rightRoot = components.get(right) ?? right;
      const root = Math.min(leftRoot, rightRoot);
      const relabelled = Array.map(Array.fromIterable(components), ([node, current]) =>
        current === leftRoot || current === rightRoot
          ? ([node, root] as const)
          : ([node, current] as const),
      );

      return new Map([...relabelled, [left, root], [right, root]]);
    },
  );

const twelveHourClock = (clocks: ReadonlyArray<number>) =>
  Array.isNonEmptyReadonlyArray(clocks) &&
  Array.reduce(clocks, 0, (high, clock) => Math.max(high, clock)) < (HALF_DAY_HOURS + 1) * 60;

export const minutesWithRollover = (lines: ReadonlyArray<IrcLine>) => {
  const clocks = Array.getSomes(Array.map(lines, ({ minute }) => minute));
  const twelveHour = twelveHourClock(clocks);
  const step = twelveHour ? HALF_DAY_HOURS * 60 : DAY_MINUTES;
  const normalize = (minute: number) => (twelveHour ? minute % (HALF_DAY_HOURS * 60) : minute);
  const first = Option.getOrElse(Option.map(Array.head(clocks), normalize), () => 0);

  return Array.mapAccum(
    lines,
    { previous: Option.none<number>(), offset: 0, last: first },
    (state, { minute }) =>
      Option.match(minute, {
        onNone: () => [state, state.last] as const,
        onSome: (raw) => {
          const clock = normalize(raw);
          const offset = Option.exists(state.previous, (previous) => clock < previous)
            ? state.offset + step
            : state.offset;
          const value = clock + offset;

          return [{ previous: Option.some(clock), offset, last: value }, value] as const;
        },
      }),
  )[1];
};

const spreadWithinMinutes = (minutes: ReadonlyArray<number>) =>
  pipe(
    Array.map(minutes, (minute, position) => ({ minute, position })),
    Array.groupBy(({ minute }) => `m${minute}`),
    Record.values,
    Array.flatMap((group) =>
      Array.map(
        group,
        ({ minute, position }, slot) =>
          [position, minute * MINUTE_MS + Math.floor((slot * MINUTE_MS) / group.length)] as const,
      ),
    ),
    (entries) => new Map(entries),
  );

const isoAt = (date: string, minute: number) =>
  new Date(Date.parse(`${date}T00:00:00.000Z`) + minute * MINUTE_MS).toISOString();

const invalid = (file: string, issues: ReadonlyArray<string>) =>
  new IrcConvertError({ file, issues });

const IRC_SCRIPT_PREFIX = /^irc-(?:train|dev|test)-/;

export const ircScriptId = (split: IrcSplit, name: string) =>
  `irc-${split}-${name.toLowerCase().replace(/[^a-z0-9._-]/g, "-")}`;

export const ircStemOf = (scriptId: string) => scriptId.replace(IRC_SCRIPT_PREFIX, "");

export const convertIrcFile = (source: IrcSource) => {
  const file = `${source.split}/${source.name}`;
  const date = source.name.slice(0, 10);
  const lines = Array.map(
    Array.filter(String.split(source.ascii, "\n"), String.isNonEmpty),
    parseIrcLine,
  );
  const minutes = minutesWithRollover(lines);
  const links = parseIrcLinks(source.annotation);
  const components = linkComponents(links);
  const annotated = Array.filterMap(
    Array.sort(Array.dedupe(Array.map(links, ({ child }) => child)), Order.number),
    (index) =>
      Option.map(Array.get(lines, index), (line) => ({
        index,
        line,
        minute: minutes[index] ?? 0,
        key: `c${components.get(index) ?? index}`,
      })),
  );
  const firstMinute = Option.getOrElse(
    Option.map(Array.head(annotated), ({ minute }) => minute),
    () => 0,
  );
  const offsets = spreadWithinMinutes(Array.map(annotated, ({ minute }) => minute - firstMinute));
  const nicks = Array.dedupe(Array.map(annotated, ({ line }) => line.nick));
  const ids = new Map(Array.map(nicks, (nick, position) => [nick, `u${position + 1}`] as const));
  const keys = Array.dedupe(Array.map(annotated, ({ key }) => key));
  const events = Array.map(annotated, ({ index, line, key }, position): ScriptMessage => {
    const authorId = ids.get(line.nick) ?? "u0";
    const addressed = pipe(
      nickOf(ADDRESSED.exec(line.text)),
      Option.flatMap((nick) => Option.fromNullable(ids.get(nick))),
      Option.filter((id) => id !== authorId),
    );

    return {
      kind: "message",
      id: `l${index}`,
      atMs: offsets.get(position) ?? 0,
      circleId: "ubuntu",
      authorId,
      text: line.text,
      pane: false,
      mentions: Option.toArray(addressed),
      references: [],
      attachments: [],
      gold: key,
      hard: false,
    };
  });

  return pipe(
    Schema.decodeUnknownEither(ChatScriptSchema)({
      id: ircScriptId(source.split, source.name),
      title: `Ubuntu IRC ${source.split} ${source.name}`,
      description:
        "An annotated #ubuntu window from Kummerfeld et al. 2019; conversations are connected components of the reply links.",
      startAt: isoAt(date, firstMinute),
      circles: [{ id: "ubuntu", name: "#ubuntu", source: "native" }],
      people: Array.map(nicks, (nick) => ({
        id: ids.get(nick) ?? "u0",
        name: nick,
        kind: "member",
      })),
      conversations: Array.map(keys, (key, position) => ({
        key,
        circleId: "ubuntu",
        title: `#ubuntu ${date} thread ${position + 1}`,
      })),
      events,
      expectations: { status: [], agreed: [], proactive: [] },
      mistakes: [],
    }),
    Either.mapLeft((error) => invalid(file, [ParseResult.TreeFormatter.formatErrorSync(error)])),
    Either.flatMap((script) =>
      Either.mapLeft(validateScript(script), ({ issues }) => invalid(file, issues)),
    ),
  );
};
