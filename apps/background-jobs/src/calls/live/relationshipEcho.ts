import type { CallEchoWire } from "@reintersect/effect/schema/callLive";
import type { RoomRelationship, RoomStatement } from "./relationshipReads";
import type { LiveTranscriptSegment, OnLiveSegmentOptions } from "./types";
import { parseCallIdentity } from "@reintersect/effect/calls";
import { Array, HashSet, Option, pipe } from "effect";
import { debriefContentTokens } from "#calls/debrief/tokens";
import { safeText } from "#memory/callTurns";
import { ECHO_MIN_WINDOW_CHARS, ECHO_WINDOW_MS } from "./constants";
import { consistencyCopy, echoIdFor, figureCopy } from "./echoCopy";
import { numbersDisagree, spokenNumbers } from "./spokenNumbers";

const TOPIC_COVERAGE = 0.6;

const TOLD_LEAD = /^we told\s+/iu;

const REGEXP_SPECIAL = /[.*+?^${}()|[\]\\]/gu;

const WHITESPACE = /\s+/u;

const GENERIC_TOPIC_TOKENS = HashSet.make(
  "rate",
  "price",
  "cost",
  "fee",
  "value",
  "amount",
  "total",
  "number",
  "count",
  "percent",
  "percentage",
  "month",
  "monthly",
  "year",
  "yearly",
  "annual",
  "week",
  "weekly",
  "level",
);

export const recentSegments = ({ segment, window }: OnLiveSegmentOptions) =>
  pipe(
    Array.some(window, ({ id }) => id === segment.id) ? window : Array.append(window, segment),
    Array.filter(({ endMs, final }) => final && endMs >= segment.endMs - ECHO_WINDOW_MS),
  );

const spokenText = (segments: ReadonlyArray<LiveTranscriptSegment>) =>
  pipe(
    segments,
    Array.map(({ text }) => text),
    Array.join(" "),
    safeText,
  );

const distinctive = (tokens: HashSet.HashSet<string>) => {
  const kept = HashSet.difference(tokens, GENERIC_TOPIC_TOKENS);

  return HashSet.size(kept) === 0 ? tokens : kept;
};

const coversTopic = (spoken: HashSet.HashSet<string>, topic: HashSet.HashSet<string>) => {
  const size = HashSet.size(topic);
  const shared = HashSet.size(HashSet.intersection(topic, spoken));

  return size > 0 && shared >= (size <= 2 ? size : Math.ceil(size * TOPIC_COVERAGE));
};

const firstName = (name: string) =>
  pipe(
    name.trim().split(WHITESPACE),
    Array.head,
    Option.getOrElse(() => name.trim()),
  );

const figureValue = ({ label, text }: Pick<RoomStatement, "label" | "text">) =>
  pipe(
    Option.fromNullable(label),
    Option.flatMap((found) =>
      Option.fromNullable(
        new RegExp(`${found.replace(REGEXP_SPECIAL, "\\$&")} is (.+)$`, "iu").exec(text)?.[1],
      ),
    ),
    Option.map((value) => value.trim()),
    Option.filter((value) => value.length > 0),
  );

const toldTopic = ({ company, label, text }: RoomStatement) => {
  if (label !== null) return debriefContentTokens(label);

  const told = text.replace(TOLD_LEAD, "");
  const about =
    company !== null && told.toLowerCase().startsWith(company.toLowerCase())
      ? told.slice(company.length)
      : told;

  return debriefContentTokens(about);
};

interface StatementEchoOptions {
  readonly callId: string;
  readonly kind: "figure" | "consistency";
  readonly statement: RoomStatement;
  readonly text: string;
}

const statementEcho = ({ callId, kind, statement, text }: StatementEchoOptions): CallEchoWire => ({
  id: echoIdFor({ callId, kind, sourceId: statement.memoryId }),
  kind,
  text,
  quote: statement.citation.quote,
  permalink: statement.citation.permalink,
  observedAt: statement.citation.observedAt,
  sourceLabel: statement.citation.sourceLabel,
  memberId: null,
  action: null,
  atMs: null,
});

interface GateOptions {
  readonly alreadyEchoed: HashSet.HashSet<string>;
  readonly event: OnLiveSegmentOptions;
  readonly room: RoomRelationship;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
}

const unechoed =
  ({ alreadyEchoed, event }: GateOptions, kind: StatementEchoOptions["kind"]) =>
  (statements: ReadonlyArray<RoomStatement>) =>
    Array.filter(
      statements,
      (statement) =>
        !HashSet.has(
          alreadyEchoed,
          echoIdFor({ callId: event.callId, kind, sourceId: statement.memoryId }),
        ),
    );

const figureEcho = (options: GateOptions) => {
  const spoken = debriefContentTokens(spokenText(options.segments));

  return pipe(
    options.room.figures,
    unechoed(options, "figure"),
    Array.filterMap((statement) =>
      pipe(
        Option.all({
          label: Option.fromNullable(statement.label),
          value: figureValue(statement),
          who: Option.map(Option.fromNullable(statement.person ?? statement.company), firstName),
        }),
        Option.filter(({ label }) => coversTopic(spoken, distinctive(debriefContentTokens(label)))),
        Option.map(({ value, who }) =>
          statementEcho({
            callId: options.event.callId,
            kind: "figure",
            statement,
            text: figureCopy({ who, value }),
          }),
        ),
      ),
    ),
    Array.head,
  );
};

const consistencyEcho = (options: GateOptions) => {
  const { event, room } = options;
  const speaker = event.segment.participantIdentity;
  const own = Array.filter(options.segments, (line) => line.participantIdentity === speaker);
  const said = spokenNumbers(event.segment.text);
  const spoken = debriefContentTokens(spokenText(own));
  const statedByMember =
    (event.segment.memberId ?? null) !== null ||
    Option.exists(parseCallIdentity(speaker), ({ kind }) => kind === "member");

  if (!(room.consistency && statedByMember) || said.length === 0) return Option.none();

  return pipe(
    room.told,
    unechoed(options, "consistency"),
    Array.filter(
      (statement) =>
        coversTopic(spoken, distinctive(toldTopic(statement))) &&
        numbersDisagree({ said, before: spokenNumbers(statement.text) }),
    ),
    Array.head,
    Option.map((statement) =>
      statementEcho({
        callId: event.callId,
        kind: "consistency",
        statement,
        text: consistencyCopy(statement.text),
      }),
    ),
  );
};

export interface RelationshipEchoOptions {
  readonly alreadyEchoed: HashSet.HashSet<string>;
  readonly event: OnLiveSegmentOptions;
  readonly room: RoomRelationship;
}

export const relationshipEcho = (options: RelationshipEchoOptions) => {
  const segments = recentSegments(options.event);
  const gate = { ...options, segments };

  if (spokenText(segments).length < ECHO_MIN_WINDOW_CHARS) return Option.none<CallEchoWire>();

  return Option.orElse(consistencyEcho(gate), () => figureEcho(gate));
};
