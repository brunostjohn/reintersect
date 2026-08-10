<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, Input, Label, Textarea } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { createMutation } from "@tanstack/svelte-query";
  import { toast } from "svelte-sonner";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import { showDevelopmentNotification } from "$lib/devtools/showDevelopmentNotification";

  const authContext = useAuthContext();
  const organizations = useZeroQuery(() => queries.orgs.myOrgs());

  let body = $state("Open this notification to test workspace switching.");
  let redirectUrl = $state("/");
  let selectedOrganizationId = $state("");
  let subject = $state("Cross-workspace test notification");

  const selectedOrganization = $derived(
    organizations.current?.find(({ id }) => id === selectedOrganizationId) ??
      organizations.current?.find(({ id }) => id !== authContext.orgId) ??
      organizations.current?.[0],
  );

  const sendNotification = createMutation(() => ({
    mutationKey: ["devtools", "notification"],
    mutationFn: async () => {
      if (!selectedOrganization) throw new Error("Choose a workspace first.");

      await showDevelopmentNotification({
        body,
        organizationId: selectedOrganization.id,
        redirectUrl,
        subject,
      });
    },
    onSuccess: () => {
      toast.success(`Sent a notification for ${selectedOrganization?.name}.`);
    },
    onError: (error) => {
      toast.error("Failed to send test notification.", { description: error.message });
    },
  }));
</script>

<div class="flex h-full max-h-full flex-col gap-4 overflow-y-auto px-4">
  <div>
    <p class="text-xl font-semibold">Notifications</p>
    <p class="text-sm text-muted-foreground">
      Send a service-worker notification and click it to test workspace switching.
    </p>
  </div>

  <div class="grid gap-2">
    <Label for="dev-notification-workspace">Workspace</Label>
    <select
      id="dev-notification-workspace"
      class="h-10 rounded-md border border-input bg-background px-3 text-sm"
      value={selectedOrganization?.id ?? ""}
      onchange={(event) => (selectedOrganizationId = event.currentTarget.value)}
    >
      {#each organizations.current ?? [] as organization (organization.id)}
        <option value={organization.id}>{organization.name}</option>
      {/each}
    </select>
  </div>

  <div class="grid gap-2">
    <Label for="dev-notification-subject">Subject</Label>
    <Input id="dev-notification-subject" bind:value={subject} />
  </div>

  <div class="grid gap-2">
    <Label for="dev-notification-body">Body</Label>
    <Textarea id="dev-notification-body" bind:value={body} />
  </div>

  <div class="grid gap-2">
    <Label for="dev-notification-target">Target path</Label>
    <Input id="dev-notification-target" bind:value={redirectUrl} />
  </div>

  <Button
    class="w-fit"
    disabled={sendNotification.isPending || !selectedOrganization}
    onclick={() => sendNotification.mutate()}
  >
    {#if sendNotification.isPending}
      <LoaderCircle class="size-4 animate-spin" />
    {/if}
    Send notification
  </Button>
</div>
