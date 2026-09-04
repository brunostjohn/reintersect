import { queries } from "@reintersect/zero";
import { createMutation, createQuery } from "@tanstack/svelte-query";
import { Effect, Match, Option } from "effect";
import { analytics } from "$lib/analytics";
import { createAuthQuery } from "$lib/components/authQuery";
import { useZeroQuery } from "$lib/components/zero";
import { WORKSPACE_FALLBACK_NAME } from "$lib/constants";
import { eq, WorkspaceDomainRPCClient } from "$lib/effect";
import {
  DOMAIN_CLAIM_FAILED_LINE,
  domainReasonLine,
  NOT_WORKSPACE_OWNER_LINE,
} from "./domainStepCopy";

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

type ClaimError =
  | { readonly _tag: "EffectQueryFailure"; readonly failure: DomainFailure }
  | { readonly _tag: "EffectQueryDefect" };

const domainFromEmail = (email: string | undefined) =>
  Option.fromNullable(email?.split("@").at(1)?.trim().toLowerCase()).pipe(
    Option.filter((domain) => domain.length > 0),
    Option.getOrElse(() => ""),
  );

const claimFailureLine = (error: ClaimError | null) => {
  if (error === null) return null;
  if (error._tag === "EffectQueryDefect") return DOMAIN_CLAIM_FAILED_LINE;

  return Match.value(error.failure).pipe(
    Match.tag("DomainNotClaimable", ({ domain, reason }) =>
      reason === "unclaimed" ? DOMAIN_CLAIM_FAILED_LINE : domainReasonLine(reason, domain),
    ),
    Match.tag("DomainMismatch", ({ domain }) => domainReasonLine("mismatch", domain)),
    Match.tag("DomainAlreadyClaimed", ({ domain }) => domainReasonLine("claimed", domain)),
    Match.tag("NotWorkspaceOwner", () => NOT_WORKSPACE_OWNER_LINE),
    Match.orElse(() => DOMAIN_CLAIM_FAILED_LINE),
  );
};

const claimFailureReason = (error: ClaimError) => {
  if (error._tag === "EffectQueryDefect") return "unknown" as const;

  return Match.value(error.failure).pipe(
    Match.tag("DomainNotClaimable", ({ reason }) => reason),
    Match.tag("DomainAlreadyClaimed", () => "claimed" as const),
    Match.orElse(() => "unknown" as const),
  );
};

export class DomainStepState {
  readonly #authQuery = createAuthQuery();
  readonly #orgQuery = useZeroQuery(() => queries.orgs.current());

  readonly #domain = $derived(domainFromEmail(this.#authQuery.data?.user?.email));
  readonly #workspace = $derived(this.#orgQuery.current?.name ?? WORKSPACE_FALLBACK_NAME);
  readonly #alreadyClaimed = $derived((this.#orgQuery.current?.emailDomain ?? "").length > 0);

  #autoJoin = $state(true);
  #justClaimed = $state(false);

  readonly #previewQuery = createQuery(() =>
    eq.queryOptions({
      queryKey: ["onboardingDomainPreview", this.#domain],
      enabled: this.#domain.length > 0 && !this.#alreadyClaimed,
      staleTime: PREVIEW_STALE_MS,
      retry: false,
      queryFn: () =>
        Effect.gen(this, function* () {
          const client = yield* WorkspaceDomainRPCClient;

          return yield* client.PreviewWorkspaceDomain({ domain: this.#domain });
        }),
    }),
  );
  readonly #preview = $derived(this.#previewQuery.data ?? null);
  readonly #reason = $derived(this.#preview?.reason ?? null);

  readonly #claimMutation = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["claimOnboardingDomain"],
      mutationFn: Effect.fnUntraced(function* (payload: { domain: string; autoJoin: boolean }) {
        const client = yield* WorkspaceDomainRPCClient;

        return yield* client.ClaimWorkspaceDomain(payload);
      }),
      onSuccess: () => {
        this.#justClaimed = true;
      },
    }),
  );

  get domain() {
    return this.#domain;
  }

  get workspace() {
    return this.#workspace;
  }

  get preview() {
    return this.#preview;
  }

  get previewing() {
    return this.#previewQuery.isFetching;
  }

  get previewFailed() {
    return this.#previewQuery.isError;
  }

  get claimable() {
    return this.#preview?.claimable === true;
  }

  get reason() {
    return this.#reason;
  }

  get autoJoin() {
    return this.#autoJoin;
  }

  set autoJoin(value: boolean) {
    this.#autoJoin = value;
  }

  get alreadyClaimed() {
    return this.#alreadyClaimed;
  }

  get justClaimed() {
    return this.#justClaimed;
  }

  get claimed() {
    return this.#justClaimed || this.#alreadyClaimed;
  }

  get isPending() {
    return this.#claimMutation.isPending;
  }

  get failure() {
    return claimFailureLine(this.#claimMutation.error);
  }

  retryPreview = () => {
    void this.#previewQuery.refetch();
  };

  claim = (onClaimed?: () => void) => {
    const autoJoin = this.#autoJoin;

    this.#claimMutation.mutate(
      { domain: this.#domain, autoJoin },
      {
        onSuccess: () => {
          analytics.capture("onboarding_domain_claimed", { auto_join: autoJoin });
          onClaimed?.();
        },
        onError: (error) => {
          analytics.capture("onboarding_domain_claim_failed", {
            reason: claimFailureReason(error),
          });
        },
      },
    );
  };
}

export const useDomainStep = () => new DomainStepState();
