import type { ChatScript, FakeStructuringEvent } from "@reintersect/chat-structuring";
import type {
  ReplayCirclePlan,
  ReplayClockOptions,
  ReplayIdentity,
  ReplayMention,
  ReplayPerson,
  ReplayRequest,
  ReplaySpeed,
  ReplayStep,
  ReplayStepsOptions,
} from "#circleChat/replay/types";
import {
  documentNode,
  paragraphNode,
  personMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { CIRCLE_CHAT_PLACEMENT_LIMIT } from "@reintersect/zero/mutations";
import { Array, Either, Option, Order, ParseResult, pipe, Schema } from "effect";
import { ReplayArgumentsError } from "#circleChat/replay/errors";
import {
  REPLAY_REFERENCE_PATTERN,
  replayReferenceNode,
  withoutUnknownReferences,
} from "#circleChat/replay/references";

export const REPLAY_ADMIN_EMAIL = "brunost.john@icloud.com";
export const REPLAY_EMAIL_DOMAIN = "chat-replay.test";
export const REPLAY_DESCRIPTION_PREFIX = "chat:replay";
export const STRUCTURE_BATCH_WINDOW_MS = 2000;

const REPLAY_EMOJI = "🎬";
const SLUG_PATTERN = /^[a-zA-Z0-9_-]+$/;
const FLAG_PATTERN = /^--([a-z]+)(?:=(.*))?$/;
const SPEED_FACTOR: Record<Exclude<ReplaySpeed, "instant">, number> = { "1x": 1, "4x": 4 };

const ReplayFlagsSchema = Schema.Struct({
  speed: Schema.optionalWith(Schema.Literal("instant", "1x", "4x"), {
    default: () => "instant" as const,
  }),
  structurer: Schema.optionalWith(Schema.Literal("scripted", "none", "real"), {
    default: () => "scripted" as const,
  }),
  circle: Schema.optionalWith(Schema.String.pipe(Schema.pattern(SLUG_PATTERN)), { as: "Option" }),
  fresh: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
  as: Schema.optionalWith(Schema.String, { as: "Option" }),
  seed: Schema.optionalWith(Schema.NumberFromString.pipe(Schema.int()), { default: () => 1 }),
  deferred: Schema.optionalWith(Schema.Literal("run", "skip"), { default: () => "run" as const }),
  help: Schema.optionalWith(Schema.BooleanFromString, { default: () => false }),
});

const flagEntry = (argument: string) =>
  Option.match(Option.fromNullable(FLAG_PATTERN.exec(argument)), {
    onNone: () =>
      Either.left(new ReplayArgumentsError({ message: `Unrecognised argument ${argument}` })),
    onSome: ([, name = "", value]) => Either.right([name, value ?? "true"] as const),
  });

const decodeFlags = (entries: ReadonlyArray<readonly [string, string]>) =>
  Schema.decodeUnknownEither(ReplayFlagsSchema, { onExcessProperty: "error" })(
    Object.fromEntries(entries),
  ).pipe(
    Either.mapLeft(
      (error) =>
        new ReplayArgumentsError({ message: ParseResult.TreeFormatter.formatErrorSync(error) }),
    ),
  );

export const parseReplayArgs = (argv: ReadonlyArray<string>) =>
  Either.gen(function* () {
    const [positionals, flagArguments] = Array.partition(argv, (argument) =>
      argument.startsWith("--"),
    );
    const flags = yield* Either.all(Array.map(flagArguments, flagEntry)).pipe(
      Either.flatMap(decodeFlags),
    );

    if (positionals.length > 1) {
      return yield* Either.left(
        new ReplayArgumentsError({ message: "Pass exactly one script id" }),
      );
    }

    return Option.match(Array.head(positionals), {
      onNone: (): ReplayRequest => ({ kind: "help" }),
      onSome: (scriptId): ReplayRequest =>
        flags.help
          ? { kind: "help" }
          : {
              kind: "run",
              options: {
                scriptId,
                speed: flags.speed,
                structurer: flags.structurer,
                circleSlug: flags.circle,
                fresh: flags.fresh,
                asPersonId: flags.as,
                seed: flags.seed,
                deferred: flags.deferred,
              },
            },
    });
  });

interface ReplayPeopleOptions {
  readonly script: ChatScript;
  readonly asPersonId: Option.Option<string>;
}

const identityFor = (
  person: ChatScript["people"][number],
  asPersonId: Option.Option<string>,
): ReplayIdentity => {
  if (person.kind === "agent") return { kind: "agent" };
  if (Option.contains(asPersonId, person.id)) return { kind: "admin" };

  return { kind: "replay", email: `${person.id}@${REPLAY_EMAIL_DOMAIN}` };
};

export const replayPeople = ({ script, asPersonId }: ReplayPeopleOptions) => {
  const humans = Array.filter(script.people, ({ kind }) => kind !== "agent");
  const unknown = Option.filter(
    asPersonId,
    (personId) => !Array.some(humans, ({ id }) => id === personId),
  );

  return Option.match(unknown, {
    onSome: (personId) =>
      Either.left(
        new ReplayArgumentsError({
          message: `--as=${personId} must name one of: ${Array.map(humans, ({ id }) => id).join(", ")}`,
        }),
      ),
    onNone: () =>
      Either.right(
        Array.map(
          script.people,
          (person): ReplayPerson => ({
            personId: person.id,
            name: person.name,
            identity: identityFor(person, asPersonId),
          }),
        ),
      ),
  });
};

interface ReplayCircleOptions {
  readonly script: ChatScript;
  readonly slug: Option.Option<string>;
}

export const replayCircle = ({ script, slug }: ReplayCircleOptions): ReplayCirclePlan => ({
  slug: Option.getOrElse(slug, () => `replay-${script.id.replaceAll(".", "-")}`),
  name: script.title,
  emoji: REPLAY_EMOJI,
  description: `${REPLAY_DESCRIPTION_PREFIX} ${script.id}`,
});

export const isReplayCircle = (description: string | null) =>
  description?.startsWith(REPLAY_DESCRIPTION_PREFIX) === true;

type TimelineItem =
  | { readonly rank: 0; readonly step: ReplayStep }
  | { readonly rank: 1; readonly atMs: number; readonly event: FakeStructuringEvent };

const timelineOrder = Order.combine(
  Order.mapInput(Order.number, (item: TimelineItem) =>
    item.rank === 0 ? item.step.atMs : item.atMs,
  ),
  Order.mapInput(Order.number, (item: TimelineItem) => item.rank),
);

const appendStructure = (
  steps: ReadonlyArray<ReplayStep>,
  item: Extract<TimelineItem, { readonly rank: 1 }>,
): ReadonlyArray<ReplayStep> =>
  pipe(
    Array.last(steps),
    Option.filter(
      (last): last is Extract<ReplayStep, { readonly kind: "structure" }> =>
        last.kind === "structure" &&
        item.atMs - last.atMs <= STRUCTURE_BATCH_WINDOW_MS &&
        last.events.length < CIRCLE_CHAT_PLACEMENT_LIMIT,
    ),
    Option.match({
      onNone: () =>
        Array.append(steps, { kind: "structure", atMs: item.atMs, events: [item.event] }),
      onSome: (last) =>
        Array.append(Array.dropRight(steps, 1), {
          ...last,
          events: Array.append(last.events, item.event),
        }),
    }),
  );

const NO_STEPS: ReadonlyArray<ReplayStep> = [];

export const replaySteps = ({ script, structure }: ReplayStepsOptions) =>
  Array.reduce(
    Array.sort(
      [
        ...Array.map(
          script.events,
          (event): TimelineItem => ({
            rank: 0,
            step: { kind: "script", atMs: event.atMs, event },
          }),
        ),
        ...Array.map(structure, (event): TimelineItem => ({ rank: 1, atMs: event.atMs, event })),
      ],
      timelineOrder,
    ),
    NO_STEPS,
    (steps, item) =>
      item.rank === 0 ? Array.append(steps, item.step) : appendStructure(steps, item),
  );

export const lastStepAtMs = (steps: ReadonlyArray<ReplayStep>) =>
  Array.reduce(steps, 0, (latest, { atMs }) => Math.max(latest, atMs));

export const replayClockMs =
  ({ speed, startedAtMs, lastAtMs }: ReplayClockOptions) =>
  (atMs: number) =>
    speed === "instant"
      ? startedAtMs - lastAtMs + atMs
      : startedAtMs + Math.round(atMs / SPEED_FACTOR[speed]);

const escapePattern = (text: string) => text.replaceAll(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface ReplayMessageDocumentOptions {
  readonly text: string;
  readonly mentions: ReadonlyArray<ReplayMention>;
}

export const replayMessageDocument = ({ text, mentions }: ReplayMessageDocumentOptions) => {
  const byToken = new Map<string, (typeof mentions)[number]>(
    Array.map(mentions, (mention) => [`@${mention.name}`, mention]),
  );
  const pattern = new RegExp(
    `(${Array.join(
      [REPLAY_REFERENCE_PATTERN, ...Array.map(mentions, ({ name }) => escapePattern(`@${name}`))],
      "|",
    )})`,
  );
  const segmentNode = (segment: string) =>
    pipe(
      replayReferenceNode(segment),
      Option.orElse(() =>
        Option.map(Option.fromNullable(byToken.get(segment)), ({ memberId, name }) =>
          personMentionNode(memberId, name),
        ),
      ),
      Option.getOrElse(() => textNode(segment)),
    );
  const lineContent = (line: string) =>
    pipe(
      withoutUnknownReferences(line).split(pattern),
      Array.filter((segment) => segment !== ""),
      Array.map(segmentNode),
    );

  return documentNode(Array.map(text.split("\n"), (line) => paragraphNode(lineContent(line))));
};
