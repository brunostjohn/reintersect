import type {
  BlockUiAttribution,
  IntegrationBlockInputValue,
  IntegrationBlockTally,
  IntegrationBlockViewerValue,
  IntegrationBlockVoter,
} from "#isomorphic/blockUiView/types.ts";
import type { FuzzRun } from "./run.ts";
import type { FuzzField } from "./types.ts";
import { Array, Option, Predicate } from "effect";
import { assetId, PERSON, SHORT, times } from "./attrsShared.ts";

export const FUZZ_VIEWER_ID = "viewer";

const SIZED_ASSET = /^fuzz_(\d+)x(\d+)_(\d+)$/u;

const HOST_NAME = 200;

const BROKEN_IMAGE = "data:image/png;base64,bm90IGFuIGltYWdl";

const APP_NAMES = {
  deploy: "Acme Deploys",
  incident: "Pager Duty Desk",
  poll: "Pollster",
  ticket: "Linear",
  metrics: "Metrics Hub",
} as const;

const svgImage = (width: number, height: number, hue: number) =>
  `data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='${width}' height='${height}' viewBox='0 0 ${width} ${height}'><rect width='${width}' height='${height}' fill='hsl(${hue} 45% 38%)'/><path d='M0 ${height} L${width * 0.4} ${height * 0.35} L${width * 0.65} ${height * 0.7} L${width} ${height * 0.2} V${height} Z' fill='hsl(${hue} 60% 72%)'/></svg>`,
  )}`;

export const fuzzImageUrl = (id: string) => {
  if (id === "fuzz_broken") return BROKEN_IMAGE;

  return Option.getOrUndefined(
    Option.map(Option.fromNullable(SIZED_ASSET.exec(id)), ([, width, height, hue]) =>
      svgImage(Number(width), Number(height), Number(hue)),
    ),
  );
};

const voter = (run: FuzzRun, index: number): IntegrationBlockVoter => ({
  memberId: index === 0 && run.rng.chance(0.4) ? FUZZ_VIEWER_ID : `member_${run.next()}`,
  name: run.rng.chance(0.1) ? undefined : run.text.name(PERSON),
  imageUrl: run.rng.chance(0.5) ? fuzzImageUrl(assetId(run, true)) : undefined,
});

const tallyCount = (run: FuzzRun) =>
  run.chaos ? run.rng.pick([0, 1, 2, 999, 1_000_000, Number.MAX_SAFE_INTEGER]) : run.rng.int(0, 12);

const talliesOf = (run: FuzzRun, field: FuzzField) =>
  Array.map(field.values, (value) => {
    const count = tallyCount(run);

    return {
      input: String(field.attrs.input),
      value,
      count,
      voters: times(Math.min(count, run.chaos ? 40 : 8), (index) => voter(run, index)),
    };
  });

const viewerValueOf = (run: FuzzRun, field: FuzzField): IntegrationBlockInputValue => {
  if (run.rng.chance(0.15)) return null;
  if (field.type === "uiToggle") return run.rng.chance(0.5);
  if (field.type === "uiSelect")
    return field.values.length === 0 ? null : run.rng.pick(field.values);
  if (field.attrs.multiple === true)
    return run.rng.sample(field.values, run.rng.int(1, field.values.length));

  return [run.rng.pick(field.values)];
};

const isHostTallied = (field: FuzzField) =>
  field.type === "uiChoiceGroup" && field.attrs.results === "host";

const isViewerScoped = (field: FuzzField) =>
  field.attrs.scope === "viewer" && Predicate.isString(field.attrs.input);

export const fuzzTallies = (run: FuzzRun): ReadonlyArray<IntegrationBlockTally> =>
  Array.flatMap(Array.filter(run.fields, isHostTallied), (field: FuzzField) =>
    run.rng.chance(0.85) ? talliesOf(run, field) : [],
  );

export const fuzzViewerValues = (run: FuzzRun): ReadonlyArray<IntegrationBlockViewerValue> =>
  Array.filterMap(Array.filter(run.fields, isViewerScoped), (field) =>
    run.rng.chance(0.5)
      ? Option.some({ input: String(field.attrs.input), value: viewerValueOf(run, field) })
      : Option.none(),
  );

export const fuzzAttribution = (run: FuzzRun): BlockUiAttribution => {
  const iconUrl = run.rng.chance(0.8) ? fuzzImageUrl(assetId(run, true)) : undefined;
  const name = run.chaos ? run.text.chaos(run.rng.pick([SHORT, HOST_NAME])) : APP_NAMES[run.theme];
  const workspace = run.chaos && run.rng.chance(0.3) ? run.text.chaos(SHORT) : undefined;

  return {
    name,
    ...(iconUrl === undefined ? {} : { iconUrl }),
    ...(workspace === undefined ? {} : { workspace }),
  };
};
