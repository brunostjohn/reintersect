<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { StoryRows } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import type { StoryApiKey } from "./apiKeysStoryFixtures";
  import { Array, Option, Schema } from "effect";
  import SettingsListPlayground from "$lib/components/ui/settings/parts/list/SettingsListPlayground.svelte";
  import { settledView } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import { API_KEY_STORY_MEMBER_ID } from "./apiKeysStoryFixtures";

  interface Props {
    children: Snippet;
    keys?: StoryRows<StoryApiKey>;
    params?: Readonly<Record<string, string>>;
  }

  const { children, keys = "loading", params }: Props = $props();

  const SoftDeleteArgs = Schema.Struct({ id: Schema.String });

  let softDeletedIds = $state<ReadonlyArray<string>>([]);

  const listed = $derived(
    keys === "loading" || keys === "error"
      ? keys
      : Array.filter(
          keys,
          ({ id, deletedAt }) => deletedAt === null && !softDeletedIds.includes(id),
        ),
  );

  const viewFor = (queryName: string | undefined) =>
    queryName === "developer.apiKeys" ? settledView(listed, listed) : undefined;

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName === "apiKey.softDelete") {
      Option.map(Schema.decodeUnknownOption(SoftDeleteArgs)(args), ({ id }) => {
        softDeletedIds = [...softDeletedIds, id];
      });
    }

    return Promise.resolve();
  };
</script>

<SettingsListPlayground {viewFor} {mutate} {params} session={{ memberId: API_KEY_STORY_MEMBER_ID }}>
  {@render children()}
</SettingsListPlayground>
