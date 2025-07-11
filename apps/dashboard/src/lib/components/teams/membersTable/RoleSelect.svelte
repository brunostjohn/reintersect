<script lang="ts">
  import { cn, Select } from "@reintersect/ui";
  import { LoaderCircle } from "@reintersect/ui/icons";
  import { eden, queries } from "$lib/backendClient";
  import { reactiveQueryArgs, useSession } from "$lib/hooks";
  import { createMutation, useQueryClient } from "@tanstack/svelte-query";
  import { Effect } from "effect";

  interface Props {
    value: "Owner" | "Admin" | "Member";
    id: string;
    teamMemberId: string;
    slug: string;
    limit: number;
    page: number;
  }

  const { value, id, teamMemberId, slug, limit, page }: Props = $props();

  const session = useSession();
  const { member } = $derived(session);
  const isMe = $derived(member?.id === id);

  const queryClient = useQueryClient();
  const options = $derived(
    queries.team({ slug }).members({ teamMemberId }).patch.mutationOptions()
  );
  const updateRoleMutation = createMutation(reactiveQueryArgs(() => options));
  const mutate = (role: "Admin" | "Member") =>
    Effect.runPromise(
      Effect.tryPromise(() => $updateRoleMutation.mutateAsync({ role })).pipe((e) =>
        Effect.match(e, {
          onSuccess: async () => {
            await queryClient.invalidateQueries({
              queryKey: queries.team({ slug }).members.get.queryOptions({
                query: { limit, page, search: "" },
              }).queryKey,
            });
            await queryClient.refetchQueries({
              queryKey: queries.team({ slug }).members.get.queryOptions({
                query: { limit, page, search: "" },
              }).queryKey,
            });
          },
          onFailure: (e) => {
            console.error(e);
          },
        })
      )
    ).then(console.log);

  const handleValueChange = (value: string) => {
    mutate(value as "Admin" | "Member");
  };
</script>

<Select.Root
  onValueChange={handleValueChange}
  disabled={isMe || value === "Owner" || $updateRoleMutation.isPending}
  {value}
  type="single"
>
  <Select.Trigger
    class="w-full max-w-48 justify-between overflow-hidden !text-primary transition-all"
  >
    <div class="flex items-center justify-between overflow-hidden">
      <p class="w-32 max-w-32 overflow-hidden text-ellipsis whitespace-nowrap text-left">
        {value.charAt(0).toUpperCase() + value.slice(1)}
      </p>
      <LoaderCircle
        class={cn("ml-2 size-4 animate-spin transition-opacity", {
          "opacity-0": !$updateRoleMutation.isPending,
        })}
      />
    </div>
  </Select.Trigger>
  <Select.Content class="bg-opacity-0 backdrop-blur-xl backdrop-saturate-150">
    <Select.Item value="Admin">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">Admin</span>
        <p class="text-xs text-muted-foreground">Can manage your workspace</p>
      </div>
    </Select.Item>
    <Select.Item value="Member">
      <div class="flex flex-col justify-start gap-1 text-left">
        <span class="text-primary">Member</span>
        <p class="text-xs text-muted-foreground">Can view your workspace</p>
      </div>
    </Select.Item>
  </Select.Content>
</Select.Root>
