import { getAssetUrl } from "@reintersect/tiptap-svelte";

export const stringAttr = (value: unknown) => (typeof value === "string" ? value : undefined);

export const boolAttr = (value: unknown) => value === true || value === "true";

export const intAttr = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) return Math.round(value);
  if (typeof value === "string" && /^\d+$/.test(value)) return Number.parseInt(value, 10);

  return undefined;
};

export const numberAttr = (value: unknown) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;

  if (typeof value === "string" && value.trim().length > 0) {
    const parsed = Number(value);

    return Number.isFinite(parsed) ? parsed : undefined;
  }

  return undefined;
};

export const enumAttr = <T extends string>(values: readonly T[], value: unknown, fallback: T): T =>
  values.includes(value as T) ? (value as T) : fallback;

export const resolveImageUrl = (attributes: Record<string, unknown>) => {
  const assetId = stringAttr(attributes.assetId);
  const title = stringAttr(attributes.title) ?? "";

  if (assetId !== undefined) return getAssetUrl("image", `${assetId}/${title}`);

  const src = stringAttr(attributes.src);

  return src?.startsWith("https://") ? src : undefined;
};
