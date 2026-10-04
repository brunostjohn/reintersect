<script module lang="ts">
  import type { JoinInvite } from "./types";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import InviteSentence from "./InviteSentence.svelte";
  import { joinHeadline } from "./inviteSentence";
  import { joinInvalidCopy } from "./joinCopy";
  import {
    STORY_INVITE,
    STORY_LONG_NAMES_INVITE,
    STORY_NO_INVITER_INVITE,
    STORY_NORTHWIND_INVITE,
  } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Connect/Join/Invite sentence",
    component: InviteSentence,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };
</script>

{#snippet heading(invite: JoinInvite)}
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <h1
      class="text-balance break-words text-xl font-semibold leading-snug tracking-tight sm:text-2xl sm:leading-snug"
    >
      <InviteSentence sentence={joinHeadline(invite)} parties={invite} />
    </h1>
  </div>
{/snippet}

<Story asChild name="Populated"> {@render heading(STORY_NORTHWIND_INVITE)} </Story>

<Story asChild name="Workspace named Reintersect"> {@render heading(STORY_INVITE)} </Story>

<Story asChild name="No inviter"> {@render heading(STORY_NO_INVITER_INVITE)} </Story>

<Story asChild name="Long names"> {@render heading(STORY_LONG_NAMES_INVITE)} </Story>

<Story asChild name="Body text">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <div class="text-pretty break-words text-sm leading-relaxed text-muted-foreground">
      <InviteSentence
        sentence={joinInvalidCopy({ reason: "expired", parties: STORY_NORTHWIND_INVITE }).body}
        parties={STORY_NORTHWIND_INVITE}
        nameClass="font-medium text-foreground"
      />
    </div>
  </div>
</Story>

<Story asChild name="Phone with long names" globals={phoneViewport}>
  {@render heading(STORY_LONG_NAMES_INVITE)}
</Story>
