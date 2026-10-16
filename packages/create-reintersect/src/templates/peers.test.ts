import type { Stack } from "#types";
import { FileSystem, Path } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { Array, Effect, Match, Option, Order, pipe, Record, Schema } from "effect";
import { ALL_STACKS, stackLabel, testPlan } from "#testFixtures";
import { packageJson } from "./manifests";

const PACKAGE_ROOT = new URL("../..", import.meta.url);

const NOT_INSTALLED_IN_WORKSPACE = ["next", "react-dom"];

const COMPARATOR =
  /^(\^|~|>=|<=|>|<|=)?v?(\d+|[xX*])(?:\.(\d+|[xX*]))?(?:\.(\d+|[xX*]))?(?:-[\w.-]+)?$/u;

const DependencyMapSchema = Schema.Record({ key: Schema.String, value: Schema.String });

const TemplateManifestSchema = Schema.parseJson(
  Schema.Struct({ dependencies: DependencyMapSchema, devDependencies: DependencyMapSchema }),
);

const InstalledManifestSchema = Schema.parseJson(
  Schema.Struct({
    version: Schema.String,
    peerDependencies: Schema.optionalWith(DependencyMapSchema, { default: () => ({}) }),
  }),
);

type Version = ReadonlyArray<number>;

interface Bound {
  readonly version: Version;
  readonly inclusive: boolean;
}

interface Interval {
  readonly lower: Option.Option<Bound>;
  readonly upper: Option.Option<Bound>;
}

interface InstalledPackage {
  readonly name: string;
  readonly directory: string;
  readonly peers: Readonly<Record<string, string>>;
}

const ANY: Interval = { lower: Option.none(), upper: Option.none() };

const byVersion = Order.mapInput(Order.array(Order.number), (bound: Bound) => bound.version);

const lowerOrder = Order.combine(
  byVersion,
  Order.mapInput(Order.boolean, (bound: Bound) => !bound.inclusive),
);

const upperOrder = Order.combine(
  byVersion,
  Order.mapInput(Order.boolean, (bound: Bound) => bound.inclusive),
);

const boundAt = (parts: Version, inclusive: boolean) =>
  Option.some({ version: [...parts, 0, 0, 0].slice(0, 3), inclusive });

const bumped = (parts: Version, index: number) => [
  ...parts.slice(0, index),
  (parts[index] ?? 0) + 1,
];

const comparatorInterval = (comparator: string) =>
  Option.map(Option.fromNullable(COMPARATOR.exec(comparator)), ([, operator = "", ...raw]) => {
    const parts = Array.map(
      Array.takeWhile(raw, (part) => part !== undefined && /^\d+$/u.test(part)),
      Number,
    );
    const exact = parts.length === 3;
    const last = parts.length - 1;
    const caret = Option.getOrElse(
      Array.findFirstIndex(parts, (part) => part !== 0),
      () => last,
    );

    return Match.value(operator).pipe(
      Match.when(
        () => parts.length === 0,
        (): Interval => ANY,
      ),
      Match.when("^", () => ({
        lower: boundAt(parts, true),
        upper: boundAt(bumped(parts, caret), false),
      })),
      Match.when("~", () => ({
        lower: boundAt(parts, true),
        upper: boundAt(bumped(parts, Math.min(1, last)), false),
      })),
      Match.when(">=", () => ({ lower: boundAt(parts, true), upper: Option.none() })),
      Match.when(">", () => ({
        lower: exact ? boundAt(parts, false) : boundAt(bumped(parts, last), true),
        upper: Option.none(),
      })),
      Match.when("<", () => ({ lower: Option.none(), upper: boundAt(parts, false) })),
      Match.when("<=", () => ({
        lower: Option.none(),
        upper: exact ? boundAt(parts, true) : boundAt(bumped(parts, last), false),
      })),
      Match.orElse(() => ({
        lower: boundAt(parts, true),
        upper: exact ? boundAt(parts, true) : boundAt(bumped(parts, last), false),
      })),
    );
  });

const tightest = (bounds: ReadonlyArray<Option.Option<Bound>>, order: Order.Order<Bound>) =>
  Array.match(Array.getSomes(bounds), {
    onEmpty: () => Option.none<Bound>(),
    onNonEmpty: (present) => Option.some(Array.max(present, order)),
  });

const intersection = (intervals: ReadonlyArray<Interval>): Interval => ({
  lower: tightest(
    Array.map(intervals, ({ lower }) => lower),
    lowerOrder,
  ),
  upper: tightest(
    Array.map(intervals, ({ upper }) => upper),
    Order.reverse(upperOrder),
  ),
});

const rangeIntervals = (range: string) =>
  Option.all(
    Array.map(range.split("||"), (set) =>
      Option.map(
        Option.all(
          Array.map(
            Array.filter(
              set
                .replace(/(\^|~|>=|<=|>|<|=)\s+/gu, "$1")
                .trim()
                .split(/\s+/u),
              (comparator) => comparator.length > 0,
            ),
            comparatorInterval,
          ),
        ),
        intersection,
      ),
    ),
  );

