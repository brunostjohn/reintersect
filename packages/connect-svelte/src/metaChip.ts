export const META_CHIP_SIZE_CLASS = {
  inline: "h-4 px-1.5",
  row: "h-5 px-2",
} as const;

export type MetaChipSize = keyof typeof META_CHIP_SIZE_CLASS;

export const META_CHIP_CLASS = `inline-flex ${META_CHIP_SIZE_CLASS.inline} items-center gap-1 whitespace-nowrap rounded-full border text-[11px] font-medium leading-none`;

export const QUALIFIER_CHIP_CLASS = `${META_CHIP_CLASS} border-border text-muted-foreground`;

export const META_CHIP_ICON_CLASS = "size-3 shrink-0";

export const META_CHIP_LABEL_CLASS = "min-w-0 truncate leading-normal";
