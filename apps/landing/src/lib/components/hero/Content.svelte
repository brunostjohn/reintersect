<script lang="ts">
  import Cpu from "@lucide/svelte/icons/cpu";
  import PackageOpen from "@lucide/svelte/icons/package-open";
  import ScanHeart from "@lucide/svelte/icons/scan-heart";
  import Sparkles from "@lucide/svelte/icons/sparkles";
</script>

<section class="py-16 md:py-32">
  <div class="mx-auto max-w-5xl space-y-8 px-6 md:space-y-12">
    <div class="mx-auto mb-8 max-w-xl space-y-6 text-center md:space-y-6">
      <h2 class="text-balance text-4xl font-medium lg:text-5xl">
        Stop the mess before it happens.
      </h2>
      <p>So that everyone in your teams knows what they need to know, when they need to know it.</p>
    </div>
    <enhanced:img
      class="rounded-(--radius) grayscale"
      src="$lib/assets/mfschillin.jpg"
      alt="team image"
      loading="lazy"
      sizes="(min-width:1920px) 2048px, (min-width:1080px) 1024px, (min-width:768px) 768px"
    />

    <div class="relative mx-auto grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-8 lg:grid-cols-4">
      <div class="space-y-3">
        <div class="flex items-center gap-2">
          <ScanHeart class="size-4" />
          <h3 class="text-sm font-medium">Personalised</h3>
        </div>
        <p class="text-sm text-muted-foreground">
          See information that is relevant to you, when you need it, just the way you want to see
          it.
        </p>
      </div>
      <div class="space-y-2">
        <div class="flex items-center gap-2">
          <Cpu class="size-4" />
          <h3 class="text-sm font-medium">Hackable</h3>
        </div>
        <p class="text-sm text-muted-foreground">
          Build your own integrations and workflows with our API. Minimise context switching, at
          scale.
        </p>
      </div>
      <div class="space-y-2">
        <div class="flex items-center gap-2">
          <Sparkles class="size-4" />
          <h3 class="text-sm font-medium">Intelligent</h3>
        </div>
        <p class="text-sm text-muted-foreground">
          Our advanced Machine Learning models empower you to find information instantly.
        </p>
      </div>
      <div class="space-y-2">
        <div class="flex items-center gap-2">
          <PackageOpen class="size-4" />
          <h3 class="text-sm font-medium">Transparent</h3>
        </div>
        <p class="text-sm text-muted-foreground">
          Say goodbye to AI black boxes. Generated content is always visible and checkable.
        </p>
      </div>
    </div>
  </div>
</section>
