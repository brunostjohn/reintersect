<script lang="ts">
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Button, Input, Label, Select, Textarea } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { toast } from "svelte-sonner";
  import { page } from "$app/state";
  import { useZeroQuery } from "$lib/components/zero";
  import { devPostsClient } from "$lib/devtools/postsDevClient";
  import { eq } from "$lib/effect/client";

  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());

  let authorMemberId = $state("");
  let teamSlug = $state(page.params.slug ?? "");

  const circles = $derived(circlesQuery.current?.flatMap(({ team }) => (team ? [team] : [])) ?? []);
  const selectedCircle = $derived(circles.find((circle) => circle.slug === teamSlug));
  const membersQuery = useZeroQuery(() =>
    selectedCircle
      ? queries.circles.members({
          circleSlug: selectedCircle.slug,
          searchValue: undefined,
        })
      : undefined,
  );
  const members = $derived(
    membersQuery.current?.flatMap(({ member }) =>
      member?.user && !member.deactivated ? [member] : [],
    ) ?? [],
  );
  const selectedAuthor = $derived(
    members.find((member) => member.id === authorMemberId) ?? members[0],
  );

  let body = $state("Created from the development tools.");
  let title = $state("Development activity post");

  const createPost = createMutation(() =>
    eq.mutationOptions({
      mutationKey: ["devtools", "post", teamSlug],
      mutationFn: Effect.fnUntraced(function* (_: undefined) {
        if (!(selectedCircle && selectedAuthor)) {
          return yield* Effect.die("Choose a circle and author first");
        }
        const client = yield* devPostsClient;

        return yield* client.DevPosts.createPost({
          payload: { teamId: selectedCircle.id, authorMemberId: selectedAuthor.id, title, body },
        });
      }),
    }),
  );

  const submit = () =>
    createPost.mutate(undefined, {
      onSuccess: ({ id }) => {
        toast.success(`Created ${id}.`);
      },
      onError: (error) => {
        toast.error("Failed to create development post.", { description: error.message });
      },
    });
</script>

<div class="flex h-full max-h-full flex-col gap-4 overflow-y-auto px-4">
  <div>
    <p class="text-xl font-semibold">Posts</p>
    <p class="text-sm text-muted-foreground">
      Create a post as any active circle member without opening the composer or navigating away.
    </p>
  </div>

  <div class="grid gap-2">
    <Label>Circle</Label>
    <Select.Root
      type="single"
      value={teamSlug}
      onValueChange={(value) => {
        teamSlug = value;
        authorMemberId = "";
      }}
    >
      <Select.Trigger>
        {selectedCircle ? `${selectedCircle.emoji} ${selectedCircle.name}` : "Choose a circle"}
      </Select.Trigger>
      <Select.Content portalProps={{ disabled: true }}>
        {#each circles as circle (circle.id)}
          <Select.Item value={circle.slug}>{circle.emoji} {circle.name}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>

  <div class="grid gap-2">
    <Label>Author</Label>
    <Select.Root
      type="single"
      value={selectedAuthor?.id ?? ""}
      onValueChange={(value) => (authorMemberId = value)}
    >
      <Select.Trigger>
        {selectedAuthor ? userDisplayName(selectedAuthor.user) : "Choose an author"}
      </Select.Trigger>
      <Select.Content portalProps={{ disabled: true }}>
        {#each members as member (member.id)}
          <Select.Item value={member.id}>{userDisplayName(member.user)}</Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>
  </div>

  <div class="grid gap-2">
    <Label for="dev-post-title">Title</Label>
    <Input id="dev-post-title" bind:value={title} />
  </div>

  <div class="grid gap-2">
    <Label for="dev-post-body">Body</Label>
    <Textarea id="dev-post-body" bind:value={body} />
  </div>

  <Button
    class="w-fit"
    disabled={createPost.isPending ||
      !selectedCircle ||
      !selectedAuthor ||
      !(title.trim() && body.trim())}
    onclick={submit}
  >
    Create post
  </Button>
</div>
