<script lang="ts">
  import type { PublicLinkWire } from "./types";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import { m } from "@reintersect/copy/messages";
  import BlobatarAvatar from "@reintersect/ui/components/BlobatarAvatar";
  import ClaudeIcon from "@reintersect/ui/components/ClaudeIcon";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import OpenAIIcon from "@reintersect/ui/components/OpenAIIcon";
  import { Match } from "effect";

  interface Props {
    link: PublicLinkWire;
  }

  const { link }: Props = $props();

  const SHARED_ON = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });

  const viewer = useViewerContent();

  const { workspace, circle, sharer } = $derived(link);
  const snapshotAt = $derived(link.link.snapshotAt);
  const sharedOn = $derived(SHARED_ON.format(Date.parse(snapshotAt)));
  const sharerIsAuthor = $derived(
    (link.kind === "post" && link.payload.conversation.author.id === sharer.id) ||
      (link.kind === "chatMessage" && link.payload.message.author.id === sharer.id),
  );
  const harness = $derived(
    link.kind === "agentChat"
      ? Match.value(link.payload.agent.harness).pipe(
          Match.when("claudeCode", () => ({
            name: m.public_links_viewer_harness_claude_code(),
            Icon: ClaudeIcon,
          })),
          Match.when("codex", () => ({
            name: m.public_links_viewer_harness_codex(),
            Icon: OpenAIIcon,
          })),
          Match.orElse(() => null),
        )
      : null,
  );
</script>

{#snippet separator()}
  <span class="w-4 shrink-0 text-center text-muted-foreground/60" aria-hidden="true">·</span>
{/snippet}

{#snippet person(author: PublicLinkWire["sharer"], line: string)}
  {@const at = line.lastIndexOf(author.name)}
  <span class="flex min-w-0 items-center gap-1.5">
    {line.slice(0, at).trim()}
    <span class="flex shrink-0" aria-hidden="true">
      <FacehashAvatar
        id={author.id}
        name={author.name}
        imageUrl={viewer?.resolveUrl(author.avatarUrl) ?? author.avatarUrl}
        sizes="16px"
        class="size-4"
      />
    </span>
    <span class="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">{author.name}</span>
    {line.slice(at + author.name.length).trim()}
  </span>
{/snippet}

{#snippet date()}
  <span class="flex items-center whitespace-nowrap">
    {@render separator()}
    <time datetime={snapshotAt}>{sharedOn}</time>
  </span>
{/snippet}

<header class="flex min-w-0 flex-col gap-2" data-testid="public-link-masthead">
  <p class="overflow-x-clip text-[13px] leading-5 text-muted-foreground">
    <span class="-ms-4 flex flex-wrap items-start gap-y-0.5">
      <span class="flex min-w-0 items-start">
        {@render separator()}
        <span class="me-2 flex shrink-0" aria-hidden="true">
          <ConnectPeerLogo
            id={workspace.seed}
            name={workspace.name}
            avatarUrl={workspace.logoUrl}
            class="size-5"
            fallbackClass="text-[9px]"
          />
        </span>
        <span class="min-w-0 font-medium text-foreground [overflow-wrap:anywhere]">
          {workspace.name}
        </span>
      </span>
      {#if circle}
        <span class="flex min-w-0 items-start">
          {@render separator()}
          <span class="min-w-0 font-medium [overflow-wrap:anywhere]">
            {#if circle.emoji}
              <span class="me-0.5" aria-hidden="true">{circle.emoji}</span>
            {/if}
            {circle.name}
          </span>
        </span>
      {/if}
    </span>
  </p>
  {#if link.kind === "agentChat"}
    <h1 class="min-w-0 text-balance text-2xl font-semibold tracking-tight sm:text-3xl">
      <!-- biome-ignore format: a line break between the blobatar and the title renders a visible space -->
      <span class="relative me-[0.35em] inline-block h-[1cap] w-[1.1cap] align-baseline" aria-hidden="true"><BlobatarAvatar
          id={link.payload.agent.seed}
          animate="hover"
          class="absolute top-1/2 left-1/2 size-[1.73cap] -translate-x-1/2 -translate-y-1/2"
        /></span>{link.link.title}
    </h1>
  {/if}
  <p class="overflow-x-clip text-[13px] leading-5 text-muted-foreground" data-public-link-meta>
    <span class="-ms-4 flex flex-wrap items-center gap-y-0.5">
      {#if link.kind === "agentChat"}
        {@const { owner } = link.payload}
        <span class="flex min-w-0 items-center">
          {@render separator()}
          <span class="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            {#if harness !== null}
              <span class="flex items-center gap-1.5 font-medium text-foreground">
                <harness.Icon class="size-3.5 shrink-0" aria-hidden="true" />
                {harness.name}
              </span>
            {/if}
            {@render person(
              owner,
              harness === null
                ? m.public_links_viewer_chat_with_start({ name: owner.name })
                : m.public_links_viewer_chat_with({ name: owner.name }),
            )}
          </span>
        </span>
        {@render date()}
      {:else if sharerIsAuthor}
        <span class="flex items-center">
          {@render separator()}
          <time datetime={snapshotAt}>{m.public_links_viewer_shared_on({ date: sharedOn })}</time>
        </span>
      {:else}
        <span class="flex min-w-0 items-center">
          {@render separator()}
          {@render person(sharer, m.public_links_viewer_shared_by({ name: sharer.name }))}
        </span>
        {@render date()}
      {/if}
    </span>
  </p>
</header>
