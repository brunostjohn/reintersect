<script lang="ts">
  import type { PageProps } from "./$types";
  import JoinInvalid from "@reintersect/connect-svelte/components/JoinInvalid";
  import { JOIN_SLACK_TIMED_OUT_COPY, joinInvalidCopy } from "@reintersect/connect-svelte/join";
  import { MetaTags } from "svelte-meta-tags";
  import { joinTransitMeta } from "$lib/connectJoin/meta";

  const { data }: PageProps = $props();

  const copy = $derived(
    data.slackTimedOut ? JOIN_SLACK_TIMED_OUT_COPY : joinInvalidCopy({ reason: "unknown" }),
  );
</script>

<MetaTags {...joinTransitMeta(copy.title)} />

<JoinInvalid {...copy} />
