import type { AttrsGenerator } from "./attrsShared.ts";
import type { FuzzRun } from "./run.ts";
import { DURATION_MAX_MS, TAB_MAX_COUNT } from "#isomorphic/blockUi/attrs/index.ts";
import { StandardEmojiCatalog } from "#isomorphic/standardEmojis.generated.ts";
import {
  ACTION,
  ALT,
  assetId,
  CHIP,
  compact,
  DESCRIPTION,
  icon,
  identifier,
  maybe,
  PERSON,
  person,
  SHORT,
  state,
  TITLE,
  tone,
  uniqueLabel,
} from "./attrsShared.ts";

const MENTION_KINDS = [
  "person",
  "circle",
  "post",
  "agentConversation",
  "reintersect",
  "app",
] as const;

const neutralIcon = (run: FuzzRun, picked: string | undefined) =>
  picked === undefined || picked === "neutral" ? maybe(run, 0.4, () => icon(run)) : undefined;

const swatch = (run: FuzzRun) => `#${run.rng.int(0, 0xff_ff_ff).toString(16).padStart(6, "0")}`;

const badgeAttrs: AttrsGenerator = ({ run }) => {
  const label = run.text.tag(CHIP);

  if (run.rng.chance(run.chaos ? 0.3 : 0.15)) return { label, swatch: swatch(run) };

  const picked = maybe(run, 0.5, () => tone(run));

  return compact({ label, tone: picked, icon: neutralIcon(run, picked) });
};

const iconAttrs: AttrsGenerator = ({ run }) => {
  const picked = maybe(run, 0.4, () => tone(run));

  return compact({
    name: icon(run),
    label:
      picked === undefined ? maybe(run, 0.3, () => run.text.label(CHIP)) : run.text.label(CHIP),
    tone: picked,
  });
};

const calloutAttrs: AttrsGenerator = ({ run }) => {
  const picked = maybe(run, 0.7, () => tone(run));

  return compact({
    tone: picked,
    icon: neutralIcon(run, picked),
    title: maybe(run, 0.6, () => run.text.title(TITLE)),
  });
};

const sectionHandle = (run: FuzzRun) =>
  run.chaos && run.rng.chance(0.4)
    ? `s:${run.text.key("h", run.next()).replace(/[.:]/gu, "_").slice(0, 48)}`
    : `s:section_${run.next()}`;

export const LAYOUT_ATTRS: { readonly [name: string]: AttrsGenerator } = {
  uiHeader: ({ run }) => compact({ href: maybe(run, 0.35, () => run.text.url("blocks")) }),
  uiSection: ({ run }) =>
    compact({
      handle: maybe(run, 0.45, () => sectionHandle(run)),
      title: maybe(run, 0.6, () => run.text.title(SHORT)),
      collapsed: maybe(run, 0.3, () => run.rng.chance(0.5)),
    }),
  uiCallout: calloutAttrs,
  uiTabs: ({ run }) => compact({ label: maybe(run, 0.3, () => run.text.label(SHORT)) }),
  uiTab: ({ run, placement }) =>
    compact({
      label: uniqueLabel({ group: placement.labels, label: run.text.label(ACTION), max: ACTION }),
      icon: maybe(run, 0.3, () => icon(run)),
      count: maybe(run, 0.3, () =>
        run.chaos ? run.rng.pick([0, 1, 99, TAB_MAX_COUNT]) : run.rng.int(0, 12),
      ),
    }),
  uiText: ({ run }) =>
    compact({
      muted: maybe(run, 0.25, () => run.rng.chance(0.8)),
      maxLines: maybe(run, 0.15, () => run.rng.pick([1, 2, 3] as const)),
    }),
  uiQuote: ({ run }) =>
    compact({
      by: maybe(run, 0.6, () => run.text.name(SHORT)),
      at: maybe(run, 0.4, () => run.text.date(run.rng.chance(0.5))),
      href: maybe(run, 0.3, () => run.text.url("quotes")),
    }),
  uiMetaItem: ({ run }) => compact({ icon: maybe(run, 0.5, () => icon(run)) }),
  uiFact: ({ run, placement }) => ({
    label: uniqueLabel({ group: placement.labels, label: run.text.label(CHIP), max: CHIP }),
  }),
  uiItem: ({ run }) => compact({ href: maybe(run, 0.4, () => run.text.url("items")) }),
  uiTime: ({ run }) =>
    compact({
      datetime: run.text.date(run.rng.chance(0.3)),
      format: maybe(run, 0.7, () =>
        run.rng.pick(["relative", "date", "datetime", "time"] as const),
      ),
    }),
  uiDuration: ({ run }) => ({
    ms: run.chaos
      ? run.rng.pick([0, 1, 999, 59_999, 3_600_000, 86_399_999, DURATION_MAX_MS])
      : run.rng.int(1000, 4 * 3_600_000),
  }),
  uiIcon: iconAttrs,
  uiBadge: badgeAttrs,
  uiStatus: ({ run }) =>
    compact({ state: state(run), label: maybe(run, 0.5, () => run.text.value(CHIP)) }),
  uiPerson: ({ run }) => person(run),
  heading: ({ run }) => ({ level: run.rng.pick([1, 2, 3] as const) }),
  orderedList: ({ run }) =>
    compact({
      start: maybe(run, 0.3, () => (run.chaos ? run.rng.pick([1, 9999]) : run.rng.int(1, 9))),
      type: maybe(run, 0.2, () => run.rng.pick([null, "1", "a", "A", "i", "I"] as const)),
    }),
  codeBlock: ({ run }) =>
    compact({
      language: maybe(run, 0.6, () =>
        run.rng.pick(["typescript", "json", "bash", "sql", "c++", "x".repeat(32), null]),
      ),
    }),
  emoji: ({ run }) => ({ name: run.rng.pick(StandardEmojiCatalog)[0] }),
  mention: ({ run }) => {
    const itemType = run.rng.pick(MENTION_KINDS);

    return {
      itemType,
      id: itemType === "reintersect" ? "reintersect" : identifier(`${itemType}_`, run),
      text: itemType === "reintersect" ? "Reintersect" : run.text.name(PERSON),
      emoji: itemType === "circle" || itemType === "post" ? run.rng.pick(["🚀", null]) : null,
      contextLabel:
        itemType === "post" || itemType === "agentConversation"
          ? run.text.sentence(DESCRIPTION)
          : null,
    };
  },
  uiImage: ({ run }) => {
    const decorative = run.rng.chance(0.2);

    run.takeImage();

    return compact({
      assetId: assetId(run),
      width: maybe(run, 0.5, () => run.rng.int(1, 4096)),
      height: maybe(run, 0.5, () => run.rng.int(1, 4096)),
      alt: decorative ? undefined : run.text.sentence(ALT),
      decorative: decorative ? true : maybe(run, 0.1, () => false),
      aspect: run.rng.pick(["1:1", "4:3", "16:9", "auto"] as const),
      size: run.rng.pick(["thumb", "sm", "md", "full"] as const),
    });
  },
};
