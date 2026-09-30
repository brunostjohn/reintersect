<script lang="ts">
  import type { Snippet } from "svelte";
  import type { RecapChatMessage, RecapPerson, RecapViewer } from "./types";
  import "./recapRing.css";
  import RecapAvatar from "./RecapAvatar.svelte";
  import RecapChatBody from "./RecapChatBody.svelte";
  import RecapChatReactions from "./RecapChatReactions.svelte";
  import { withoutMentions } from "./recapChatContent";
  import { useRecapHydrated } from "./recapHydrated";

  const TIME_FORMAT = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

  interface Props {
    message: RecapChatMessage;
    person: RecapPerson | undefined;
    viewer: RecapViewer;
    highlighted?: boolean;
    content?: Snippet<[RecapChatMessage]>;
  }

  const { message, person, viewer, highlighted = false, content }: Props = $props();

  const hydrated = useRecapHydrated();
</script>

<div data-navigation-target={highlighted || undefined} data-recap-message={message.id} class="pb-3">
  <div data-permalink-ring class="flex gap-2.5 rounded-lg px-2">
    <RecapAvatar
      id={person?.memberId ?? message.participantId}
      name={message.name}
      imageUrl={person?.image ?? null}
      srcset={person?.imageSrcset}
      sizes="24px"
      class="mt-0.5 size-6 shrink-0"
    />
    <div class="flex min-w-0 flex-1 flex-col gap-0.5">
      <p class="flex items-baseline gap-2">
        <span class="truncate text-[13px] font-medium">{message.name}</span>
        <time
          datetime={new Date(message.createdAt).toISOString()}
          class="shrink-0 text-[11px] tabular-nums text-muted-foreground"
        >
          {hydrated() ? TIME_FORMAT.format(message.createdAt) : ""}
        </time>
      </p>
      {#if content}
        {@render content(message)}
      {:else}
        <RecapChatBody
          content={viewer === "member" ? message.body : withoutMentions(message.body)}
        />
        <RecapChatReactions reactions={message.reactions} class="pt-1" />
      {/if}
    </div>
  </div>
</div>
