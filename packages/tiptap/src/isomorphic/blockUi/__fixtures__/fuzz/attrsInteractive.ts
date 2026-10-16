import type { AttrsContext, AttrsGenerator } from "./attrsShared.ts";
import type { FuzzRun } from "./run.ts";
import type { LabelGroup } from "./types.ts";
import { Array } from "effect";
import {
  InputScopeSchema,
  SELECT_MAX_OPTIONS,
  TEXT_INPUT_MAX_LENGTH,
} from "#isomorphic/blockUi/attrs/index.ts";
import {
  ACTION,
  actionIcon,
  actionRef,
  compact,
  confirmSpec,
  DESCRIPTION,
  LONG,
  maybe,
  newLabelGroup,
  SHORT,
  uniqueLabel,
} from "./attrsShared.ts";

const INPUT_CHARACTERS = Array.fromIterable("abcdefghijklmnopqrstuvwxyz0123456789_.-");

const inputName = (run: FuzzRun) => {
  const index = run.next();

  if (!run.chaos || run.rng.chance(0.6))
    return run.rng.chance(0.5) ? `i:field_${index}` : `field_${index}`;

  const noise = Array.join(
    Array.makeBy(62, () => run.rng.pick(INPUT_CHARACTERS)),
    "",
  );

  return `i:${index}${noise}`.slice(0, 66);
};

const fieldAttrs = ({ run }: AttrsContext) => ({
  input: inputName(run),
  label: run.text.label(SHORT),
});

const changeRef = ({ run, placement }: AttrsContext, scope: string) =>
  scope === "shared" && !placement.form
    ? { ref: actionRef(run) }
    : maybe(run, 0.3, () => ({ ref: actionRef(run) }));

const actionLabel = (run: FuzzRun, group: LabelGroup | undefined) =>
  uniqueLabel({ group, label: run.text.label(ACTION), max: ACTION });

const actionTarget = (run: FuzzRun) => {
  const destructive = run.rng.chance(run.chaos ? 0.3 : 0.12);

  return {
    action: { ref: actionRef(run) },
    intent: destructive ? "destructive" : undefined,
    confirm: destructive ? confirmSpec(run) : maybe(run, 0.15, () => confirmSpec(run)),
  };
};

type ButtonType = "action" | "link" | "copy" | "toggle";

const BUTTON_FIELDS: {
  readonly [Type in ButtonType]: (run: FuzzRun) => { readonly [key: string]: unknown };
} = {
  action: actionTarget,
  link: (run) => ({ href: run.text.url("open") }),
  copy: (run) => ({ copy: run.text.prose(run.chaos ? LONG : 80) }),
  toggle: (run) => ({ section: run.rng.pick(run.handles()) }),
};

const buttonAttrs: AttrsGenerator = ({ run, placement }) => {
  const buttonType = run.rng.weighted<ButtonType>([
    ["action", 4],
    ["link", 2],
    ["copy", 1],
    ["toggle", run.handles().length > 0 ? 1.5 : 0],
  ]);
  const glyph = maybe(run, 0.4, () => actionIcon(run));

  return compact({
    label: actionLabel(run, placement.labels),
    icon: glyph,
    iconOnly: glyph === undefined ? undefined : maybe(run, 0.2, () => run.rng.chance(0.7)),
    buttonType,
    ...BUTTON_FIELDS[buttonType](run),
  });
};

export const menuItemAttrs = (run: FuzzRun, group: LabelGroup | undefined) => {
  const itemType = run.rng.weighted<string>([
    ["action", 4],
    ["link", 2],
    ["copy", 1],
  ]);
  const common = {
    label: actionLabel(run, group),
    icon: maybe(run, 0.4, () => actionIcon(run)),
  };

  if (itemType === "link") return compact({ ...common, itemType, href: run.text.url("menu") });
  if (itemType === "copy") return compact({ ...common, itemType, copy: run.text.prose(120) });

  return compact({ ...common, itemType: "action", ...actionTarget(run) });
};

export const menuItems = (run: FuzzRun, count: number) => {
  const group = newLabelGroup();

  return Array.makeBy(count, () => menuItemAttrs(run, group));
};

const choiceGroupAttrs: AttrsGenerator = (context) => {
  const { run } = context;
  const scope = run.rng.pick(InputScopeSchema.literals);

  return compact({
    ...fieldAttrs(context),
    multiple: maybe(run, 0.4, () => run.rng.chance(0.5)),
    appearance: run.rng.pick(["list", "segmented", "chips"] as const),
    scope,
    results:
      run.theme === "poll" && !run.chaos
        ? "host"
        : run.rng.pick(["none", "host", "integration"] as const),
    anonymous: maybe(run, 0.2, () => run.rng.chance(0.5)),
    clearable: maybe(run, 0.2, () => run.rng.chance(0.5)),
    onChange: changeRef(context, scope),
  });
};

