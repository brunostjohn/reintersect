<script lang="ts">
  import type { ConnectorResourceProviderValue } from "@reintersect/effect/schema";
  import type { Attachment } from "svelte/attachments";
  import type { PostLinkRowData } from "./PostLinkResourceRow.svelte";
  import type { LinkedResource } from "./types";
  import { connectorResourceRefDetails } from "@reintersect/effect/schema";
  import { createTiptap, setMentionAdapter, Tiptap } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { SvelteSet } from "svelte/reactivity";
  import { provideZeroReferenceData } from "$lib/components/editor/adapters/referenceData";
  import { provideReplyComposerTarget } from "$lib/components/teams/postView/replyComposerTarget.svelte";
  import { provideStoryZero, STORY_COMPLETE } from "$lib/components/zero/storyZero";
  import PostResourcesBlock from "./PostResourcesBlock.svelte";

  type StoryBoundBy = LinkedResource["boundBy"];

  interface StoryResource {
    readonly provider: ConnectorResourceProviderValue;
    readonly externalRef: string;
    readonly url: string;
    readonly title: string;
    readonly boundBy?: StoryBoundBy;
    readonly savedTitle?: string;
    readonly state?: string;
    readonly stateType?: string;
    readonly stateColor?: string;
    readonly synced?: boolean;
    readonly reason?: string;
    readonly score?: number;
  }

  interface StoryRowOptions {
    readonly boundBy: StoryBoundBy;
    readonly index: number;
    readonly resource: StoryResource;
  }

  interface Props {
    postId?: string;
    linked?: readonly StoryResource[];
    related?: readonly StoryResource[];
    mentions?: readonly PostLinkRowData[];
    relatedPosts?: readonly PostLinkRowData[];
    canManage?: boolean;
    open?: boolean;
    replyComposer?: boolean;
    referenceResult?: Parameters<typeof provideStoryZero>[0];
  }

  const CREATED_AT = Date.UTC(2026, 8, 17, 9);

  let {
    postId = "post-resources-story",
    linked = [],
    related = [],
    mentions = [],
    relatedPosts = [],
    canManage = false,
    open = $bindable(),
    replyComposer = false,
    referenceResult,
  }: Props = $props();

  setIsPhoneContext();
  setMentionAdapter({ search: () => Promise.resolve([]) });
  provideStoryZero(() => referenceResult?.() ?? { current: undefined, details: STORY_COMPLETE });
  provideZeroReferenceData();

  const replyTarget = provideReplyComposerTarget();
  const tiptap = createTiptap({ type: "comments", allowUploads: false, placeholder: "Reply..." });
  const dismissed = new SvelteSet<string>();

  const registerComposer: Attachment<HTMLElement> = (element) =>
    replyTarget.register({ controller: tiptap, element });

  const storyRow = ({ boundBy, index, resource }: StoryRowOptions): LinkedResource => ({
    id: `post-resource-story-${boundBy}-${index}`,
    organizationId: "organization-story",
    postId,
    provider: resource.provider,
    externalRef: resource.externalRef,
    boundBy,
    nodeTitle: resource.savedTitle ?? null,
    score: resource.score ?? null,
    reason: resource.reason ?? null,
    dismissedAt: null,
    dismissedById: null,
    createdAt: CREATED_AT + index,
    updatedAt: CREATED_AT + index,
    resource:
      resource.synced === false
        ? undefined
        : {
            id: `connector-resource-story-${boundBy}-${index}`,
            organizationId: "organization-story",
            provider: resource.provider,
            externalRef: resource.externalRef,
            url: resource.url,
            title: resource.title,
            description: "",
            state: resource.state ?? null,
            authorLogin: null,
            authorName: null,
            authorAvatarUrl: null,
            externalCreatedAt: null,
            externalUpdatedAt: null,
            details: {
              ...connectorResourceRefDetails(resource),
              folderIds: [],
              stateType: resource.stateType,
              stateColor: resource.stateColor,
            },
            syncedAt: CREATED_AT + index,
            resolveAttemptedAt: null,
            resolveAttempts: 0,
            goneAt: null,
            restricted: false,
            webPageId: null,
            createdAt: CREATED_AT + index,
            updatedAt: CREATED_AT + index,
          },
  });

  const linkedRows: readonly LinkedResource[] = $derived(
    linked
      .filter((resource) => !dismissed.has(resource.externalRef))
      .map((resource, index) => storyRow({ boundBy: resource.boundBy ?? "post", index, resource })),
  );
  const relatedRows: readonly LinkedResource[] = $derived(
    related
      .filter((resource) => !dismissed.has(resource.externalRef))
      .map((resource, index) => storyRow({ boundBy: "related", index, resource })),
  );
</script>

<Tooltip.Provider>
  <main class="min-h-screen bg-background text-foreground">
    <div class="mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10">
      <PostResourcesBlock
        {postId}
        {canManage}
        {mentions}
        {relatedPosts}
        bind:open
        linked={linkedRows}
        related={relatedRows}
        onunlink={(row) => dismissed.add(row.externalRef)}
      />

      {#if replyComposer}
        <div
          class="mt-6 flex flex-col gap-2 rounded-lg border bg-muted/50 p-2 sm:p-4"
          {@attach registerComposer}
        >
          <Tiptap controller={tiptap} fuckYourPadding />
        </div>
      {/if}
    </div>
  </main>
</Tooltip.Provider>
