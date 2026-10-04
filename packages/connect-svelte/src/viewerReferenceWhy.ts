import type { ReferenceContextData } from "@reintersect/tiptap-svelte/adapters";
import type { ViewResources } from "./types";
import { referenceContextKey } from "@reintersect/tiptap-svelte/adapters";
import { Array, Option, Record } from "effect";

const isWebReference = (resources: ViewResources, webRef: string) =>
  Option.exists(Record.get(resources.references, webRef), ({ provider }) => provider === "web");

export const viewerReferenceContexts = (resources: ViewResources) =>
  new Map(
    Array.flatMap(Record.toEntries(resources.referenceWhy), ([itemId, lines]) =>
      Array.filterMap(Record.toEntries(lines), ([webRef, { line, quote }]) =>
        Option.liftPredicate(
          [
            referenceContextKey(itemId, webRef),
            {
              hostKey: itemId,
              externalRef: webRef,
              status: "ready",
              line,
              quote,
            } satisfies ReferenceContextData,
          ] as const,
          () => isWebReference(resources, webRef),
        ),
      ),
    ),
  );
