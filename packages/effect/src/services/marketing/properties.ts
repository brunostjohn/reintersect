import type { ContactProperties, EventProperties } from "loops";

/**
 * Value and record shapes for Loops contact + event property bags, aliased from
 * the Loops SDK so they track the client's types instead of becoming drifting
 * hand-written copies.
 */
export type LoopsPropertyValue = ContactProperties[string];
export type LoopsProperties = ContactProperties;
export type LoopsEventProperties = EventProperties;

/**
 * "Empty" in the Loops lifecycle sense: unset, cleared, or blank. Audience
 * filters express "hasn't done X yet" as `is empty`, so `undefined`, `null` and
 * `""` all count as empty.
 */
export const isEmpty = (value: LoopsPropertyValue | undefined): boolean =>
  value === undefined || value === null || value === "";

export const isPresent = (value: LoopsPropertyValue | undefined): boolean => !isEmpty(value);

export interface BuildPropertiesOptions {
  /** Also drop `null` and `""` (not only `undefined`) — i.e. omit-when-empty. */
  dropEmpty?: boolean;
}

/**
 * Builds a sparse Loops property bag. Keys whose value is `undefined` are always
 * omitted; with `dropEmpty`, `null`/`""` are omitted too. Omitted keys are
 * absent (Loops leaves them unchanged); a kept `null` clears the property.
 */
export const buildProperties = (
  input: Record<string, LoopsPropertyValue | undefined>,
  { dropEmpty = false }: BuildPropertiesOptions = {},
): LoopsProperties => {
  const properties: LoopsProperties = {};
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined) continue;
    if (dropEmpty && isEmpty(value)) continue;
    properties[key] = value;
  }
  return properties;
};

/**
 * Picks a known set of keys from `source` into a sparse bag, dropping only
 * `undefined` values. A kept `null` clears the property in Loops.
 */
export const pickProperties = <K extends string>(
  source: Partial<Record<K, LoopsPropertyValue | undefined>>,
  keys: readonly K[],
): LoopsProperties => {
  const properties: LoopsProperties = {};
  for (const key of keys) {
    const value = source[key];
    if (value !== undefined) properties[key] = value;
  }
  return properties;
};

export interface PickUnsetResult<K extends string> {
  properties: LoopsProperties;
  written: K[];
}

/**
 * Set-once pick: keeps a candidate key only when it has a value AND the existing
 * contact value is empty. Returns the bag plus the keys newly written, so
 * callers can fire a milestone event exactly once.
 */
export const pickUnsetProperties = <K extends string>(
  source: Partial<Record<K, LoopsPropertyValue | undefined>>,
  keys: readonly K[],
  existing: { readonly [key: string]: LoopsPropertyValue | undefined } | undefined,
): PickUnsetResult<K> => {
  const properties: LoopsProperties = {};
  const written: K[] = [];
  for (const key of keys) {
    const value = source[key];
    if (value === undefined) continue;
    if (isPresent(existing?.[key])) continue;
    properties[key] = value;
    written.push(key);
  }
  return { properties, written };
};

export interface BuildEventPropertiesOptions {
  /** Keys to exclude (e.g. identity fields carried on the same options object). */
  omit?: readonly string[];
}

/**
 * Coerces an arbitrary options object into a Loops event-property bag: omits the
 * given keys and `undefined`, serialises `Date` to ISO-8601, and keeps only
 * scalar (string/number/boolean) values. Anything else is silently dropped,
 * matching Loops' `eventProperties` shape.
 */
export const buildEventProperties = (
  input: Record<string, unknown>,
  { omit = [] }: BuildEventPropertiesOptions = {},
): LoopsEventProperties => {
  const eventProperties: LoopsEventProperties = {};
  for (const [key, value] of Object.entries(input)) {
    if (omit.includes(key) || value === undefined) continue;

    if (value instanceof Date) {
      eventProperties[key] = value.toISOString();
      continue;
    }

    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      eventProperties[key] = value;
    }
  }
  return eventProperties;
};
