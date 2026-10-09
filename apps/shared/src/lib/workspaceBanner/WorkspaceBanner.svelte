<script lang="ts">
  import type { ViewerSurface } from "./viewerCallWire";
  import { m } from "@reintersect/copy/messages";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Match, Option } from "effect";
  import { untrack } from "svelte";
  import { page } from "$app/state";
  import {
    memberPillDismissalKey,
    rememberMemberPillDismissed,
    wasMemberPillDismissed,
  } from "./memberPillDismissal";
  import { prefetchViewerCall, viewerCallQueryOptions } from "./viewerCallQuery";
  import WorkspaceBannerPill from "./WorkspaceBannerPill.svelte";
  import { workspaceBannerView } from "./workspaceBannerView";

  interface Props {
    surface: ViewerSurface;
    token: string;
  }

  const { surface, token }: Props = $props();

  const queryClient = useQueryClient();

  let dismissedKey = $state<string | null>(null);

  const dismissalKey = $derived(memberPillDismissalKey({ surface, token }));
  const dismissedEarlier = $derived(
    dismissalKey !== dismissedKey && wasMemberPillDismissed(dismissalKey),
  );

  const viewerCallOptions = $derived(
    viewerCallQueryOptions({ origin: page.url.origin, surface, token, fetch }),
  );
  const viewerQuery = $derived(
    dismissedEarlier ? { ...viewerCallOptions, enabled: false } : viewerCallOptions,
  );
  const viewerCall = createQuery(() => viewerQuery);
  const banner = $derived(
    Option.filter(
      workspaceBannerView({ surface, answer: viewerCall.data, pageUrl: page.url }),
      () => !dismissedEarlier,
    ),
  );
  const labels = $derived(
    Match.value(surface).pipe(
      Match.when("recap", () => ({
        note: m.calls_recap_share_member_note(),
        action: m.calls_recap_share_member_open_in_app(),
      })),
      Match.when("rsvp", () => ({
        note: m.calls_rsvp_member_note(),
        action: m.calls_rsvp_member_answer_in_app(),
      })),
      Match.when("link", () => ({
        note: m.public_links_viewer_member_note(),
        action: m.public_links_viewer_member_open_in_app(),
      })),
      Match.exhaustive,
    ),
  );

  const dismiss = () => {
    rememberMemberPillDismissed(dismissalKey);
    dismissedKey = dismissalKey;
  };

  untrack(() => prefetchViewerCall({ queryClient, query: viewerQuery }));
</script>

{#if Option.isSome(banner)}
  <WorkspaceBannerPill
    href={banner.value.href}
    circle={banner.value.circle}
    workspace={banner.value.workspace}
    note={labels.note}
    action={labels.action}
    dismissed={dismissedKey === dismissalKey}
    onDismiss={dismiss}
  />
{/if}
