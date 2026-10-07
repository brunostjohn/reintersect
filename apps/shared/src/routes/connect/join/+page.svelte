<script lang="ts">
  import type { PageProps } from "./$types";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import {
    JOIN_DISCORD_TIMED_OUT_COPY,
    JOIN_SLACK_TIMED_OUT_COPY,
    joinInvalidCopy,
  } from "@reintersect/connect-svelte/join";
  import { Match } from "effect";
  import { MetaTags } from "svelte-meta-tags";
  import { joinTransitMeta } from "$lib/connectJoin/meta";

  const { data }: PageProps = $props();

  const copy = $derived(
    Match.value(data.timedOut).pipe(
      Match.when("slack", () => JOIN_SLACK_TIMED_OUT_COPY),
      Match.when("discord", () => JOIN_DISCORD_TIMED_OUT_COPY),
      Match.orElse(() => joinInvalidCopy({ reason: "unknown" })),
    ),
  );
</script>

<MetaTags {...joinTransitMeta(copy.title)} />

<JoinInvalid {...copy} />
