const ROW_HEIGHT_LIMIT = 4000;
const ROW_WIDTH_BUCKET_PX = 8;

export interface RowHeightKey {
  readonly scope: string;
  readonly width: number;
  readonly key: string;
}

export interface RowHeightRecord extends RowHeightKey {
  readonly size: number;
}

const heights = new Map<string, number>();

const cacheKey = ({ scope, width, key }: RowHeightKey) =>
  `${scope}\u0000${key}\u0000${Math.round(width / ROW_WIDTH_BUCKET_PX)}`;

export const rememberedRowHeight = (row: RowHeightKey) => heights.get(cacheKey(row));

export const recordRowHeight = ({ size, ...row }: RowHeightRecord) => {
  if (size <= 0) return;

  const key = cacheKey(row);
  heights.delete(key);
  heights.set(key, size);

  const oldest = heights.keys().next();

  if (heights.size > ROW_HEIGHT_LIMIT && !oldest.done) heights.delete(oldest.value);
};
