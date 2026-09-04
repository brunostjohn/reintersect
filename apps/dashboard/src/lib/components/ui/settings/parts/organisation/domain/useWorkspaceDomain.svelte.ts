import { queries } from "@reintersect/zero";
import { createMutation, createQuery } from "@tanstack/svelte-query";
import { Effect, Match, Option } from "effect";
import { useDebounce } from "runed";
import { createAuthQuery } from "$lib/components/authQuery";
import { useZeroQuery } from "$lib/components/zero";
import { WORKSPACE_FALLBACK_NAME } from "$lib/constants";
import { eq, WorkspaceDomainRPCClient } from "$lib/effect";
import { useOrgPermissions } from "$lib/hooks";
import {
  DOMAIN_AUTO_JOIN_FAILED_LINE,
  DOMAIN_CLAIM_FAILED_LINE,
  DOMAIN_RELEASE_FAILED_LINE,
  domainReasonLine,
  NO_DOMAIN_CLAIMED_LINE,
  NOT_WORKSPACE_OWNER_LINE,
} from "./domainCopy";

const PREVIEW_DEBOUNCE_MS = 300;
const PREVIEW_STALE_MS = 30_000;

type DomainFailure =
  | {
      readonly _tag: "DomainNotClaimable";
      readonly domain: string;
      readonly reason: "invalid" | "public" | "unclaimed";
    }
  | { readonly _tag: "DomainMismatch"; readonly domain: string }
  | { readonly _tag: "DomainAlreadyClaimed"; readonly domain: string }
  | { readonly _tag: "NotWorkspaceOwner" }
  | { readonly _tag: string };

type DomainMutationError =
  | { readonly _tag: "EffectQueryFailure"; readonly failure: DomainFailure }
  | { readonly _tag: "EffectQueryDefect" };

const domainFromEmail = (email: string | undefined) =>
  Option.fromNullable(email?.split("@").at(1)?.trim().toLowerCase()).pipe(
    Option.filter((domain) => domain.length > 0),
    Option.getOrElse(() => ""),
  );

const failureLine = (error: DomainMutationError | null, fallback: string) => {
  if (error === null) return null;
  if (error._tag === "EffectQueryDefect") return fallback;

  return Match.value(error.failure).pipe(
    Match.tag("DomainNotClaimable", ({ domain, reason }) =>
      reason === "unclaimed" ? NO_DOMAIN_CLAIMED_LINE : domainReasonLine(reason, domain),
    ),
    Match.tag("DomainMismatch", ({ domain }) => domainReasonLine("mismatch", domain)),
    Match.tag("DomainAlreadyClaimed", ({ domain }) => domainReasonLine("claimed", domain)),
    Match.tag("NotWorkspaceOwner", () => NOT_WORKSPACE_OWNER_LINE),
    Match.orElse(() => fallback),
  );
};

export class WorkspaceDomainStore {
  readonly #permissions = useOrgPermissions();
  readonly #orgQuery = useZeroQuery(() => queries.orgs.current());
  readonly #authQuery = createAuthQuery();

  readonly #ready = $derived(this.#permissions.query.complete && this.#orgQuery.complete);
  readonly #isOwner = $derived(this.#permissions.hasRole("owner"));
  readonly #isAdmin = $derived(this.#permissions.hasRole("admin") && !this.#isOwner);
  readonly #workspaceName = $derived(this.#orgQuery.current?.name ?? WORKSPACE_FALLBACK_NAME);
  readonly #claimedDomain = $derived(this.#orgQuery.current?.emailDomain ?? null);
  readonly #autoJoinEnabled = $derived(this.#orgQuery.current?.letUsersJoinByDomain ?? false);
  readonly #ownDomain = $derived(domainFromEmail(this.#authQuery.data?.user?.email));

  #typedInput = $state<string | null>(null);
  #settledInput = $state<string | null>(null);
  #autoJoin = $state(true);

