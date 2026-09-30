import type { CallAgendaItemWire } from "@reintersect/effect/schema";
import type { AgendaIndex } from "./agendaStore";
import type { LiveTranscriptSegment } from "./types";
import { memoryTokens, tokenJaccard } from "@reintersect/agent-memory";
import {
  buildCallAgendaCheckPrompt,
  CALL_AGENDA_CHECK_COVERED,
} from "@reintersect/agent-memory/prompts";
import { Array, Duration, Effect, HashMap, HashSet, Option, Order, pipe, String } from "effect";
import { safeText } from "#memory/callTurns";
import { spendAgendaCheck } from "./agendaStore";
import { ECHO_MIN_WINDOW_CHARS } from "./constants";
import { CallHeadlineModel } from "./headlineModel";

export const AGENDA_CANDIDATE_LIMIT = 3;
export const AGENDA_MIN_JACCARD = 0.15;
export const AGENDA_QUOTE_MIN_WORDS = 3;
export const AGENDA_COVERED_QUOTE_MAX_CHARS = 240;
export const AGENDA_CHECK_TIMEOUT = Duration.millis(3500);

const CURLY_SINGLE = /[\u2018\u2019]/gu;
const CURLY_DOUBLE = /[\u201C\u201D]/gu;
const WHITESPACE_RUN = /\s+/gu;
const EDGE_PUNCTUATION = /^[\s"'`.,!?;:…-]+|[\s"'`.,!?;:…-]+$/gu;
const COVERED_LINE = new RegExp(`^${CALL_AGENDA_CHECK_COVERED}\\s+(\\S+)\\s*\\|\\s*(.+)$`, "iu");

export interface AgendaTick {
  readonly itemId: string;
  readonly seq: number;
  readonly quote: string;
}

interface ScoredCandidate {
  readonly item: CallAgendaItemWire;
  readonly shared: number;
  readonly jaccard: number;
}

const byStrength = Order.combine(
  Order.reverse(Order.mapInput(Order.number, ({ shared }: ScoredCandidate) => shared)),
  Order.reverse(Order.mapInput(Order.number, ({ jaccard }: ScoredCandidate) => jaccard)),
);

export const quotableFinals = (segments: ReadonlyArray<LiveTranscriptSegment>) =>
  Array.filter(segments, ({ final, seq }) => final && seq >= 0);

export interface AgendaCandidatesOptions {
  readonly items: ReadonlyArray<CallAgendaItemWire>;
  readonly index: AgendaIndex;
  readonly confirmed: ReadonlyArray<string>;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
}

export const agendaCandidates = ({ items, index, confirmed, finals }: AgendaCandidatesOptions) => {
  const named = HashSet.fromIterable(confirmed);
  const lines = Array.map(finals, ({ text }) => memoryTokens(text));

  return pipe(
    items,
    Array.filter(({ coveredAt, kind }) => coveredAt === null && kind !== "promise"),
    Array.map((item): ScoredCandidate => {
      const itemTokens = memoryTokens(item.text);

      return {
        item,
        shared: Array.filter(index[item.id] ?? [], (name) => HashSet.has(named, name)).length,
        jaccard: Array.reduce(lines, 0, (best, line) =>
          Math.max(best, tokenJaccard(itemTokens, line)),
        ),
      };
    }),
    Array.filter(({ jaccard, shared }) => shared > 0 || jaccard >= AGENDA_MIN_JACCARD),
    Array.sort(byStrength),
    Array.take(AGENDA_CANDIDATE_LIMIT),
    Array.map(({ item }) => item),
  );
};

export interface CoveredClaim {
  readonly handle: string;
  readonly quote: string;
}

export const parseAgendaCheck = (text: string) =>
  pipe(
    text.split("\n"),
    Array.filterMap((line) =>
      pipe(
        Option.fromNullable(COVERED_LINE.exec(line.trim())),
        Option.map(([, handle = "", quote = ""]): CoveredClaim => ({ handle, quote })),
      ),
    ),
  );

export const normalizeSpoken = (text: string) =>
  text
    .replace(CURLY_SINGLE, "'")
    .replace(CURLY_DOUBLE, '"')
    .toLowerCase()
    .replace(WHITESPACE_RUN, " ")
    .replace(EDGE_PUNCTUATION, "")
    .trim();

export interface GroundQuoteOptions {
  readonly quote: string;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
}

export const groundQuote = ({ quote, finals }: GroundQuoteOptions) => {
  const needle = normalizeSpoken(quote);

  if (needle.split(" ").filter(String.isNonEmpty).length < AGENDA_QUOTE_MIN_WORDS) {
    return Option.none<LiveTranscriptSegment>();
  }

  return Array.findFirst(finals, ({ text }) => normalizeSpoken(text).includes(needle));
};

export interface GroundTicksOptions {
  readonly answer: string;
  readonly handles: HashMap.HashMap<string, string>;
  readonly finals: ReadonlyArray<LiveTranscriptSegment>;
}

export const groundTicks = ({ answer, handles, finals }: GroundTicksOptions) =>
  pipe(
    parseAgendaCheck(answer),
    Array.filterMap(({ handle, quote }) =>
      Option.all({
        itemId: HashMap.get(handles, handle.toLowerCase()),
        segment: groundQuote({ quote, finals }),
      }),
    ),
    Array.dedupeWith((left, right) => left.itemId === right.itemId),
    Array.map(
      ({ itemId, segment }): AgendaTick => ({
        itemId,
        seq: segment.seq,
        quote: safeText(segment.text).slice(0, AGENDA_COVERED_QUOTE_MAX_CHARS),
      }),
    ),
  );

export interface CheckAgendaOptions {
  readonly callId: string;
  readonly items: ReadonlyArray<CallAgendaItemWire>;
  readonly index: AgendaIndex;
  readonly confirmed: ReadonlyArray<string>;
  readonly segments: ReadonlyArray<LiveTranscriptSegment>;
}

export const checkAgenda = Effect.fn("calls.live.agenda.check")(
  function* ({ callId, items, index, confirmed, segments }: CheckAgendaOptions) {
    const model = yield* CallHeadlineModel;

    const finals = quotableFinals(segments);
    const minute = safeText(Array.map(finals, ({ text }) => text).join(" "));

    if (minute.length < ECHO_MIN_WINDOW_CHARS) return Array.empty<AgendaTick>();

    const candidates = agendaCandidates({ items, index, confirmed, finals });

    if (!Array.isNonEmptyReadonlyArray(candidates)) return Array.empty<AgendaTick>();
    if (!(yield* spendAgendaCheck(callId))) return Array.empty<AgendaTick>();

    const handled = Array.map(candidates, (item, position) => ({
      handle: `i${position + 1}`,
      item,
    }));
    const answer = yield* model
      .generate(
        buildCallAgendaCheckPrompt({
          items: Array.map(handled, ({ handle, item }) => ({ id: handle, text: item.text })),
          lines: Array.map(finals, ({ name, text }) => ({ name, text: safeText(text) })),
        }),
      )
      .pipe(Effect.timeout(AGENDA_CHECK_TIMEOUT));

    return groundTicks({
      answer,
      handles: HashMap.fromIterable(
        Array.map(handled, ({ handle, item }) => [handle, item.id] as const),
      ),
      finals,
    });
  },
  (effect, { callId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Could not check the live agenda", { callId, cause }).pipe(
          Effect.as(Array.empty<AgendaTick>()),
        ),
      ),
    ),
);
