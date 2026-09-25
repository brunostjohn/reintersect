<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleAppStreamNotificationItemsPlayground from "./CircleAppStreamNotificationItemsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Bell menu apps",
    component: CircleAppStreamNotificationItemsPlayground,
  });

  const CREATED_AT = Date.UTC(2026, 0, 1);

  interface StreamOptions {
    id: string;
    name: string;
    toolkit?: string;
    subscribed?: boolean;
    revokedAt?: number;
  }

  const stream = ({ id, name, toolkit, subscribed, revokedAt }: StreamOptions) => ({
    id,
    name,
    avatarKey: null,
    avatarUrl: null,
    avatarToolkitSlug: toolkit ?? null,
    createdAt: CREATED_AT,
    revokedAt: revokedAt ?? null,
    subscriptions: subscribed === undefined ? undefined : { subscribed, lastSeenAt: null },
  });

  const POPULATED = [
    stream({ id: "stream-github", name: "GitHub", toolkit: "github" }),
    stream({ id: "stream-sentry", name: "Sentry alerts", toolkit: "sentry", subscribed: false }),
    stream({ id: "stream-deploys", name: "Deploys", subscribed: true }),
    stream({ id: "stream-old", name: "Old CI", revokedAt: CREATED_AT + 1000 }),
  ];

  const MANY = [
    ...POPULATED,
    stream({ id: "stream-linear", name: "Linear triage", toolkit: "linear" }),
    stream({ id: "stream-stripe", name: "Stripe payouts", toolkit: "stripe", subscribed: false }),
    stream({ id: "stream-vercel", name: "Vercel builds", toolkit: "vercel" }),
    stream({ id: "stream-uptime", name: "Uptime checks" }),
    stream({ id: "stream-support", name: "Support inbox", subscribed: false }),
  ];
</script>

<Story name="Loading" args={{ streams: "loading" }} />
<Story name="Error" args={{ streams: "error" }} />
<Story name="Empty" args={{ streams: [] }} />
<Story name="Populated" args={{ streams: POPULATED }} />
<Story name="Many" args={{ streams: MANY }} />
