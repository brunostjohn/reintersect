<script lang="ts">
  import type { InferOutput } from "$lib/backendClient";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "../ui";
  import { Avatar } from "@reintersect/ui";
  import { useSession } from "$lib/hooks";

  interface Props {
    post: InferOutput["team"][":slug"]["infiniteMessageBoardPost"]["get"]["posts"][number] & {
      pending?: true;
    };
  }

  const { post }: Props = $props();
  const sessionStore = useSession();
  const authorImage = $derived(post.pending ? sessionStore?.user?.image : post.author?.user.image);
  const author = $derived(post.pending ? sessionStore?.user : post.author?.user);
  const initials = $derived(
    author?.firstName && author?.lastName ? `${author.firstName[0]}${author.lastName[0]}` : ""
  );
</script>

<div class="rounded-xl bg-muted p-4">
  <div class="mb-2 flex items-center gap-2">
    <Avatar.Root class="h-8 w-8">
      <Avatar.Image src={authorImage} />
      <Avatar.Fallback class="bg-muted-foreground/20 text-sm">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <p class="text-sm text-muted-foreground">
      {author?.firstName}
      {author?.lastName}
    </p>
  </div>

  <p class="mb-2 text-3xl font-semibold">{post.title}</p>
  <Tiptap json={post.content as JSONContent} editable={false} autofocus={false} />
</div>
