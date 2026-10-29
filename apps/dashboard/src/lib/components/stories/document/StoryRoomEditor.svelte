<script lang="ts">
  import type { StoryCollaborator, TiptapController } from "@reintersect/tiptap-svelte";
  import type { StoryCollabSession } from "$lib/stories/collab/storyCollabSession.svelte";
  import {
    useAwareness,
    useHocuspocusEvent,
    useHocuspocusProvider,
  } from "@reintersect/hocuspocus-svelte";
  import StoryLiveEditor from "./StoryLiveEditor.svelte";

  interface Props {
    session: StoryCollabSession;
    user: StoryCollaborator;
    onready: (controller: TiptapController | null) => void;
  }

  const { session, user, onready }: Props = $props();

  const provider = useHocuspocusProvider();
  const awareness = useAwareness();

  const current = $derived(provider.current);
  const awarenessProvider = $derived(
    current.awareness === null
      ? undefined
      : {
          awareness: current.awareness,
          on: (event: "synced", listener: () => void) => current.on(event, listener),
          off: (event: "synced", listener: () => void) => current.off(event, listener),
        },
  );

  useHocuspocusEvent("synced", ({ state }) => {
    if (state) session.synced();
  });
  useHocuspocusEvent("stateless", ({ payload }) => session.receive(payload));
  useHocuspocusEvent("authenticationFailed", () => session.authFailed());

  $effect(() =>
    session.bindRoom({
      provider: current,
      get awareness() {
        return awareness.current;
      },
    }),
  );
</script>

{#if awarenessProvider}
  <StoryLiveEditor
    document={current.document}
    provider={awarenessProvider}
    {user}
    {onready}
    onEditor={session.attachEditor}
  />
{/if}