const covers = (outer: Interval, inner: Interval) =>
  Option.match(outer.lower, {
    onNone: () => true,
    onSome: (limit) => Option.exists(inner.lower, (own) => lowerOrder(own, limit) >= 0),
  }) &&
  Option.match(outer.upper, {
    onNone: () => true,
    onSome: (limit) => Option.exists(inner.upper, (own) => upperOrder(own, limit) <= 0),
  });

const pinFits = (pin: string, range: string) =>
  Option.map(
    Option.all([Option.flatMap(rangeIntervals(pin), Array.head), rangeIntervals(range)]),
    ([pinned, accepted]) => Array.some(accepted, (interval) => covers(interval, pinned)),
  );

const readManifest = Effect.fn("peers.readManifest")(function* (directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  return yield* Schema.decodeUnknown(InstalledManifestSchema)(
    yield* fs.readFileString(path.join(directory, "package.json")),
  );
});

const installedPackage = Effect.fn("peers.installedPackage")(function* (name: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const root = yield* path.fromFileUrl(PACKAGE_ROOT);
  const sdk = yield* fs.realPath(path.join(root, "node_modules", "@reintersect", "sdk"));
  const directory = yield* Effect.findFirst(
    Array.map([root, sdk], (parent) => path.join(parent, "node_modules", name)),
    (candidate) => fs.exists(path.join(candidate, "package.json")),
  );

  return yield* Option.match(directory, {
    onNone: () => Effect.succeed(Option.none<InstalledPackage>()),
    onSome: (found) =>
      Effect.map(readManifest(found), ({ peerDependencies }) =>
        Option.some({ name, directory: found, peers: peerDependencies }),
      ),
  });
});

interface PeerRequirement {
  readonly peer: string;
  readonly range: string;
  readonly pin: string;
}

const declaredRange = Effect.fn("peers.declaredRange")(function* (
  declarer: InstalledPackage,
  { peer, range }: PeerRequirement,
) {
  const path = yield* Path.Path;

  return range.startsWith("catalog:")
    ? (yield* readManifest(path.join(declarer.directory, "node_modules", peer))).version
    : range;
});

const stackPeers = Effect.fn("peers.stack")(function* (stack: Stack) {
  const { dependencies, devDependencies } = yield* Schema.decodeUnknown(TemplateManifestSchema)(
    packageJson(testPlan({ stack })),
  );
  const pinned = { ...dependencies, ...devDependencies };

  const installed = yield* Effect.forEach(Record.keys(pinned), (name) =>
    Effect.map(installedPackage(name), (found) => [name, found] as const),
  );
  const conflicts = yield* Effect.forEach(
    Array.getSomes(Array.map(installed, ([, found]) => found)),
    (declarer) =>
      Effect.forEach(
        Array.filterMap(Record.toEntries(declarer.peers), ([peer, range]) =>
          Option.map(Record.get(pinned, peer), (pin): PeerRequirement => ({ peer, range, pin })),
        ),
        (requirement) =>
          Effect.map(declaredRange(declarer, requirement), (range) =>
            Option.match(pinFits(requirement.pin, range), {
              onNone: () =>
                Option.some(`${declarer.name}: can't read ${requirement.peer}@${range}`),
              onSome: (fits) =>
                Option.liftPredicate(
                  `${declarer.name} wants ${requirement.peer}@${range}, the template pins ${requirement.pin}`,
                  () => !fits,
                ),
            }),
          ),
      ),
  );

  return {
    conflicts: Array.map(
      Array.getSomes(Array.flatten(conflicts)),
      (conflict) => `${stackLabel(stack)}: ${conflict}`,
    ),
    unresolved: Array.filterMap(installed, ([name, found]) =>
      Option.isNone(found) ? Option.some(name) : Option.none(),
    ),
  };
});

describe("peer ranges", () => {
  it("reads npm ranges the way npm does", () => {
    expect(pinFits("^4.1.0", "^3.2.0")).toEqual(Option.some(false));
    expect(pinFits("^3.2.0", "^3.2.0")).toEqual(Option.some(true));
    expect(pinFits("3.22.1", "^3.22.0")).toEqual(Option.some(true));
    expect(pinFits("^24.19.0", "^22.0.0 || >=24.0.0")).toEqual(Option.some(true));
    expect(pinFits("^0.27.0", ">=0.25.0")).toEqual(Option.some(true));
    expect(pinFits("^0.27.0", "^0.25.0")).toEqual(Option.some(false));
    expect(pinFits("^6.0.3", ">=5")).toEqual(Option.some(true));
    expect(pinFits("^5.0.4", ">=5.0.0 <5.1.0")).toEqual(Option.some(false));
    expect(pinFits("^19.2.0", "*")).toEqual(Option.some(true));
    expect(pinFits("^1.0.0", "1.0.0 - 2.0.0")).toEqual(Option.none());
  });

  it.effect("pin every package inside the peer ranges of the packages beside it", () =>
    Effect.gen(function* () {
      const stacks = yield* Effect.forEach(ALL_STACKS, stackPeers);

      expect(Array.flatMap(stacks, ({ conflicts }) => conflicts)).toEqual([]);
      expect(
        pipe(
          Array.flatMap(stacks, ({ unresolved }) => unresolved),
          Array.dedupe,
          Array.sort(Order.string),
        ),
      ).toEqual(NOT_INSTALLED_IN_WORKSPACE);
    }).pipe(Effect.provide(NodeContext.layer)),
  );
});
