<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Card } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { BrunoSignature, FabiaSignature } from "$lib/components";
  import AnimatedGradient from "$lib/components/AnimatedGradient.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const meMemberQuery = useZeroQuery(() => queries.people.meMember());
</script>

<Card.Root class="relative mb-2 overflow-hidden rounded-lg">
  <AnimatedGradient class="absolute left-0 top-0 z-0 h-full w-full brightness-[20%] saturate-150" />
  <div class="relative z-10 p-8">
    <p class="mb-8 text-3xl font-medium">{m.sidebar_chrome_alpha_title()}</p>

    <p class="mb-4">
      {m.sidebar_chrome_alpha_greeting({ firstName: meMemberQuery.current?.user?.firstName ?? "" })}
    </p>

    <p class="mb-2">
      {m.sidebar_chrome_alpha_thanks()}
    </p>

    <p class="mb-2">
      {m.sidebar_chrome_alpha_support()}
    </p>

    <p class="mb-4">
      {m.sidebar_chrome_alpha_missing()}
    </p>

    <p class="mb-6">{m.sidebar_chrome_alpha_sign_off()}</p>

    <div class="flex flex-row items-center gap-4">
      <FabiaSignature class="h-16 w-auto" />
      <p class="font-light">&amp;</p>
      <BrunoSignature class="h-16 w-auto" />
    </div>
  </div>
</Card.Root>
