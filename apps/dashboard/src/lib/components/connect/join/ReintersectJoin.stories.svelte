<script module lang="ts">
  import JoinPage from "@reintersect/connect-svelte/components/JoinPage";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import {
    STORY_INVITE_LANDING_URL as backHref,
    STORY_INVITE,
    STORY_VIEWER as viewer,
  } from "./joinStoryFixtures";
  import ReintersectJoin from "./ReintersectJoin.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Connect/Join/Reintersect path",
    component: ReintersectJoin,
    parameters: { layout: "fullscreen" },
  });

  const phoneViewport = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => {};
</script>

<Story asChild name="Loading">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      viewer={undefined}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="Signed out">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      viewer={null}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="Empty circle name">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin {viewer} defaultCircleName="" signInHref="#" {backHref} onaccept={noop} />
  </div>
</Story>

<Story asChild name="Populated">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      {viewer}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="Connecting">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      {viewer}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      accepting
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="Connected">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      {viewer}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      accepted
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="Error">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      {viewer}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      error={m.connect_join_reintersect_name_taken()}
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="Phone" globals={phoneViewport}>
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <ReintersectJoin
      {viewer}
      defaultCircleName={STORY_INVITE.circleName}
      signInHref="#"
      {backHref}
      onaccept={noop}
    />
  </div>
</Story>

<Story asChild name="On the invite page">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_INVITE} onretry={noop}>
      {#snippet actions()}
        <ReintersectJoin
          {viewer}
          defaultCircleName={STORY_INVITE.circleName}
          signInHref="#"
          {backHref}
          onaccept={noop}
        />
      {/snippet}
    </JoinPage>
  </div>
</Story>

<Story asChild name="On the invite page, signed out">
  <div class="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
    <JoinPage invite={STORY_INVITE} onretry={noop}>
      {#snippet actions()}
        <ReintersectJoin
          viewer={null}
          defaultCircleName={STORY_INVITE.circleName}
          signInHref="#"
          {backHref}
          onaccept={noop}
        />
      {/snippet}
    </JoinPage>
  </div>
</Story>
