import { Array, Option, pipe, Schema } from "effect";
import {
  type AppImageAttrs,
  AppImageAttrsSchema,
  type AvatarStackAttrs,
  AvatarStackAttrsSchema,
  BadgeAttrsSchema,
  type ButtonAttrs,
  ButtonAttrsSchema,
  type ChoiceAttrs,
  ChoiceAttrsSchema,
  DateTimePickerAttrsSchema,
  DurationAttrsSchema,
  FileAttrsSchema,
  IconAttrsSchema,
  type ImageAttrs,
  ImageAttrsSchema,
  type MenuItemAttr,
  MenuItemAttrsSchema,
  type MetricAttrs,
  MetricAttrsSchema,
  type NumberDisplay,
  normalizedLabel,
  PersonAttrsSchema,
  type ProgressAttrs,
  ProgressAttrsSchema,
  ReferenceAttrsSchema,
  type SelectAttrs,
  SelectAttrsSchema,
  type StatusAttrs,
  StatusAttrsSchema,
  type StatusState,
  type StepAttrs,
  StepAttrsSchema,
  TextInputAttrsSchema,
  TimeAttrsSchema,
  ToggleAttrsSchema,
} from "#isomorphic/blockUi/attrs/index.ts";
import { formatBlockDuration, formatBlockNumber } from "#isomorphic/blockUiView/number.ts";

export const STATUS_STATE_TEXT = {
  neutral: "Neutral",
  queued: "Queued",
  running: "Running",
  success: "Succeeded",
  warning: "Warning",
  failure: "Failed",
  done: "Done",
  cancelled: "Cancelled",
  skipped: "Skipped",
  blocked: "Blocked",
} satisfies { readonly [State in StatusState]: string };

export const leafText =
  <A, I>(schema: Schema.Schema<A, I>, render: (attrs: A) => string) =>
  (attrs: unknown) =>
    Option.match(Schema.decodeUnknownOption(schema)(attrs), { onNone: () => "", onSome: render });

const labelled = (label: string, value: string) => `${label}: ${value}`.trimEnd();

const linkText = (label: string, href: string) => `[${label}](${href})`;

export const durationText = (ms: number) => formatBlockDuration({ ms, hydrated: false }).text;

const plainNumber = (value: number) =>
  formatBlockNumber({ value, density: "full", hydrated: false }).text;

const buttonText = (attrs: ButtonAttrs) =>
  attrs.buttonType === "link" ? linkText(attrs.label, attrs.href) : `[${attrs.label}]`;

const menuItemText = (attrs: MenuItemAttr) =>
  attrs.itemType === "link" ? linkText(attrs.label, attrs.href) : `[${attrs.label}]`;

const progressText = ({ label = "Progress", value, max, unit }: ProgressAttrs) => {
  const percent = formatBlockNumber({
    value: value / (max ?? 100),
    format: "percent",
    hydrated: false,
  }).text;

  return labelled(
    label,
    Option.match(Option.fromNullable(max), {
      onNone: () => percent,
      onSome: (total) =>
        `${plainNumber(value)} of ${plainNumber(total)}${unit === undefined ? "" : ` ${unit}`} (${percent})`,
    }),
  );
};

const deltaDisplay = (metric: MetricAttrs, percent: boolean | undefined): NumberDisplay =>
  percent === true
    ? { format: "percent" }
    : { format: metric.format, unit: metric.unit, currency: metric.currency };

const metricText = (metric: MetricAttrs) => {
  const value = formatBlockNumber({
    value: metric.value,
    format: metric.format,
    unit: metric.unit,
    currency: metric.currency,
    density: "full",
    hydrated: false,
  }).text;

  return Option.match(Option.fromNullable(metric.delta), {
    onNone: () => labelled(metric.label, value),
    onSome: (delta) => {
      const change = formatBlockNumber({
        ...deltaDisplay(metric, delta.percent),
        value: delta.value,
        density: "full",
        signed: true,
        hydrated: false,
      }).text;

      return `${labelled(metric.label, value)} (${change})`;
    },
  });
};

const statusText = ({ state, label }: StatusAttrs) =>
  labelled(
    "Status",
    label === undefined || normalizedLabel(label) === normalizedLabel(STATUS_STATE_TEXT[state])
      ? STATUS_STATE_TEXT[state]
      : `${label} (${STATUS_STATE_TEXT[state]})`,
  );

const stepText = ({ label, description, state }: StepAttrs) =>
  `${label} (${STATUS_STATE_TEXT[state]})${description === undefined ? "" : `: ${description}`}`;

const avatarStackText = ({ label = "People", people }: AvatarStackAttrs) =>
  labelled(
    label,
    Array.join(
      Array.map(people, ({ name }) => name),
      ", ",
    ),
  );

const imageText = ({ alt, decorative }: ImageAttrs | AppImageAttrs) =>
  decorative === true || alt === undefined ? "" : `[Image: ${alt}]`;

const selectText = ({ label, options = [], value }: SelectAttrs) =>
  labelled(
    label,
    pipe(
      Option.fromNullable(value),
      Option.map((selected) =>
        pipe(
          Array.findFirst(options, (option) => option.value === selected),
          Option.match({ onNone: () => selected, onSome: (option) => option.label }),
        ),
      ),
      Option.getOrElse(() => ""),
    ),
  );

export const choiceText = (attrs: ChoiceAttrs, count: Option.Option<number>) =>
  Option.match(count, {
    onNone: () => `- ${attrs.label}`,
    onSome: (votes) => `- ${attrs.label} (${votes})`,
  });

export const LEAF_TEXT = {
  uiMenuItem: leafText(MenuItemAttrsSchema, menuItemText),
  uiMetric: leafText(MetricAttrsSchema, metricText),
  uiStep: leafText(StepAttrsSchema, stepText),
  uiChoice: leafText(ChoiceAttrsSchema, (attrs) =>
    choiceText(attrs, Option.fromNullable(attrs.count)),
  ),
  uiSelect: leafText(SelectAttrsSchema, selectText),
  uiProgress: leafText(ProgressAttrsSchema, progressText),
  uiAvatarStack: leafText(AvatarStackAttrsSchema, avatarStackText),
  uiImage: leafText(Schema.Union(ImageAttrsSchema, AppImageAttrsSchema), imageText),
  uiFile: leafText(FileAttrsSchema, ({ name, href }) => linkText(name, href)),
  uiReference: leafText(ReferenceAttrsSchema, ({ url }) => url),
  uiButton: leafText(ButtonAttrsSchema, buttonText),
  uiToggle: leafText(ToggleAttrsSchema, ({ label, value }) => `[${value ? "x" : " "}] ${label}`),
  uiTextInput: leafText(TextInputAttrsSchema, ({ label, value = "" }) => labelled(label, value)),
  uiDateTimePicker: leafText(DateTimePickerAttrsSchema, ({ label, value = "" }) =>
    labelled(label, value),
  ),
  uiTime: leafText(TimeAttrsSchema, ({ datetime }) => datetime),
  uiDuration: leafText(DurationAttrsSchema, ({ ms }) => durationText(ms)),
  uiIcon: leafText(IconAttrsSchema, ({ label = "" }) => label),
  uiBadge: leafText(BadgeAttrsSchema, ({ label }) => label),
  uiStatus: leafText(StatusAttrsSchema, statusText),
  uiPerson: leafText(PersonAttrsSchema, ({ name }) => name),
};

export const EMPTY_TEXT = () => "";
