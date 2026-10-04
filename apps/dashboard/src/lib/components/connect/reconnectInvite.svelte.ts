import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { queries } from "@reintersect/zero";
import { Array, Option, pipe, Schema } from "effect";
import { PersistedState } from "runed";
import { useZeroQuery } from "$lib/components/zero";
import { hasCurrentRole } from "$lib/hooks/rolePermissions";
import { useConnectFlag } from "./useConnectFlag.svelte";

export const RECONNECT_BANNER_STORAGE_KEY = "reintersect::preferences::connect-reconnect-dismissed";

const CIRCLE_ADMIN_ROLES: ReadonlyArray<string> = ["owner", "admin"];

const DismissedCirclesSchema = Schema.Array(Schema.String);

export class ReconnectInviteState {
  #teamId = $state.raw<() => string | undefined>(() => undefined);

  readonly #connectFlag = useConnectFlag();
  readonly #dismissed = new PersistedState<unknown>(RECONNECT_BANNER_STORAGE_KEY, []);

  readonly #enabledTeamId = $derived(
    this.#connectFlag.flagValue === true ? this.#teamId() : undefined,
  );
  readonly #importQuery = useZeroQuery(() =>
    this.#enabledTeamId === undefined ? undefined : queries.slackImports.latest({}),
  );
  readonly #reconnectGroup = $derived(
    pipe(
      this.#importQuery.current?.groups ?? [],
      Array.findFirst(
        (group) =>
          group.teamId === this.#enabledTeamId &&
          Array.some(group.channels, (channel) => channel.reconnectAfterImport),
      ),
      Option.getOrUndefined,
    ),
  );
  readonly #membershipQuery = useZeroQuery(() => {
    const teamSlug = this.#reconnectGroup?.team?.slug;

    return teamSlug === undefined ? undefined : queries.circles.meMember({ teamSlug });
  });
  readonly #connectionQuery = useZeroQuery(() =>
    this.#reconnectGroup === undefined || this.#enabledTeamId === undefined
      ? undefined
      : queries.connect.forCircle({ teamId: this.#enabledTeamId }),
  );

  readonly #membership = $derived(this.#membershipQuery.current);
  readonly #circleAdmin = $derived(
    this.#membership !== undefined &&
      !this.#membership.disabled &&
      hasCurrentRole(this.#membership.role, CIRCLE_ADMIN_ROLES),
  );
  readonly #connection = $derived(this.#connectionQuery.current);
  readonly #awaitingPeer = $derived(
    this.#connection !== undefined &&
      this.#connection.role === "host" &&
      !connectIdentity(this.#connection).live,
  );
  readonly #dismissedCircles = $derived(
    Schema.is(DismissedCirclesSchema)(this.#dismissed.current) ? this.#dismissed.current : [],
  );
  readonly #visible = $derived(
    this.#reconnectGroup !== undefined &&
      this.#circleAdmin &&
      this.#awaitingPeer &&
      !Array.contains(this.#dismissedCircles, this.#enabledTeamId ?? ""),
  );

  constructor(teamId: () => string | undefined) {
    this.#teamId = teamId;
  }

  get connectionId() {
    return this.#visible ? this.#connection?.connectionId : undefined;
  }

  dismiss = () => {
    const id = this.#enabledTeamId;

    if (id !== undefined) this.#dismissed.current = Array.append(this.#dismissedCircles, id);
  };
}

export const useReconnectInvite = (teamId: () => string | undefined) =>
  new ReconnectInviteState(teamId);
