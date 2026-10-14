<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { CircleCardCircle } from "./types";
  import Globe from "@lucide/svelte/icons/globe";
  import LockKeyhole from "@lucide/svelte/icons/lock-keyhole";
  import Plus from "@lucide/svelte/icons/plus";
  import { m } from "@reintersect/copy/messages";
  import { circleGeneralSettingsHref, openSettingsLink } from "./aboutLinks";

  interface Props {
    circle: CircleCardCircle;
    canManage: boolean;
  }

  const { circle, canManage }: Props = $props();

  const QUIET_LINK_CLASS =
    "flex h-7 w-fit items-center gap-1.5 rounded-md text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  let expanded = $state(false);
  let overflowing = $state(false);

  const measureOverflow: Attachment<HTMLElement> = (element) => {
    const update = () => {
      if (!expanded) overflowing = element.scrollHeight > element.clientHeight + 1;
    };
    const observer = new ResizeObserver(update);

    observer.observe(element);
    update();

    return () => observer.disconnect();
  };
</script>

<section class="flex flex-col gap-2" data-circle-about-section="identity">
  <div class="flex min-w-0 items-center gap-2.5">
    <span
      class="flex size-9 shrink-0 items-center justify-center text-[28px] leading-none"
      aria-hidden="true"
    >
      {circle.emoji}
    </span>
    <div class="min-w-0 flex-1">
      <h3 class="break-words text-[15px] font-semibold leading-5 text-foreground">{circle.name}</h3>
      <p class="mt-0.5 flex h-4 items-center gap-1 text-xs leading-4 text-muted-foreground">
        {#if circle.visibility === "private"}
          <LockKeyhole class="size-3 shrink-0" aria-hidden="true" />
          {m.circles_visibility_private()}
        {:else}
          <Globe class="size-3 shrink-0" aria-hidden="true" />
          {m.circles_visibility_public()}
        {/if}
      </p>
    </div>
  </div>

  {#if circle.description}
    <div class="flex flex-col items-start gap-0.5">
      <p
        class={[
          "whitespace-pre-line break-words text-[13px] leading-5 text-foreground/80",
          !expanded && "line-clamp-4",
        ]}
        data-circle-about-description=""
        {@attach measureOverflow}
      >
        {circle.description}
      </p>
      {#if overflowing}
        <button
          type="button"
          class={QUIET_LINK_CLASS}
          aria-expanded={expanded}
          onclick={() => (expanded = !expanded)}
        >
          {expanded ? m.circle_about_description_less() : m.circle_about_description_more()}
        </button>
      {/if}
    </div>
  {:else if canManage}
    <a
      href={circleGeneralSettingsHref(circle.slug)}
      class={QUIET_LINK_CLASS}
      data-circle-about-add-description=""
      onclick={openSettingsLink}
    >
      <Plus class="size-3.5" aria-hidden="true" />
      {m.circle_about_add_description()}
    </a>
  {/if}
</section>
