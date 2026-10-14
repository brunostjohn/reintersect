import { connectionKindLock, isChatCapableCircle } from "@reintersect/database/circleChat";
import { queries } from "@reintersect/zero";
import { Option } from "effect";
import { isCircleChatSurface } from "$lib/components/circleChat/shell/circleViews";
import { useZeroQuery } from "$lib/components/zero";
import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";

class CircleChatSettings {
  readonly #flag = useCircleChatFlag();
  #circle;
  #teamId;
  #membership;
  #team;
  #settled;
  #state;
  #kindLock;

  constructor(slug: () => string) {
    this.#circle = useZeroQuery(() => queries.circles.findBySlug({ teamSlug: slug() }));
    this.#teamId = $derived(
      !this.#circle.stale && this.#circle.current?.slug === slug()
        ? this.#circle.current.id
        : undefined,
    );
    this.#membership = useZeroQuery(() =>
      this.#flag.flagValue === true && this.#teamId !== undefined
        ? queries.circleChat.membership({ teamId: this.#teamId })
        : undefined,
    );
    this.#team = $derived.by(() => {
      const team = this.#membership.current?.team;

      return team?.id === this.#teamId ? team : undefined;
    });
    this.#settled = $derived.by(() => {
      if (this.#teamId === undefined) {
        return !this.#circle.stale && (this.#circle.notFound || this.#circle.error !== undefined);
      }

      return (
        !this.#membership.stale &&
        (this.#membership.complete || this.#membership.error !== undefined)
      );
    });
    this.#state = $derived.by(() => {
      if (this.#flag.flagValue === undefined) return "pending";
      if (this.#flag.flagValue !== true) return "unavailable";
      if (this.#team === undefined) return this.#settled ? "unavailable" : "pending";

      const chatCapable = isChatCapableCircle(this.#team);

      if (!isCircleChatSurface({ flag: true, kind: "chat", chatCapable })) return "unavailable";

      return this.#team.kind === "chat" ? "chat" : "posts";
    });
    this.#kindLock = $derived(
      this.#flag.flagValue === true && this.#team !== undefined
        ? Option.getOrUndefined(connectionKindLock(this.#team))
        : undefined,
    );
  }

  get state() {
    return this.#state;
  }

  get teamId() {
    return this.#teamId;
  }

  get kind() {
    return this.#team?.kind;
  }

  get notificationMode() {
    return this.#membership.current?.chatNotificationMode;
  }

  get kindLock() {
    return this.#kindLock;
  }

  get kindEditable() {
    return this.#state === "chat" || this.#state === "posts" || this.#kindLock !== undefined;
  }
}

export const useCircleChatSettings = (slug: () => string) => new CircleChatSettings(slug);
