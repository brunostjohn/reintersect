<script lang="ts">
  import { Card } from "@reintersect/ui";
  import AnimatedGradient from "./AnimatedGradient.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { queries } from "@reintersect/backend/zeroSchema";
  import { BrunoSignature, FabiaSignature } from ".";

  const meMemberQuery = useZeroQuery((ctx) => queries.people.meMember({ memberId: ctx.memberId }));
</script>

<Card.Root class="relative mb-2 overflow-hidden rounded-lg">
  <AnimatedGradient class="absolute left-0 top-0 z-0 h-full w-full brightness-[20%] saturate-150" />
  <div class="relative z-10 p-8">
    <p class="mb-8 text-3xl font-medium">Reintersect is in alpha.</p>

    <p class="mb-4">Hi, {meMemberQuery.current?.user?.firstName}!</p>

    <p class="mb-2">
      Thank you for being part of the Reintersect Cartographer programme. We are so excited to have
      you join us on our mission to chart the future of work.
    </p>

    <p class="mb-2">
      You are one of the first people out there to use Reintersect. We are working incredibly hard
      to make sure your experience is as smooth as possible. If you experience any issues, please
      click on your name in the bottom left corner, and click on "Support". We're available there
      24/7 to solve any problem you might have.
    </p>

    <p class="mb-4">
      A few things you're used to might be missing. We're working on them as fast as we can. If
      you'd like to see what we're working on, just ask! We're always available to chat.
    </p>

    <p class="mb-6">Thank you for your support, let's change the world together.</p>

    <div class="flex flex-row items-center gap-4">
      <FabiaSignature class="h-16 w-auto" />
      <p class="font-light">&amp;</p>
      <BrunoSignature class="h-16 w-auto" />
    </div>
  </div>
</Card.Root>
