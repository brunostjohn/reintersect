<script lang="ts">
  import type { DmStoryMessage } from "$lib/components/dms/dmStoryFixtures";
  import type { LabPerson } from "$lib/components/notificationsLab/types";
  import type { HeaderSlots } from "./types";
  import { formatMessagePermalinkHash } from "@reintersect/effect/schema";
  import { untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DmChat from "$lib/components/dms/DmChat.svelte";
  import { dmViewFor } from "$lib/components/dms/dmStoryFixtures";
  import MessagePartner from "$lib/components/dms/MessagePartner.svelte";
  import { landOn } from "./storyLanding";

  interface Props {
    partner: LabPerson;
    messages: ReadonlyArray<DmStoryMessage>;
    messageId: string;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
  }

  const { partner, messages, messageId, autofocus, focusRequest, slots }: Props = $props();

  const auth = useAuthContext();
  const shown = untrack(() => ({ partner, messages, messageId, autofocus }));
  const [firstName = shown.partner.name, lastName = ""] = shown.partner.name.split(" ");

  setStoryZero(
    dmViewFor({
      state: "populated",
      messages: shown.messages,
      partner: {
        id: shown.partner.id,
        user: { firstName, lastName, image: null, imageTransformedAt: null },
      },
    }),
    undefined,
    { memberId: auth.memberId },
  );

  let chat = $state<ReturnType<typeof DmChat>>();

  const leave = landOn(formatMessagePermalinkHash(shown.messageId));

  $effect(() => leave);

  $effect(() => {
    if (focusRequest > 0) chat?.focusComposer();
  });
</script>

<div class="flex h-full min-h-0 w-full flex-col" data-activity-live="dm">
  <DmChat bind:this={chat} partnerId={shown.partner.id} autofocus={shown.autofocus}>
    {#snippet header()}
      <div
        class="flex min-h-12 shrink-0 items-center gap-1 border-b border-border/70 bg-background py-2 pe-2 ps-3"
      >
        {@render slots.leading()}
        <MessagePartner memberId={shown.partner.id} reason={slots.reason} />
        {@render slots.actions()}
      </div>
    {/snippet}
  </DmChat>
</div>
