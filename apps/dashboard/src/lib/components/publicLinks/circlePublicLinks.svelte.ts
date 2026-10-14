import type { QueryResultType } from "@reintersect/database/zero";
import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import { canSharePublicly } from "@reintersect/effect/publicLinks";
import { isPublicLinkTokenShape } from "@reintersect/effect/schema/permalinkUrls";
import { queries } from "@reintersect/zero";
import { Array, HashMap, Option } from "effect";
import { getContext, setContext } from "svelte";
import { useCircleConnection } from "$lib/components/connect/circleConnection.svelte";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
import { usePublicLinksFlag } from "./usePublicLinksFlag.svelte";

export type CirclePublicLinkRow = QueryResultType<typeof queries.publicLinks.circleLinks>[number];

export interface PublicLinkShareRequest {
  readonly source: PublicLinkSource;
  readonly entry: PublicLinkEntry;
}

const CIRCLE_PUBLIC_LINKS_KEY = Symbol("circlePublicLinks");

const CONVERSATION_KINDS: ReadonlyArray<CirclePublicLinkRow["kind"]> = ["chatConversation", "post"];

class CirclePublicLinks {
  readonly #teamId: () => string | undefined;
  readonly #flag = usePublicLinksFlag();
  readonly #chatFlag = useCircleChatFlag();
  readonly #connection;
  readonly #org = useZeroQuery(() => queries.orgs.current());
  readonly #circle;
  readonly #links;
  #request = $state.raw<PublicLinkShareRequest | null>(null);
  #requestCount = $state(0);
  #open = $state(false);

  readonly #settled = $derived.by(() =>
    Array.filter(this.#links.current ?? [], ({ token }) => isPublicLinkTokenShape(token)),
  );
  readonly #byMessage = $derived.by(() =>
    HashMap.fromIterable(
      Array.filterMap(this.#settled, (link) =>
        Option.map(Option.fromNullable(link.messageId), (messageId) => [messageId, link] as const),
      ),
    ),
  );
  readonly #shareable = $derived.by(() => {
    const circle = this.#circle.current;

    if (circle === undefined || !this.#connection.complete) return false;

    return canSharePublicly({
      flagOn: this.#flag.flagValue,
      workspaceEnabled: this.#org.current?.publicLinksEnabled === true,
      target: {
        kind: "chatMessage",
        circle: { external: circle.external, connected: this.#connection.identity !== undefined },
        unsupported: false,
        chatSurface: this.#chatFlag.flagValue === true && circle.kind === "chat",
      },
    });
  });

  constructor(teamId: () => string | undefined) {
    this.#teamId = teamId;
    this.#connection = useCircleConnection(teamId);
    this.#circle = useZeroQuery(() => {
      const circleId = teamId();

      return circleId === undefined ? undefined : queries.circles.byId({ circleId });
    });
    this.#links = useZeroQuery(() => {
      const circleId = teamId();

      return circleId === undefined
        ? undefined
        : queries.publicLinks.circleLinks({ teamId: circleId });
    });
  }

  get teamId() {
    return this.#teamId();
  }

  get shareable() {
    return this.#shareable;
  }

  get request() {
    return this.#request;
  }

  get requestCount() {
    return this.#requestCount;
  }

  get open() {
    return this.#open;
  }

  set open(next: boolean) {
    this.#open = next;
  }

  forMessage(messageId: string) {
    return Option.getOrUndefined(HashMap.get(this.#byMessage, messageId));
  }

  forConversation(postId: string) {
    const links = Array.filter(this.#settled, (link) => link.postId === postId);

    return Option.getOrUndefined(
      Array.findFirst(CONVERSATION_KINDS, (kind) =>
        Array.findFirst(links, (link) => link.kind === kind),
      ),
    );
  }

  share(request: PublicLinkShareRequest) {
    this.#request = request;
    this.#requestCount += 1;
    this.#open = true;
  }
}

export const provideCirclePublicLinks = (teamId: () => string | undefined) =>
  setContext(CIRCLE_PUBLIC_LINKS_KEY, new CirclePublicLinks(teamId));

export const useCirclePublicLinks = () =>
  getContext<CirclePublicLinks | undefined>(CIRCLE_PUBLIC_LINKS_KEY);