  readonly #input = $derived(this.#typedInput ?? this.#ownDomain);
  readonly #typedDomain = $derived(this.#input.trim().toLowerCase());
  readonly #previewDomain = $derived((this.#settledInput ?? this.#ownDomain).trim().toLowerCase());
  readonly #previewDebounce = useDebounce((value: string) => {
    this.#settledInput = value;
  }, PREVIEW_DEBOUNCE_MS);

  readonly #previewQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["workspaceDomainPreview", this.#previewDomain],
      enabled: this.#isOwner && this.#claimedDomain === null && this.#previewDomain.length > 0,
      staleTime: PREVIEW_STALE_MS,
      retry: false,
      queryFn: () =>
        Effect.gen(this, function* () {
          const client = yield* WorkspaceDomainRPCClient;

          return yield* client.PreviewWorkspaceDomain({ domain: this.#previewDomain });
        }),
    }),
  );
  readonly #preview = $derived(this.#previewQuery.data ?? null);
  readonly #previewing = $derived(this.#previewDebounce.pending || this.#previewQuery.isFetching);

  readonly #claimMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["claimWorkspaceDomain"],
      mutationFn: Effect.fnUntraced(function* (payload: { domain: string; autoJoin: boolean }) {
        const client = yield* WorkspaceDomainRPCClient;

        return yield* client.ClaimWorkspaceDomain(payload);
      }),
    }),
  );
  readonly #releaseMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["releaseWorkspaceDomain"],
      mutationFn: Effect.fnUntraced(function* () {
        const client = yield* WorkspaceDomainRPCClient;

        return yield* client.ReleaseWorkspaceDomain();
      }),
    }),
  );
  readonly #autoJoinMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["setWorkspaceDomainAutoJoin"],
      mutationFn: Effect.fnUntraced(function* (payload: { enabled: boolean }) {
        const client = yield* WorkspaceDomainRPCClient;

        return yield* client.SetWorkspaceDomainAutoJoin(payload);
      }),
    }),
  );

  get ready() {
    return this.#ready;
  }

  get isOwner() {
    return this.#isOwner;
  }

  get isAdmin() {
    return this.#isAdmin;
  }

  get workspaceName() {
    return this.#workspaceName;
  }

  get claimedDomain() {
    return this.#claimedDomain;
  }

  get autoJoinEnabled() {
    return this.#autoJoinEnabled;
  }

  get input() {
    return this.#input;
  }

  get typedDomain() {
    return this.#typedDomain;
  }

  get autoJoin() {
    return this.#autoJoin;
  }

  set autoJoin(value: boolean) {
    this.#autoJoin = value;
  }

  get preview() {
    return this.#preview;
  }

  get previewing() {
    return this.#previewing;
  }

  get previewFailed() {
    return this.#previewQuery.isError;
  }

  get reasonLine() {
    const preview = this.#preview;
    if (this.#previewing || preview === null || preview.reason === null) return null;

    return domainReasonLine(preview.reason, preview.domain);
  }

  get canClaim() {
    return !this.#previewing && this.#preview?.claimable === true && !this.#claimMutation.isPending;
  }

  get claiming() {
    return this.#claimMutation.isPending;
  }

  get releasing() {
    return this.#releaseMutation.isPending;
  }

  get savingAutoJoin() {
    return this.#autoJoinMutation.isPending;
  }

  get claimFailure() {
    return failureLine(this.#claimMutation.error, DOMAIN_CLAIM_FAILED_LINE);
  }

  get releaseFailure() {
    return failureLine(this.#releaseMutation.error, DOMAIN_RELEASE_FAILED_LINE);
  }

  get autoJoinFailure() {
    return failureLine(this.#autoJoinMutation.error, DOMAIN_AUTO_JOIN_FAILED_LINE);
  }

  handleInput = (value: string) => {
    this.#typedInput = value;
    void this.#previewDebounce(value.trim().toLowerCase());
  };

  retryPreview = () => {
    void this.#previewQuery.refetch();
  };

  claim = () => {
    this.#claimMutation.mutate({ domain: this.#previewDomain, autoJoin: this.#autoJoin });
  };

  release = () => {
    this.#releaseMutation.mutate(undefined);
  };

  setAutoJoin = (enabled: boolean) => {
    this.#autoJoinMutation.mutate({ enabled });
  };
}

export const useWorkspaceDomain = () => new WorkspaceDomainStore();
