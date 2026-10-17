import type { AutoShareChoice } from "@reintersect/zero/mutations";
import { queries } from "@reintersect/zero";
import { isUnconnectedCircle } from "@reintersect/zero/helpers";
import { useZeroQuery } from "@reintersect/zero-svelte";

export type AutoShareIntent = AutoShareChoice["_tag"];

interface DraftSharingInputs {
  readonly conversationId: () => string | undefined;
  readonly draftId: () => string;
}

export class DraftSharing {
  readonly #inputs: DraftSharingInputs;
  readonly #autoShare;
  readonly #circles;
  #privateDraftId = $state<string>();

  constructor(inputs: DraftSharingInputs) {
    this.#inputs = inputs;
    this.#autoShare = useZeroQuery(() =>
      inputs.conversationId() === undefined ? queries.orgs.agentChatAutoShare() : undefined,
    );
    this.#circles = useZeroQuery(() =>
      inputs.conversationId() === undefined ? queries.orgs.agentChatAutoShareCircles() : undefined,
    );
  }

  get circle() {
    const teamId = this.#autoShare.current?.agentChatAutoShareTeamId;
    const circle = this.#circles.current?.find(({ id }) => id === teamId);

    if (this.#inputs.conversationId() !== undefined || !circle) return undefined;

    return isUnconnectedCircle(circle) ? circle : undefined;
  }

  get keepsPrivate() {
    return this.#privateDraftId === this.#inputs.draftId();
  }

  get intent(): AutoShareIntent | undefined {
    if (this.circle === undefined) return undefined;

    return this.keepsPrivate ? "keepPrivate" : "share";
  }

  toggle = () => {
    this.#privateDraftId = this.keepsPrivate ? undefined : this.#inputs.draftId();
  };
}
