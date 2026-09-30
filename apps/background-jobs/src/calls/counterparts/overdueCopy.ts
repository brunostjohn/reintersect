import { Array, Option, pipe } from "effect";

const WEEKDAY = new Intl.DateTimeFormat("en-US", { weekday: "long", timeZone: "UTC" });

const UNNAMED_PROMISE = "A promise from a call";

const PROMISER_ENTITY_TYPES = ["organisation", "person"] as const;

export interface PromiserEntity {
  readonly name: string;
  readonly type: string;
}

export const promiserOf = (entities: ReadonlyArray<PromiserEntity>) =>
  pipe(
    PROMISER_ENTITY_TYPES,
    Array.findFirst((type) => Array.findFirst(entities, (entity) => entity.type === type)),
    Option.map(({ name }) => name),
  );

export const possessive = (name: string) => (name.endsWith("s") ? `${name}’` : `${name}’s`);

export interface CounterpartPromiseOverdueSubjectOptions {
  readonly dueAt: Date;
  readonly late: number;
  readonly promiser: Option.Option<string>;
}

export const counterpartPromiseOverdueSubject = ({
  dueAt,
  late,
  promiser,
}: CounterpartPromiseOverdueSubjectOptions) => {
  const when = late <= 1 ? "yesterday" : `on ${WEEKDAY.format(dueAt)}`;

  return Option.match(promiser, {
    onNone: () => `${UNNAMED_PROMISE} was due ${when}`,
    onSome: (name) => `${possessive(name)} promise was due ${when}`,
  });
};