const choiceAttrs: AttrsGenerator = ({ run, placement }) =>
  compact({
    value: run.text.key("v", run.next()),
    label: uniqueLabel({ group: placement.labels, label: run.text.label(SHORT), max: SHORT }),
    description: maybe(run, 0.25, () => run.text.sentence(DESCRIPTION)),
    count:
      placement.parentAttrs?.results === "integration"
        ? maybe(run, 0.7, () =>
            run.chaos ? run.rng.pick([0, 1, Number.MAX_SAFE_INTEGER]) : run.rng.int(0, 40),
          )
        : undefined,
  });

const selectOptions = (run: FuzzRun) => {
  const most = run.profile === "wide" ? 3 : SELECT_MAX_OPTIONS;
  const count = run.chaos ? run.rng.pick([1, 3, most]) : run.rng.int(2, 8);
  const grouped = run.rng.chance(0.3);
  const labels = newLabelGroup();

  return Array.makeBy(count, (index) =>
    compact({
      value: run.text.key("o", index),
      label: uniqueLabel({ group: labels, label: run.text.label(SHORT), max: SHORT }),
      group: grouped ? run.text.tag(SHORT) : undefined,
    }),
  );
};

const selectAttrs: AttrsGenerator = (context) => {
  const { run } = context;
  const scope = run.rng.pick(InputScopeSchema.literals);
  const search = maybe(run, 0.25, () => ({ ref: actionRef(run) }));
  const options = search === undefined || run.rng.chance(0.4) ? selectOptions(run) : undefined;
  const picked = options === undefined ? undefined : run.rng.pick(options).value;
  const value = maybe(run, 0.4, () => picked ?? run.text.key("picked", run.next()));

  return compact({
    ...fieldAttrs(context),
    scope,
    placeholder: maybe(run, 0.4, () => run.text.label(SHORT)),
    options,
    search,
    onChange: changeRef(context, scope),
    value,
    selectedLabel: search === undefined || value === undefined ? undefined : run.text.label(SHORT),
  });
};

const toggleAttrs: AttrsGenerator = (context) => {
  const { run } = context;
  const scope = run.rng.pick(InputScopeSchema.literals);

  return compact({
    ...fieldAttrs(context),
    scope,
    description: maybe(run, 0.4, () => run.text.sentence(DESCRIPTION)),
    value: maybe(run, 0.5, () => run.rng.chance(0.5)),
    onChange: changeRef(context, scope),
  });
};

const textInputAttrs: AttrsGenerator = (context) => {
  const { run } = context;

  return compact({
    ...fieldAttrs(context),
    placeholder: maybe(run, 0.5, () => run.text.label(SHORT)),
    multiline: maybe(run, 0.4, () => run.rng.chance(0.5)),
    required: maybe(run, 0.4, () => run.rng.chance(0.5)),
    maxLength: maybe(run, 0.3, () => run.rng.pick([1, 10, 280, TEXT_INPUT_MAX_LENGTH])),
    value: maybe(run, 0.3, () => run.text.prose(run.chaos ? LONG : 60)),
  });
};

const dateTimeAttrs: AttrsGenerator = (context) => {
  const { run } = context;
  const dateOnly = run.rng.chance(0.5);

  return compact({
    ...fieldAttrs(context),
    mode: maybe(run, 0.6, () => (dateOnly ? "date" : "datetime")),
    required: maybe(run, 0.3, () => run.rng.chance(0.5)),
    value: maybe(run, 0.5, () => run.text.date(dateOnly)),
    min: maybe(run, 0.3, () => run.text.date(dateOnly)),
    max: maybe(run, 0.3, () => run.text.date(dateOnly)),
  });
};

export const INTERACTIVE_ATTRS: { readonly [name: string]: AttrsGenerator } = {
  uiButton: buttonAttrs,
  uiMenu: ({ run, placement }) =>
    compact({
      label: actionLabel(run, placement.labels),
      icon: maybe(run, 0.4, () => actionIcon(run)),
    }),
  uiMenuItem: ({ run, placement }) => menuItemAttrs(run, placement.labels),
  uiForm: ({ run }) => ({ action: { ref: actionRef(run) } }),
  uiChoiceGroup: choiceGroupAttrs,
  uiChoice: choiceAttrs,
  uiSelect: selectAttrs,
  uiToggle: toggleAttrs,
  uiTextInput: textInputAttrs,
  uiDateTimePicker: dateTimeAttrs,
};
