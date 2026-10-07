<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import JoinInvalid from "./JoinInvalid.svelte";
  import {
    JOIN_DISCORD_TIMED_OUT_COPY,
    JOIN_SLACK_TIMED_OUT_COPY,
    joinInvalidCopy,
  } from "./joinCopy";
  import {
    STORY_INVITE,
    STORY_LONG_NAMES_INVITE,
    STORY_NO_INVITER_INVITE,
    STORY_NORTHWIND_INVITE,
  } from "./joinStoryFixtures";

  const { Story } = defineMeta({
    title: "Connect/Join/Invalid link",
    component: JoinInvalid,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const expired = joinInvalidCopy({ reason: "expired", parties: STORY_NORTHWIND_INVITE });
</script>

{#snippet openInvite()}
  <Button variant="outline" href="#invite">{m.connect_join_open_invite()}</Button>
{/snippet}

<Story asChild name="Expired">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...expired} />
  </div>
</Story>

<Story asChild name="Expired, workspace named Reintersect">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "expired", parties: STORY_INVITE })} />
  </div>
</Story>

<Story asChild name="Expired, no inviter">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "expired", parties: STORY_NO_INVITER_INVITE })} />
  </div>
</Story>

<Story asChild name="Already used">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "consumed", parties: STORY_NORTHWIND_INVITE })} />
  </div>
</Story>

<Story asChild name="Cancelled">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "revoked", parties: STORY_NORTHWIND_INVITE })} />
  </div>
</Story>

<Story asChild name="Cancelled, no inviter">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "revoked", parties: STORY_NO_INVITER_INVITE })} />
  </div>
</Story>

<Story asChild name="Not found">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "unknown" })} />
  </div>
</Story>

<Story asChild name="Long names">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "consumed", parties: STORY_LONG_NAMES_INVITE })} />
  </div>
</Story>

<Story asChild name="Slack install timed out">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...JOIN_SLACK_TIMED_OUT_COPY} />
  </div>
</Story>

<Story asChild name="Slack install timed out, with the invite">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...JOIN_SLACK_TIMED_OUT_COPY} action={openInvite} />
  </div>
</Story>

<Story asChild name="Discord install timed out">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...JOIN_DISCORD_TIMED_OUT_COPY} />
  </div>
</Story>

<Story asChild name="Discord install timed out, with the invite">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...JOIN_DISCORD_TIMED_OUT_COPY} action={openInvite} />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...expired} />
  </div>
</Story>

<Story asChild name="Phone with long names" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinInvalid {...joinInvalidCopy({ reason: "expired", parties: STORY_LONG_NAMES_INVITE })} />
  </div>
</Story>
