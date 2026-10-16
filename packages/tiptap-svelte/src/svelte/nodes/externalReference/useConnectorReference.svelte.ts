import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
import type {
  ConnectorResourceRecord,
  ConnectorResourceState,
} from "@reintersect/effect/schema/connectorResourceProjection";
import type {
  ExternalReferenceDetails,
  ExternalReferenceTarget,
} from "@reintersect/effect/schema/externalReferences";
import type { ExternalReferenceAttrs } from "@reintersect/tiptap/isomorphic";
import type { ConnectorResourceRow } from "./connectorRow";
import type {
  ConnectorResourceLookup,
  ExternalReferenceAdapter,
  ReferenceDataAdapter,
  ReferenceFallback,
} from "./types";
import type { ReferenceImageUrls } from "./webImages";
import { externalRefOfTarget } from "@reintersect/effect/schema/connectorReferences";
import {
  connectorResourceStateOf,
  referenceDetailsOfRecord,
  snapshotOfReferenceDetails,
} from "@reintersect/effect/schema/connectorResourceProjection";
import { Option } from "effect";
import { BROWSER } from "esm-env";
import { SvelteMap } from "svelte/reactivity";
import { useContentMutations } from "#svelte/adapters/contentMutations.ts";
import { useExternalReferenceAdapter } from "./adapter";
import { connectorRecordOfRow } from "./connectorRow";
import { useReferenceDataAdapter } from "./dataAdapter";
import { referenceDetailLabel, referenceNavigationDetails } from "./presentation";
import { referenceTargetOfAttrs } from "./targets";
import { referenceImageLayout, referenceImageSources } from "./webImages";

export type ConnectorReferenceStatus =
  | "loading"
  | "ready"
  | "placeholder"
  | "removed"
  | "missing"
  | "error";

interface UseConnectorReferenceOptions {
  preview?: () => boolean;
  interactive?: () => boolean;
  fallback?: () => ReferenceFallback | undefined;
}

const CHIP_REFRESH_MS = 60_000;
const PREVIEW_REFRESH_MS = 30_000;
const RESOLVE_GRACE_MS = 700;
const WEB_STALE_AFTER_MS = 7 * 24 * 60 * 60 * 1000;

const attempts = BROWSER ? new SvelteMap<string, unknown>() : undefined;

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

const INTEGRATION_PROVIDERS: Record<
  ExternalReferenceTarget["provider"],
  ConnectorResourceProviderValue
> = {
  github: "Github",
  linear: "Linear",
  granola: "Granola",
  web: "Web",
  reintersect: "Reintersect",
  integration: "Integration",
};

const lookupUrlOf = (target: ExternalReferenceTarget) =>
  target.provider === "reintersect" ? "" : ((target.url ?? "").split("#")[0] ?? "");

const isSettledTarget = (target: ExternalReferenceTarget | undefined) =>
  target?.provider === "web" || target?.provider === "reintersect";

const isStaleWebPage = (details: ExternalReferenceDetails | undefined) =>
  details?.provider === "web" &&
  details.fetchedAt !== null &&
  Date.now() - Date.parse(details.fetchedAt) > WEB_STALE_AFTER_MS;

const imageSourcesOf = (
  details: ExternalReferenceDetails | undefined,
  imageUrls: ReferenceImageUrls | undefined,
) => {
  if (details?.provider !== "web" || details.image === null || !imageUrls) return undefined;

  return referenceImageSources({
    webPageId: details.webPageId,
    image: details.image,
    layout: referenceImageLayout(details.image),
    linkImage: imageUrls.linkImage,
  });
};

class ConnectorReferenceStore {
  readonly #adapter: ExternalReferenceAdapter | undefined = useExternalReferenceAdapter();
  readonly #data: ReferenceDataAdapter | undefined = useReferenceDataAdapter();
  readonly #mutations = useContentMutations();
  readonly #preview: () => boolean;
  readonly #interactive: () => boolean;
  #attrs: ExternalReferenceAttrs;
  #target: ExternalReferenceTarget | undefined;
  #lookup: ConnectorResourceLookup | undefined;
  #key: string | undefined;
  #query;
  #complete: boolean;
  #row: ConnectorResourceRow | undefined;
  #record: ConnectorResourceRecord | undefined;
  #resolved = $state<{ readonly key: string; readonly details: ExternalReferenceDetails }>();
  #resolvedDetails: ExternalReferenceDetails | undefined;
  #details: ExternalReferenceDetails | undefined;
  #rowState: ConnectorResourceState | undefined;
  #pill: ConnectorResourceState | undefined;
  #gracedKey = $state<string | undefined>(undefined);
  #graced: boolean;
  #opened = false;
  #failure: unknown;
  #status: ConnectorReferenceStatus;
  #fetching: boolean;
  #fallback: ReferenceFallback | undefined;
  #imageSources: ReturnType<typeof imageSourcesOf>;

