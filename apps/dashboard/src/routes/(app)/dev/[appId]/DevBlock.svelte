<script lang="ts">
  import type { IntegrationManifestBlock } from "$lib/components/editor/adapters/integrationManifest";
  import type { PlaygroundAppliedProps } from "./playgroundProps";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { createQuery, useQueryClient } from "@tanstack/svelte-query";
  import { Either } from "effect";
  import { untrack } from "svelte";
  import { useOrgPermissions } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";
  import DevPreview from "./DevPreview.svelte";
  import DevPropsEditor from "./DevPropsEditor.svelte";
  import { providePlaygroundAdapters } from "./playgroundAdapters.svelte";
  import { playgroundFailureOf } from "./playgroundFailures";
  import { parsePlaygroundProps, playgroundFixtureOf } from "./playgroundProps";
  import { playgroundPreviewKey, playgroundPreviewOptions } from "./playgroundQueries";

  interface Props {
    appId: string;
    installId: string;
    block: IntegrationManifestBlock;
  }

  const { appId, installId, block }: Props = $props();

  const queryClient = useQueryClient();
  const permissions = useOrgPermissions();
  const fixture = untrack(() => playgroundFixtureOf(block.props));

  let applied = $state<PlaygroundAppliedProps | undefined>(
    fixture.complete ? Either.getOrUndefined(parsePlaygroundProps(fixture.draft)) : undefined,
  );

  const queryKey = () => playgroundPreviewKey(installId, block.type, applied?.json ?? "");
  const preview = createQuery(() => ({
    ...playgroundPreviewOptions({
      installId,
      blockType: block.type,
      propsJson: applied?.json ?? "",
      props: applied?.props ?? {},
    }),
    enabled: applied !== undefined,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    refetchOnWindowFocus: false,
  }));
  const failure = $derived(preview.isError ? playgroundFailureOf(preview.error) : undefined);
  const attrs = $derived(
    preview.data
      ? {
          blockId: preview.data.blockId,
          appId,
          blockType: block.type,
          title: block.title,
          summary: preview.data.summary,
        }
      : undefined,
  );

  providePlaygroundAdapters({
    preview,
    queryKey,
    queryClient,
    viewer: () =>
      permissions.member
        ? {
            memberId: permissions.member.id,
            name: userDisplayName(permissions.member.user, "") || undefined,
            imageUrl: wrapApollo(permissions.member.user?.image),
          }
        : undefined,
  });

  const apply = (next: PlaygroundAppliedProps) => {
    if (next.json !== applied?.json) applied = next;
  };

  const render = (next: PlaygroundAppliedProps) => {
    if (next.json === applied?.json) void preview.refetch();
    else applied = next;
  };
</script>

<div
  class="grid min-w-0 items-start gap-x-8 gap-y-8 @3xl/playground:grid-cols-[minmax(0,1fr)_20rem]"
>
  <DevPreview
    {attrs}
    data={preview.data}
    {failure}
    rendering={preview.isFetching}
    waiting={applied !== undefined && preview.isPending}
    renderedAt={preview.dataUpdatedAt}
  />

  <DevPropsEditor
    schema={block.props}
    {fixture}
    rejected={failure?._tag === "Props" ? failure.issues : undefined}
    rendering={preview.isFetching}
    onApply={apply}
    onRender={render}
  />
</div>
