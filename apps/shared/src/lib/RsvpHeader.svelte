<script lang="ts">
  import type { RsvpInvite } from "$lib/rsvp";
  import { m } from "@reintersect/copy/messages";
  import { Facehash } from "@reintersect/facehash";
  import { Mounted } from "$lib/mounted.svelte";
  import { formatInviteTime } from "$lib/rsvpTime";

  interface Props {
    invite: RsvpInvite;
  }

  const { invite }: Props = $props();

  const mounted = new Mounted();

  const when = $derived(
    invite.scheduledFor === null
      ? m.calls_rsvp_no_time()
      : formatInviteTime(invite.scheduledFor, mounted.current),
  );
</script>

<header class="flex flex-col">
  <div class="flex min-w-0 items-center gap-2.5 text-sm text-muted-foreground">
    {#if invite.logo.src === null}
      <span
        class="flex size-6 shrink-0 items-center justify-center rounded-md text-[11px] font-semibold text-white ring-1 ring-black/10 dark:ring-white/15"
        style:background-color={invite.logo.color}
        aria-hidden="true"
      >
        {invite.logo.initial}
      </span>
    {:else}
      <img
        src={invite.logo.src}
        srcset={invite.logo.srcset}
        sizes="24px"
        alt=""
        class="size-6 shrink-0 rounded-md object-cover ring-1 ring-black/10 dark:ring-white/15"
      >
    {/if}
    <span class="min-w-0 truncate font-medium text-foreground">{invite.workspaceName}</span>
  </div>

  <h1
    id="rsvp-title"
    class="mt-8 text-[2rem] font-semibold leading-[1.08] tracking-[-0.03em] text-foreground [text-wrap:balance] sm:mt-10 sm:text-5xl sm:leading-[1.04]"
  >
    {invite.title}
  </h1>

  <p class="mt-4 text-base tabular-nums text-foreground sm:mt-5 sm:text-lg">{when}</p>

  <div class="mt-3 flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
    <span
      class="size-5 shrink-0 overflow-hidden rounded-full ring-1 ring-black/10 dark:ring-white/15"
    >
      {#if invite.inviter.src === null}
        <Facehash
          id={invite.inviter.id}
          initials={invite.inviter.initials}
          intensity3d="none"
          size="100%"
        />
      {:else}
        <img
          src={invite.inviter.src}
          srcset={invite.inviter.srcset}
          sizes="20px"
          alt=""
          class="size-full object-cover"
        >
      {/if}
    </span>
    <span class="truncate">{m.calls_rsvp_invited_by({ name: invite.inviter.name })}</span>
  </div>
</header>
