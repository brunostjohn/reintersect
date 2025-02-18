<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { goto } from "$app/navigation";
  import { auth } from "$lib";

  interface Props {
    continueFn: () => void;
  }

  const { continueFn }: Props = $props();

  const userStore = auth.useSession();
  const { data: session } = $derived($userStore);

  async function handleFinish() {
    continueFn();
    await goto("/");
  }
</script>

<div class="flex flex-col items-center justify-center space-y-6 text-center">
  <h1 class="text-3xl font-bold">
    Welcome to Reintersect, {session?.user?.firstName}! 🎉
  </h1>

  <p class="max-w-md text-lg text-muted-foreground">
    Your workspace is all set up and ready to go. We're excited to help you build something amazing!
  </p>

  <Button onclick={handleFinish} class="mt-8">Get Started</Button>
</div>