  constructor(attrs: () => ExternalReferenceAttrs, options: UseConnectorReferenceOptions = {}) {
    this.#preview = options.preview ?? (() => false);
    this.#interactive = () => (options.interactive?.() ?? true) && this.#mutations.enabled;
    this.#attrs = $derived(attrs());
    this.#target = $derived(referenceTargetOfAttrs(this.#attrs));
    this.#lookup = $derived.by(() => {
      const target = this.#target;
      if (!target) return undefined;

      return {
        provider: INTEGRATION_PROVIDERS[target.provider],
        externalRef: externalRefOfTarget(target),
        url: lookupUrlOf(target),
      };
    });
    this.#key = $derived.by(() => {
      const lookup = this.#lookup;
      const scope = this.#data?.scope;

      return lookup && scope ? `${scope}:${lookup.externalRef}` : undefined;
    });
    this.#query = this.#data?.useConnectorResource(() => this.#lookup);
    this.#complete = $derived(
      this.#query === undefined ||
        this.#query.status === "complete" ||
        this.#query.status === "notFound",
    );
    this.#row = $derived(this.#query?.current);
    this.#record = $derived(this.#row ? connectorRecordOfRow(this.#row) : undefined);
    this.#resolvedDetails = $derived.by(() => {
      const resolved = this.#resolved;

      return resolved && resolved.key === this.#key ? resolved.details : undefined;
    });
    this.#details = $derived.by(() => {
      const fromRow = this.#record
        ? Option.getOrUndefined(referenceDetailsOfRecord(this.#record))
        : undefined;

      return fromRow ?? this.#resolvedDetails;
    });
    this.#rowState = $derived(this.#record ? connectorResourceStateOf(this.#record) : undefined);
    this.#pill = $derived.by(() => {
      if (this.#rowState) return this.#rowState;

      return this.#resolvedDetails
        ? connectorResourceStateOf(snapshotOfReferenceDetails(this.#resolvedDetails))
        : undefined;
    });
    this.#graced = $derived(this.#gracedKey !== undefined && this.#gracedKey === this.#key);
    this.#failure = $derived(this.#key === undefined ? undefined : attempts?.get(this.#key));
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

      return attempts?.has(key) === true || (this.#status === "loading" && this.#graced);
    });
    this.#fallback = $derived(options.fallback?.());
    this.#imageSources = $derived(imageSourcesOf(this.#details, this.#data?.imageUrls));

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

      if (!(attempts && key && target && adapter && wanted && this.#interactive())) return;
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
      if (isSettledTarget(target)) {
        this.#refreshStaleOnOpen(target, open);
        return;
      }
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

  #refreshStaleOnOpen = (target: ExternalReferenceTarget | undefined, open: boolean) => {
    const refresh = this.#adapter?.requestRefresh;

    if (!(target && refresh && open && !this.#opened && this.#interactive())) return;
    if (!isStaleWebPage(this.#details)) return;

    this.#opened = true;
    void refresh(target);
  };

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

  get fallback() {
    return this.#fallback;
  }

  get imageSources() {
    return this.#imageSources;
  }

  get navigationDetails() {
    return this.#details === undefined
      ? undefined
      : referenceNavigationDetails(this.#details, this.#attrs.url);
  }

  get recordTitle() {
    const synced = this.#record?.syncedAt == null ? undefined : this.#record;
    const fromRecord = this.#details ? referenceDetailLabel(this.#details) : (synced?.title ?? "");
    if (fromRecord !== "") return fromRecord;

    return this.#details ? undefined : this.#fallback?.title;
  }

  retry = () => {
    const key = this.#key;
    if (key === undefined) return;

    attempts?.delete(key);
  };
}

export type ConnectorReference = ConnectorReferenceStore;

export const useConnectorReference = (
  attrs: () => ExternalReferenceAttrs,
  options?: UseConnectorReferenceOptions,
) => new ConnectorReferenceStore(attrs, options);
