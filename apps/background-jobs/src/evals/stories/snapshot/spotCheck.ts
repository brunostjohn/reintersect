import type { SnapshotGold, SnapshotGoldUnit } from "#evals/stories/snapshot/gold";
import { Array, HashMap, Option } from "effect";
import { createPrng } from "#evals/stories/corpus/prng";

export const SPOT_CHECK_SIZE = 40;

export const SPOT_CHECK_SEED = 20_261_024;

export const SPOT_CHECK_EXCERPT_CHARS = 220;

export const spotCheckSample = (units: ReadonlyArray<SnapshotGoldUnit>) => {
  const prng = createPrng(SPOT_CHECK_SEED);
  const [agreed, audited] = Array.partition(units, ({ provenance }) => provenance !== "agreed");
  const fromAudited = prng.sample(audited, Math.min(audited.length, SPOT_CHECK_SIZE / 2));

  return [...fromAudited, ...prng.sample(agreed, SPOT_CHECK_SIZE - fromAudited.length)];
};

export interface SpotCheckOptions {
  readonly gold: SnapshotGold;
  readonly titles: HashMap.HashMap<string, string>;
  readonly texts: HashMap.HashMap<string, string>;
}

const cell = (text: string) => text.replaceAll("|", "/").replaceAll("\n", " ");

export const spotCheckItems = ({ gold, titles, texts }: SpotCheckOptions) => {
  const themeTitle = (themeId: string | null) =>
    Option.getOrElse(
      Option.flatMap(Option.fromNullable(themeId), (id) =>
        Option.map(
          Array.findFirst(gold.themes, (theme) => theme.id === id),
          ({ title }) => title,
        ),
      ),
      () => themeId ?? "none",
    );

  return Array.map(spotCheckSample(gold.units), (unit, index) => ({
    item: index + 1,
    unitKey: unit.unitKey,
    roomKey: unit.roomKey,
    title: Option.getOrElse(HashMap.get(titles, unit.unitKey), () => "Untitled"),
    excerpt: Option.getOrElse(
      Option.map(HashMap.get(texts, unit.unitKey), (text) =>
        text.slice(0, SPOT_CHECK_EXCERPT_CHARS),
      ),
      () => "",
    ),
    passA: unit.passA,
    passB: unit.passB,
    final: unit.role === "theme" ? themeTitle(unit.themeId) : unit.role,
    provenance: unit.provenance,
  }));
};

export const spotCheckMarkdown = (options: SpotCheckOptions) =>
  Array.join(
    [
      "# Stories snapshot gold: spot check",
      "",
      `Gold ${options.gold.version}, ${options.gold.units.length} units, ${options.gold.themes.length} themes, created ${options.gold.createdAt}. Mark each row right or wrong; this file stays local.`,
      "",
      "| # | room | unit | title | excerpt | pass A | pass B | final | how | right? |",
      "| - | - | - | - | - | - | - | - | - | - |",
      ...Array.map(spotCheckItems(options), (item) =>
        Array.join(
          [
            "",
            String(item.item),
            cell(item.roomKey),
            cell(item.unitKey),
            cell(item.title),
            cell(item.excerpt),
            cell(item.passA ?? "none"),
            cell(item.passB ?? "none"),
            cell(item.final),
            item.provenance,
            " ",
            "",
          ],
          " | ",
        ).trim(),
      ),
    ],
    "\n",
  );
