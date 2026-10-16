export const BLOCK_UI_COLUMNS_CLASS = {
  2: "@[424px]/columns:grid-cols-2",
  3: "@[648px]/columns:grid-cols-3",
} as const;

export type BlockUiColumnCount = keyof typeof BLOCK_UI_COLUMNS_CLASS;
