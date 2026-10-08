export const COPY_ATTRIBUTES: ReadonlySet<string> = new Set([
  "placeholder",
  "title",
  "aria-label",
  "aria-description",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "alt",
  "label",
  "description",
  "heading",
  "subtitle",
  "emptyText",
  "tooltip",
  "accessibilityLabel",
  "accessibilityHint",
  "headerTitle",
  "confirmLabel",
]);

export const SKIPPED_ATTRIBUTES: ReadonlySet<string> = new Set([
  "class",
  "className",
  "style",
  "id",
  "href",
  "src",
  "for",
  "name",
  "type",
  "role",
  "autocomplete",
  "inputmode",
  "lang",
  "rel",
  "target",
  "sizes",
  "srcset",
  "accept",
  "sandbox",
  "allow",
  "viewBox",
  "xmlns",
  "d",
  "transform",
  "points",
  "testID",
  "nativeID",
  "accessibilityRole",
]);

export const FIELD_NAMES: ReadonlySet<string> = new Set([
  "label",
  "title",
  "description",
  "placeholder",
  "heading",
  "subtitle",
  "message",
  "emptyText",
  "tooltip",
  "name",
  "path",
  "shortName",
  "short_name",
  "ariaLabel",
  "accessibilityLabel",
  "accessibilityHint",
  "headerTitle",
  "confirmLabel",
]);

export const isSkippedAttribute = (name: string) =>
  SKIPPED_ATTRIBUTES.has(name) || name.startsWith("data-");

export const SKIPPED_CALLEES: ReadonlyArray<RegExp> = [
  /^(cn|twMerge|tv|cva|clsx)$/,
  /^console\./,
  /^Effect\.(log\w*|annotate\w*|withSpan)$/,
  /^Schema\./,
  /^vi\.mock$/,
  /^import\.meta\.glob$/,
  /^(import|require|invariant)$/,
  /(^|\.)capture(Message|Exception)$/,
  /(^|\.)(querySelector|querySelectorAll|closest|matches|getElementById|getElementsByClassName)$/,
  /(^|\.)([A-Z]\w*)?Error$/,
];

export const ANALYTICS_CALLEE = /(^|\.)(capture|track)$/;

export const MATCHING_CALLEE = /\.(includes|startsWith|endsWith)$/;

export const DIALOG_CALLEE = /^(toast(\.\w+)?|Alert\.alert|(window\.)?(confirm|alert))$/;

export const VARIANT_OBJECTS: ReadonlySet<string> = new Set([
  "variants",
  "compoundVariants",
  "defaultVariants",
]);

export const EVENT_PROPERTIES: ReadonlySet<string> = new Set(["event", "eventName"]);
