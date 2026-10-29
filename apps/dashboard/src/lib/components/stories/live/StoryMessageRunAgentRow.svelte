<script lang="ts">
  import type { HomeSourceView } from "$lib/components/home/homeSources";
  import { m } from "@reintersect/copy/messages";
  import { useRichContentInteractive } from "@reintersect/tiptap-svelte";
  import { cn } from "@reintersect/ui";
  import { agentGlyph } from "$lib/components/activity/agentGlyph";
  import ChatTimestamp from "$lib/components/circleChat/chat/ChatTimestamp.svelte";
  import { MachineText } from "$lib/components/circleChat/primitives";
  import {
    ActorAvatar,
    hoverCardMemberId,
    MEMBER_NAME_LINK_CLASS,
    MemberHoverCard,
  } from "$lib/components/identity";

  interface Props {
    source: HomeSourceView;
  }

  const { source }: Props = $props();

  const interactive = useRichContentInteractive();
</script>

<div
  class="flex min-w-0 gap-3 pb-0.5 pt-2"
  data-story-run-message={source.id}
  data-story-run-author={source.face.kind}
>
  <div class="w-8 shrink-0">
    {#if source.face.kind === "actor"}
      <MemberHoverCard
        memberId={hoverCardMemberId(source.face.identity)}
        live={interactive.current}
        decorative
        class="flex size-8 rounded-full"
      >
        <ActorAvatar identity={source.face.identity} sizes="32px" class="size-8" />
      </MemberHoverCard>
    {:else}
      {@const AgentIcon = agentGlyph(source.face.agentKind)}
      <span
        class="flex size-8 items-center justify-center rounded-full bg-muted"
        aria-hidden="true"
      >
        <AgentIcon
          class={cn("size-4", source.failed ? "text-destructive" : "text-foreground/80")}
          data-agent-glyph={source.face.agentKind ?? "reintersect"}
        />
      </span>
    {/if}
  </div>

  <div class="min-w-0 flex-1">
    <div class="flex min-w-0 items-center gap-2">
      <p class="m-0 truncate text-sm font-semibold leading-5">
        {#if source.face.kind === "actor"}
          <MemberHoverCard
            memberId={hoverCardMemberId(source.face.identity)}
            live={interactive.current}
            class={MEMBER_NAME_LINK_CLASS}
          >
            {source.face.identity.name ?? source.name}
          </MemberHoverCard>
        {:else}
          {source.name}
        {/if}
      </p>
      <ChatTimestamp time={source.at} live={interactive.current} class="shrink-0" />
    </div>

    {#if source.face.kind === "actor"}
      <div class="whitespace-pre-wrap break-words text-base leading-6">{source.text}</div>
    {:else if source.failed && source.text === ""}
      <p class="m-0 text-[13px] leading-5 text-muted-foreground">
        {m.home_brief_source_failed({ agent: source.name })}
      </p>
    {:else}
      <MachineText wrap class="text-base leading-6 [overflow-wrap:anywhere]">
        {source.text}
      </MachineText>
    {/if}
  </div>
</div>
