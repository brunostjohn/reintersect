<script lang="ts">
  import { Breadcrumb } from "@reintersect/ui";

  interface Props {
    circle: { label: string; href: string };
    conversation: { label: string; href: string };
    call: string;
  }

  const { circle, conversation, call }: Props = $props();
</script>

<Breadcrumb.Root class="overflow-hidden">
  <Breadcrumb.List class="flex-nowrap overflow-hidden lg:min-h-10 lg:items-center">
    <Breadcrumb.Item class="shrink-0">
      <Breadcrumb.Link href={circle.href}>{circle.label}</Breadcrumb.Link>
    </Breadcrumb.Item>
    <Breadcrumb.Separator class="shrink-0" />
    <Breadcrumb.Item class="min-w-0 shrink">
      <Breadcrumb.Link href={conversation.href} class="block min-w-0 truncate">
        {conversation.label}
      </Breadcrumb.Link>
    </Breadcrumb.Item>
    <Breadcrumb.Separator class="shrink-0" />
    <Breadcrumb.Item class="min-w-0 max-w-[50%] shrink-0">
      <Breadcrumb.Page class="block min-w-0 truncate">{call}</Breadcrumb.Page>
    </Breadcrumb.Item>
  </Breadcrumb.List>
</Breadcrumb.Root>
