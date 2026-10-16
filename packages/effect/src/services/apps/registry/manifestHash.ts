import { createHash } from "node:crypto";
import { Array, Order, Predicate } from "effect";

const byKey = Order.mapInput(Order.string, ([key]: readonly [string, unknown]) => key);

const sortedKeys = (_key: string, value: unknown) =>
  Predicate.isRecord(value) ? Object.fromEntries(Array.sort(Object.entries(value), byKey)) : value;

export const appManifestHash = (manifest: unknown) =>
  createHash("sha256").update(JSON.stringify(manifest, sortedKeys)).digest("hex");
