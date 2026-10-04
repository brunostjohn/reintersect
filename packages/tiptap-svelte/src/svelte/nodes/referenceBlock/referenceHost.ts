import type { ReferenceContextData, ReferenceHost } from "./types";
import { getContext, hasContext, setContext } from "svelte";

const REFERENCE_HOST_KEY: unique symbol = Symbol.for("@reintersect/tiptap/reference-host");

export const referenceContextKey = (hostKey: string, externalRef: string) =>
  `${hostKey}:${externalRef}`;

export const referenceContextsByKey = (rows: ReadonlyArray<ReferenceContextData>) =>
  new Map(rows.map((row) => [referenceContextKey(row.hostKey, row.externalRef), row]));

export const setReferenceHost = (host: () => ReferenceHost | undefined) =>
  setContext(REFERENCE_HOST_KEY, host);

export const useReferenceHost = () =>
  hasContext(REFERENCE_HOST_KEY)
    ? getContext<() => ReferenceHost | undefined>(REFERENCE_HOST_KEY)
    : () => undefined;
