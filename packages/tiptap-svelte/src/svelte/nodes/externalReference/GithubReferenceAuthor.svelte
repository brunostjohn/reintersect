<script lang="ts">
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";

  interface Props {
    login: string | null;
    avatarUrl?: string | null;
  }

  const { login, avatarUrl }: Props = $props();
</script>

{#if login}
  <span class="inline-flex min-w-0 items-center gap-1.5">
    <FacehashAvatar
      id={login}
      name={login}
      imageUrl={avatarUrl}
      class="size-4 shrink-0 rounded-full text-[8px]"
    />
    <span class="max-w-[16ch] truncate" title={login}>{login}</span>
  </span>
{/if}
