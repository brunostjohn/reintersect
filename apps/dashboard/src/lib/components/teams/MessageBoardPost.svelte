<script lang="ts">
  import type { InferOutput } from "$lib/backendClient";
  import type { JSONContent } from "@tiptap/core";
  import { Tiptap } from "../ui";
  import { Avatar, Button, Dropdown, mergeProps, Tooltip } from "@reintersect/ui";
  import momentInstance from "moment";
  import { useSession } from "$lib/hooks";
  import { Ellipsis } from "@reintersect/ui/icons";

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
  const authorName = $derived(
    post.author?.user.id === sessionStore?.user?.id
      ? "You"
      : `${author?.firstName} ${author?.lastName}`
  );

  let moment = $state(momentInstance(post.createdAt).fromNow());
  $effect(() => {
    const interval = setInterval(() => (moment = momentInstance(post.createdAt).fromNow()), 1000);
    return () => clearInterval(interval);
  });
</script>

<div class="rounded-xl bg-muted p-4">
  <div class="mb-2 flex items-center gap-2">
    <Avatar.Root class="h-10 w-10">
      <Avatar.Image src={authorImage} />
      <Avatar.Fallback class="bg-muted-foreground/20 text-base">{initials}</Avatar.Fallback>
    </Avatar.Root>
    <div class="flex flex-col gap-1">
      <p class="tracking-tigher leading-none">{authorName} posted...</p>
      <p class="text-sm leading-none tracking-tighter text-muted-foreground">
        {post.author?.subtitle}
      </p>
    </div>
    <div class="ml-auto flex items-center gap-2">
      <p class="text-sm text-muted-foreground">{moment}</p>
      {#if post.author?.user.id === sessionStore?.user?.id}
        <Dropdown.Root>
          <Dropdown.Trigger>
            {#snippet child({ props: dropdownProps })}
              <Tooltip.Root delayDuration={500}>
                <Tooltip.Trigger>
                  {#snippet child({ props: tooltipProps })}
                    <Button
                      {...mergeProps(tooltipProps, dropdownProps)}
                      variant="ghost"
                      class="group h-fit w-fit p-0"
                    >
                      <Ellipsis
                        class="h-6 w-6 text-muted-foreground transition-all group-hover:text-foreground"
                      />
                    </Button>
                  {/snippet}
                </Tooltip.Trigger>
                <Tooltip.Content>More options</Tooltip.Content>
              </Tooltip.Root>
            {/snippet}
          </Dropdown.Trigger>
          <Dropdown.Content>
            <Dropdown.Item>Edit</Dropdown.Item>
            <Dropdown.Item>Delete</Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Root>
      {/if}
    </div>
  </div>

  <p class="mb-2 text-3xl font-semibold">{post.title}</p>
  <Tiptap json={post.content as JSONContent} editable={false} autofocus={false} />
</div>
