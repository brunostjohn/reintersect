import type {
  ConnectorResourceRecord,
  ConnectorResourceState,
  ExternalReferenceDetails,
  ExternalReferenceTarget,
  IntegrationProviderValue,
} from "@reintersect/effect/schema";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ConnectorResourceRow } from "./connectorRow";
import type { ExternalReferenceAdapter } from "./types";
import {
  connectorResourceStateOf,
  externalRefOfTarget,
  parseExternalReferenceIdentifier,
  parseExternalReferenceUrl,
  referenceDetailsOfRecord,
  snapshotOfReferenceDetails,
} from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { useZero, useZeroQuery, ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { Option } from "effect";
import { hasContext } from "svelte";
import { SvelteMap } from "svelte/reactivity";
import { useExternalReferenceAdapter } from "./adapter";
import { connectorRecordOfRow } from "./connectorRow";
import { referenceDetailLabel, referenceNavigationDetails } from "./presentation";

export type ConnectorReferenceStatus =
  | "loading"
  | "ready"
  | "placeholder"
  | "removed"
  | "missing"
  | "error";

interface ConnectorReferenceLookup {
  readonly provider: IntegrationProviderValue;
  readonly externalRef: string;
  readonly url: string;
}

interface UseConnectorReferenceOptions {
  preview?: () => boolean;
  interactive?: () => boolean;
}

const CHIP_REFRESH_MS = 60_000;
const PREVIEW_REFRESH_MS = 30_000;
const RESOLVE_GRACE_MS = 700;
const REFERENCE_QUERY_TTL = "1m";

const attempts = new SvelteMap<string, unknown>();

const documentVisibility = $state({ current: true });

let visibilityObserved = false;

const readVisibility = () => {
  documentVisibility.current = document.visibilityState !== "hidden";
};

const observeVisibility = () => {
  if (visibilityObserved || typeof document === "undefined") return;

  visibilityObserved = true;
  readVisibility();
  document.addEventListener("visibilitychange", readVisibility);
};

const INTEGRATION_PROVIDERS: Record<ExternalReferenceTarget["provider"], IntegrationProviderValue> =
  { github: "Github", linear: "Linear", granola: "Granola" };

const targetOfAttrs = (attrs: ExternalReferenceAttrs) => {
  const parsed = parseExternalReferenceUrl(attrs.url);
  if (parsed) return parsed;

  const identity = parseExternalReferenceIdentifier(attrs.identifier);

  return identity?.provider === "linear"
    ? ({ provider: "linear", identifier: identity.identifier } satisfies ExternalReferenceTarget)
    : undefined;
};

class ConnectorReferenceStore {
  readonly #adapter: ExternalReferenceAdapter | undefined = useExternalReferenceAdapter();
  readonly #zero = hasContext(ZERO_CONTEXT_KEY) ? useZero() : undefined;
  readonly #preview: () => boolean;
  readonly #interactive: () => boolean;
  #attrs: ExternalReferenceAttrs;
  #target: ExternalReferenceTarget | undefined;
  #lookup: ConnectorReferenceLookup | undefined;
  #key: string | undefined;
  #query;
  #complete: boolean;
  #row: ConnectorResourceRow | undefined;
  #record: ConnectorResourceRecord | undefined;
  #resolved = $state<{ readonly key: string; readonly details: ExternalReferenceDetails }>();
  #fallback: ExternalReferenceDetails | undefined;
  #details: ExternalReferenceDetails | undefined;
  #rowState: ConnectorResourceState | undefined;
  #pill: ConnectorResourceState | undefined;
  #gracedKey = $state<string | undefined>(undefined);
  #graced: boolean;
  #opened = false;
  #failure: unknown;
  #status: ConnectorReferenceStatus;
  #fetching: boolean;

  constructor(attrs: () => ExternalReferenceAttrs, options: UseConnectorReferenceOptions = {}) {
    this.#preview = options.preview ?? (() => false);
    this.#interactive = options.interactive ?? (() => true);
    this.#attrs = $derived(attrs());
    this.#target = $derived(targetOfAttrs(this.#attrs));
    this.#lookup = $derived.by(() => {
      const target = this.#target;
      if (!target) return undefined;

      return {
        provider: INTEGRATION_PROVIDERS[target.provider],
        externalRef: externalRefOfTarget(target),
        url: (target.url ?? "").split("#")[0] ?? "",
      };
    });
    this.#key = $derived.by(() => {
      const lookup = this.#lookup;
      const orgId = this.#zero?.context?.orgId;

      return lookup && orgId ? `${orgId}:${lookup.externalRef}` : undefined;
    });
    this.#query = this.#zero
      ? useZeroQuery(
          () => (this.#lookup ? queries.connectorResources.byRef(this.#lookup) : undefined),
          { ttl: REFERENCE_QUERY_TTL },
        )
      : undefined;
    this.#complete = $derived(this.#query?.complete ?? true);
    this.#row = $derived(this.#query?.current as ConnectorResourceRow | undefined);
    this.#record = $derived(this.#row ? connectorRecordOfRow(this.#row) : undefined);
    this.#fallback = $derived.by(() => {
      const resolved = this.#resolved;

      return resolved && resolved.key === this.#key ? resolved.details : undefined;
    });
    this.#details = $derived.by(() => {
      const fromRow = this.#record
        ? Option.getOrUndefined(referenceDetailsOfRecord(this.#record))
        : undefined;

      return fromRow ?? this.#fallback;
    });
    this.#rowState = $derived(this.#record ? connectorResourceStateOf(this.#record) : undefined);
    this.#pill = $derived.by(() => {
      if (this.#rowState) return this.#rowState;

      return this.#fallback
        ? connectorResourceStateOf(snapshotOfReferenceDetails(this.#fallback))
        : undefined;
    });
    this.#graced = $derived(this.#gracedKey !== undefined && this.#gracedKey === this.#key);
    this.#failure = $derived(this.#key === undefined ? undefined : attempts.get(this.#key));
    this.#status = $derived.by(() => {
      if (!this.#target) return "missing";
      if (this.#row?.goneAt != null) return "removed";
      if (this.#details) return "ready";
      if (this.#failure !== undefined) return "error";
      if (this.#row) return "placeholder";

      return this.#complete ? "missing" : "loading";
    });
    this.#fetching = $derived.by(() => {
      const key = this.#key;
      if (key === undefined || this.#details !== undefined) return false;
      if (this.#status === "removed" || this.#failure !== undefined) return false;
      if (!(this.#adapter && this.#interactive())) return false;

      return attempts.has(key) || (this.#status === "loading" && this.#graced);
    });

    $effect(() => {
      const key = this.#key;

      if (key === undefined || this.#complete || this.#graced) return;
      if (!(this.#adapter && this.#interactive())) return;

      const timer = setTimeout(() => {
        this.#gracedKey = key;
      }, RESOLVE_GRACE_MS);

      return () => clearTimeout(timer);
    });

    $effect(() => {
      const key = this.#key;
      const target = this.#target;
      const adapter = this.#adapter;
      const status = this.#status;
      const wanted =
        status === "missing" || status === "placeholder" || (status === "loading" && this.#graced);

      if (!(key && target && adapter && wanted && this.#interactive())) return;
      if (attempts.has(key)) return;

      attempts.set(key, undefined);
      void adapter.resolve(target).then(
        (details) => {
          this.#resolved = { key, details };
        },
        (error: unknown) => attempts.set(key, error),
      );
    });

    $effect(() => {
      const target = this.#target;
      const refresh = this.#adapter?.requestRefresh;
      const pill = this.#rowState;
      const live = pill !== undefined && !pill.terminal && this.#status !== "removed";
      const open = this.#preview();

      if (!open) this.#opened = false;
      if (!(target && refresh && live && this.#interactive())) return;

      observeVisibility();
      if (!documentVisibility.current) return;

      if (open && !this.#opened) {
        this.#opened = true;
        void refresh(target);
      }

      const every = open ? PREVIEW_REFRESH_MS : CHIP_REFRESH_MS;
      const timer = setInterval(() => void refresh(target), every);

      return () => clearInterval(timer);
    });
  }

  get target() {
    return this.#target;
  }

  get status() {
    return this.#status;
  }

  get fetching() {
    return this.#fetching;
  }

  get attrs() {
    return this.#attrs;
  }

  get details() {
    return this.#details;
  }

  get resourceState() {
    return this.#pill;
  }

  get error() {
    return this.#failure;
  }

  get navigationDetails() {
    return this.#details === undefined
      ? undefined
      : referenceNavigationDetails(this.#details, this.#attrs.url);
  }

  get recordTitle() {
    const synced = this.#record?.syncedAt == null ? undefined : this.#record;
    const fromRecord = this.#details ? referenceDetailLabel(this.#details) : (synced?.title ?? "");

    return fromRecord === "" ? undefined : fromRecord;
  }

  retry = () => {
    const key = this.#key;
    if (key === undefined) return;

    attempts.delete(key);
  };
}

export type ConnectorReference = ConnectorReferenceStore;

export const useConnectorReference = (
  attrs: () => ExternalReferenceAttrs,
  options?: UseConnectorReferenceOptions,
) => new ConnectorReferenceStore(attrs, options);
