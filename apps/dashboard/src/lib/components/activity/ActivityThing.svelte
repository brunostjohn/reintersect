<script lang="ts">
  import type { ActivityEntry, HeaderSlots } from "./types";
  import { untrack } from "svelte";
  import ActivityAgentHost from "./ActivityAgentHost.svelte";
  import ActivityAppStreamHost from "./ActivityAppStreamHost.svelte";
  import ActivityCallHost from "./ActivityCallHost.svelte";
  import ActivityChatMessageHost from "./ActivityChatMessageHost.svelte";
  import ActivityCircleHost from "./ActivityCircleHost.svelte";
  import ActivityConversationHost from "./ActivityConversationHost.svelte";
  import ActivityDmHost from "./ActivityDmHost.svelte";
  import ActivityIntegrationHost from "./ActivityIntegrationHost.svelte";
  import ActivityModelAccountHost from "./ActivityModelAccountHost.svelte";
  import ActivityMoveRequestHost from "./ActivityMoveRequestHost.svelte";
  import ActivityPostHost from "./ActivityPostHost.svelte";
  import ActivityPromiseHost from "./ActivityPromiseHost.svelte";
  import ActivityPublishRequestHost from "./ActivityPublishRequestHost.svelte";
  import { isOwnPromiseItem } from "./activityEntry";
  import { activityPostId, feedPostOf } from "./activityHref";
  import { untitledLabel } from "./activityReasons";

  interface Props {
    entry: ActivityEntry;
    opened: boolean;
    autofocus: boolean;
    focusRequest: number;
    slots: HeaderSlots;
    ondone: () => void;
    ondrop: () => void;
    onclose: () => void;
  }

  const { entry, opened, autofocus, focusRequest, slots, ondone, ondrop, onclose }: Props =
    $props();

  const openedUnfiled = untrack(() => entry.subjectKind === "chatMessage" && entry.postId === null);
  const inConversation = $derived(
    entry.subjectKind === "conversation" ||
      entry.subjectKind === "decision" ||
      (entry.subjectKind === "chatMessage" && !openedUnfiled),
  );
  const postId = $derived(activityPostId(entry));
  const feedPost = $derived(feedPostOf(entry));
</script>

{#if inConversation && entry.circle?.chat && postId}
  <ActivityConversationHost
    circle={entry.circle}
    {postId}
    {autofocus}
    {focusRequest}
    {slots}
    {onclose}
  />
{:else if feedPost}
  <ActivityPostHost
    circle={feedPost.circle}
    postId={feedPost.postId}
    title={entry.title ?? untitledLabel(entry.subjectKind)}
    {slots}
  />
{:else if entry.subjectKind === "chatMessage" && entry.circle?.chat}
  <ActivityChatMessageHost circle={entry.circle} {autofocus} {focusRequest} {slots} />
{:else if isOwnPromiseItem(entry)}
  <ActivityPromiseHost {entry} {slots} {ondone} {ondrop} />
{:else if entry.subjectKind === "dm"}
  <ActivityDmHost {entry} {autofocus} {focusRequest} {slots} />
{:else if entry.subjectKind === "call"}
  <ActivityCallHost {entry} {slots} />
{:else if entry.subjectKind === "moveRequest"}
  <ActivityMoveRequestHost {entry} {slots} />
{:else if entry.subjectKind === "appPublishRequest"}
  <ActivityPublishRequestHost {entry} {slots} />
{:else if entry.subjectKind === "integration"}
  <ActivityIntegrationHost {entry} {slots} />
{:else if entry.subjectKind === "modelAccount"}
  <ActivityModelAccountHost {entry} {slots} />
{:else if entry.subjectKind === "appStream"}
  <ActivityAppStreamHost {entry} {slots} />
{:else if entry.subjectKind === "circle"}
  <ActivityCircleHost {entry} {slots} />
{:else if entry.subjectKind === "agentChat"}
  <ActivityAgentHost conversationId={entry.subjectId} {opened} {autofocus} {focusRequest} {slots} />
{/if}
