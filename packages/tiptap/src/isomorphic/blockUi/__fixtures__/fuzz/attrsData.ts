import type { AttrsGenerator } from "./attrsShared.ts";
import type { FuzzRun } from "./run.ts";
import { Array } from "effect";
import {
  AVATAR_STACK_MAX_PEOPLE,
  METRIC_TREND_MAX_POINTS,
} from "#isomorphic/blockUi/attrs/index.ts";
import {
  CHIP,
  compact,
  DESCRIPTION,
  FILE,
  maybe,
  numbers,
  person,
  SHORT,
  state,
  TITLE,
  UNIT,
  uniqueLabel,
} from "./attrsShared.ts";
import { metricDelta, numberDisplay, numberFor } from "./numbers.ts";

const MIME_TYPES = [
  "application/pdf",
  "application/zip",
  "image/png",
  "text/csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  `application/x-${"a".repeat(98)}`,
];

const PROGRESS_UNITS = ["tasks", "jobs", "checks", "GB", "steps"];

const FILE_SIZES = [0, 1, 1023, 1024, 2_621_440, 7_340_032_000, Number.MAX_SAFE_INTEGER];

const progressAttrs: AttrsGenerator = ({ run }) => {
  const max = maybe(run, 0.5, () =>
    run.chaos ? run.rng.pick([1e-9, 1, 3, 1e300, Number.MAX_SAFE_INTEGER]) : run.rng.int(5, 500),
  );
  const ceiling = max ?? 100;
  const value = run.chaos
    ? run.rng.pick([0, ceiling, ceiling / 2, ceiling * 0.999, ceiling / 3])
    : Math.round(run.rng.next() * ceiling);

  return compact({
    label: maybe(run, 0.7, () => run.text.label(SHORT)),
    value: Math.min(value, ceiling),
    max,
    unit:
      max === undefined
        ? undefined
        : maybe(run, 0.5, () => (run.chaos ? run.text.chaos(UNIT) : run.rng.pick(PROGRESS_UNITS))),
  });
};

const avatarStackAttrs: AttrsGenerator = ({ run }) => {
  const wanted = run.chaos ? run.rng.pick([1, 2, 6, AVATAR_STACK_MAX_PEOPLE]) : run.rng.int(1, 9);
  const people = Array.makeBy(wanted, () => person(run));
  const share = run.profile === "wide" ? 24 : 4;
  const affordable = Math.max(1, Math.floor(run.bytesLeft / share / 120));

  return compact({
    label: maybe(run, 0.6, () => run.text.label(SHORT)),
    people: people.slice(0, Math.min(people.length, affordable)),
  });
};

const metricAttrs: AttrsGenerator = ({ run, placement }) => {
  const { format, unit, currency } = numberDisplay(run);

  return compact({
    label: uniqueLabel({ group: placement.labels, label: run.text.label(CHIP), max: CHIP }),
    value: numberFor(run, format),
    format,
    unit,
    currency,
    delta: maybe(run, 0.55, () => metricDelta(run, format)),
    trend: maybe(run, 0.4, () =>
      run.chaos
        ? numbers(run, run.rng.pick([2, 3, METRIC_TREND_MAX_POINTS]))
        : Array.makeBy(run.rng.int(4, 12), () => numberFor(run, format)),
    ),
  });
};

const fileName = (run: FuzzRun) =>
  run.chaos ? run.text.chaos(FILE) : `${run.text.tag(40)}.${run.rng.pick(["pdf", "zip", "csv"])}`;

export const DATA_ATTRS: { readonly [name: string]: AttrsGenerator } = {
  uiMetric: metricAttrs,
  uiStep: ({ run }) =>
    compact({
      label: run.text.label(TITLE),
      description: maybe(run, 0.4, () => run.text.sentence(DESCRIPTION)),
      state: state(run),
    }),
  uiProgress: progressAttrs,
  uiAvatarStack: avatarStackAttrs,
  uiFile: ({ run }) =>
    compact({
      name: fileName(run),
      href: run.text.url("files"),
      sizeBytes: maybe(run, 0.6, () =>
        run.chaos ? run.rng.pick(FILE_SIZES) : run.rng.int(1024, 50_000_000),
      ),
      mimeType: maybe(run, 0.5, () => run.rng.pick(MIME_TYPES)),
    }),
  uiReference: ({ run }) => ({
    url: run.rng.pick([
      run.text.url("issues"),
      "https://github.com/reintersect/reintersect/pull/1944",
      "https://linear.app/acme/issue/ENG-1",
      "https://docs.example.com/guides/deploying-safely",
    ]),
    display: run.rng.pick(["chip", "block", "link"] as const),
  }),
};
