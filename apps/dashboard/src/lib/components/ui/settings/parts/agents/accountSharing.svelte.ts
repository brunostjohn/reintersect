import type { ModelShareReserve } from "@reintersect/effect/schema";
import { m } from "@reintersect/copy/messages";
import { mutators, queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useZeroMutation, useZeroQuery } from "$lib/components/zero";

export type ShareDialogTarget =
  | { readonly kind: "share"; readonly authId: string | null }
  | {
      readonly kind: "reserve";
      readonly authId: string;
      readonly reservePercent: ModelShareReserve;
    };

export interface ShareArgs {
  readonly authId: string;
  readonly reservePercent: ModelShareReserve;
}

export class AccountSharing {
  readonly #sharesQuery;
  readonly #workspaceQuery;
  readonly #share;
  readonly #setReserve;
  readonly #unshare;

  #target = $state<ShareDialogTarget | null>(null);

  constructor() {
    this.#sharesQuery = useZeroQuery(() => queries.modelPool.shares());
    this.#workspaceQuery = useZeroQuery(() => queries.orgs.current());
    this.#share = useZeroMutation(() => ({
      mutator: mutators.modelPool.share,
      errorMessage: m.settings_agents_pool_share_failed(),
    }));
    this.#setReserve = useZeroMutation(() => ({
      mutator: mutators.modelPool.setReserve,
      errorMessage: m.settings_agents_pool_reserve_failed(),
    }));
    this.#unshare = useZeroMutation(() => ({
      mutator: mutators.modelPool.unshare,
      errorMessage: m.settings_agents_pool_unshare_failed(),
    }));
  }

  get sharesQuery() {
    return this.#sharesQuery;
  }

  get shares() {
    return this.#sharesQuery.current ?? [];
  }

  get workspaceName() {
    return this.#workspaceQuery.current?.name;
  }

  get target() {
    return this.#target;
  }

  shareOf = (authId: string) =>
    Option.getOrUndefined(Array.findFirst(this.shares, (share) => share.authId === authId));

  openShare = (authId: string | null) => {
    this.#target = { kind: "share", authId };
  };

  openReserve = (authId: string, reservePercent: ModelShareReserve) => {
    this.#target = { kind: "reserve", authId, reservePercent };
  };

  close = () => {
    this.#target = null;
  };

  share = (args: ShareArgs) => void this.#share.mutate(args);

  setReserve = (args: ShareArgs) => void this.#setReserve.mutate(args);

  stopSharing = (authId: string) => void this.#unshare.mutate({ authId });
}
