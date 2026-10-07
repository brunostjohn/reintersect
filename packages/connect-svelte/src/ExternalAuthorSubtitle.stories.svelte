<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AppChip from "./AppChip.svelte";
  import ExternalAuthorSubtitle from "./ExternalAuthorSubtitle.svelte";

  const { Story } = defineMeta({
    title: "Connect/Identity/External author subtitle",
    component: ExternalAuthorSubtitle,
  });

  const gapAbove = (element: Element) =>
    element.getBoundingClientRect().top -
    (element.previousElementSibling?.getBoundingClientRect().bottom ?? 0);

  const centre = (element: Element) => {
    const { top, height } = element.getBoundingClientRect();

    return top + height / 2;
  };
</script>

<Story
  name="Slack peer chip"
  args={{ workspaceName: "Rocicorp", peerKind: "slack" }}
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("Rocicorp · Slack")).toBeInTheDocument();
  await expect(canvasElement.querySelector("svg")).not.toBeNull();
}}
/>

<Story
  name="Discord peer chip"
  args={{ workspaceName: "Hooli", peerKind: "discord" }}
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("Hooli · Discord")).toBeInTheDocument();
  await expect(canvasElement.querySelector("svg.lucide-discord")).not.toBeNull();
}}
/>

<Story
  name="Reintersect peer chip"
  args={{ workspaceName: "Acme", peerKind: "reintersect" }}
  play={async ({ canvasElement }) => {
  await expect(within(canvasElement).getByText("Acme")).toBeInTheDocument();
  await expect(canvasElement.querySelector("svg")).toBeNull();
}}
/>

<Story name="Peer kind not synced yet" args={{ workspaceName: "Rocicorp", peerKind: null }} />

<Story
  asChild
  name="Chip beside the APP chip"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const labels = ["Rocicorp · Slack", "Sandbox", "App"].flatMap((text) => canvas.getAllByText(text));
  for (const label of labels) {
    const chip = label.parentElement ?? label;
    const name = chip.parentElement?.firstElementChild ?? chip;
    await expect(Math.abs(centre(label) - centre(chip))).toBeLessThan(0.5);
    await expect(Math.abs(centre(chip) - centre(name))).toBeLessThan(0.5);
  }
}}
>
  <div class="flex flex-col gap-3 p-6">
    <div class="flex items-center gap-1.5">
      <span class="text-sm font-medium leading-none">Aaron Boodman</span>
      <ExternalAuthorSubtitle workspaceName="Rocicorp" peerKind="slack" size="row" />
      <span class="text-sm leading-none text-muted-foreground">22 hours ago</span>
    </div>
    <div class="flex items-center gap-1.5">
      <span class="text-sm font-medium leading-none">Fabia Becaus</span>
      <ExternalAuthorSubtitle workspaceName="Sandbox" peerKind="reintersect" size="row" />
      <span class="text-sm leading-none text-muted-foreground">22 hours ago</span>
    </div>
    <div class="flex items-center gap-1.5">
      <span class="text-sm font-medium leading-none">Deploy bot</span>
      <AppChip size="row" />
      <span class="text-sm leading-none text-muted-foreground">22 hours ago</span>
    </div>
    <p class="w-72 truncate text-xs leading-4 text-muted-foreground">
      Aaron Boodman
      <ExternalAuthorSubtitle workspaceName="Rocicorp" peerKind="slack" class="align-middle" />
      replied in Vendor: Rocicorp
    </p>
    <p class="w-72 truncate text-xs leading-4 text-muted-foreground">
      Deploy bot <AppChip class="align-middle" /> posted in Releases
    </p>
  </div>
</Story>

<Story asChild name="Long workspace name">
  <div class="flex w-48 p-6">
    <ExternalAuthorSubtitle
      workspaceName="Rocicorp Engineering and Partnerships Shared Workspace"
      peerKind="slack"
    />
  </div>
</Story>

<Story asChild name="Long Discord server name">
  <div class="flex w-48 p-6">
    <ExternalAuthorSubtitle
      workspaceName="Hooli Developer Relations, Community and Partnerships Server"
      peerKind="discord"
    />
  </div>
</Story>

<Story asChild name="Discord role subtitle">
  <div class="flex flex-col gap-1 p-6">
    <p class="text-sm leading-none tracking-tighter sm:text-base">Gavin Belson posted</p>
    <ExternalAuthorSubtitle
      workspaceName="Hooli"
      peerKind="discord"
      variant="subtitle"
      class="tracking-tighter"
    />
  </div>
</Story>

<Story
  asChild
  name="Subtitle sits where a role subtitle sits"
  play={async ({ canvasElement }) => {
  const canvas = within(canvasElement);
  const role = canvas.getByText("Head of Product");
  const external = canvas.getByText("Rocicorp · Slack").parentElement ?? role;
  await expect(external.getBoundingClientRect().height).toBe(role.getBoundingClientRect().height);
  await expect(gapAbove(external)).toBe(gapAbove(role));
}}
>
  <div class="flex flex-col gap-6 p-6">
    <div class="flex flex-col gap-1">
      <p class="text-sm leading-none tracking-tighter sm:text-base">Ada Lovelace posted</p>
      <p class="text-xs leading-none tracking-tighter text-muted-foreground">Head of Product</p>
    </div>
    <div class="flex flex-col gap-1">
      <p class="text-sm leading-none tracking-tighter sm:text-base">Aaron Boodman posted</p>
      <ExternalAuthorSubtitle
        workspaceName="Rocicorp"
        peerKind="slack"
        variant="subtitle"
        class="tracking-tighter"
      />
    </div>
  </div>
</Story>
