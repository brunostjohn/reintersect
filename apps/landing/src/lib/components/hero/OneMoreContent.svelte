<script lang="ts">
  import Goal from "@lucide/svelte/icons/goal";
  import HeartHandshake from "@lucide/svelte/icons/heart-handshake";
</script>

<section class="py-16 md:py-32">
  <div class="mx-auto max-w-5xl space-y-8 px-6 md:space-y-16">
    <h2 class="relative z-10 max-w-xl text-4xl font-medium lg:text-5xl">
      We Reintersect your teams, tools, and information.
    </h2>
    <div class="grid gap-6 sm:grid-cols-2 md:gap-12 lg:gap-24">
      <div class="relative space-y-4">
        <p class="text-muted-foreground">
          <!-- Prevent creeping challenges by having your structures grow as fast as your organisation. -->
          Reintersect changes the foundation of how your teams work together.
          <span class="font-bold text-accent-foreground"
            >By making purposeful communication easy</span
          >, we ensure alignment without you trying harder.
        </p>
        <p class="text-muted-foreground">
          From the earliest stages to global scale, we keep everyone in the loop, without
          desensitising them to urgency.
          <span class="font-bold text-accent-foreground"
            >Scaling is hard, but it doesn't have to be messy.</span
          >
        </p>

        <div class="grid grid-cols-2 gap-3 pt-6 sm:gap-4">
          <div class="space-y-3">
            <div class="flex items-center gap-2">
              <Goal class="size-4" />
              <h3 class="text-sm font-medium">Focused</h3>
            </div>
            <p class="text-sm text-muted-foreground">
              Quality of interaction is more important than quantity.
            </p>
          </div>
          <div class="space-y-2">
            <div class="flex items-center gap-2">
              <HeartHandshake class="size-4" />
              <h3 class="text-sm font-medium">Purposeful</h3>
            </div>
            <p class="text-sm text-muted-foreground">
              Help people understand the why, not just the what.
            </p>
          </div>
        </div>
      </div>
      <div class="relative mt-6 sm:mt-0">
        <div
          class="relative aspect-[67/34] rounded-2xl bg-gradient-to-b from-zinc-300 to-transparent p-px dark:from-zinc-700"
        >
          <div
            aria-hidden="true"
            class="absolute left-0 top-0 z-[1] h-full w-full bg-gradient-to-t from-[#ffffffff] to-[#ffffff00] dark:from-[hsl(240_10%_3.9%)] dark:to-[#00000000]"
          ></div>
          <enhanced:img
            src="$lib/assets/postExampleDark.png"
            class="z-0 hidden rounded-[15px] dark:block"
            alt="post example dark"
            sizes="(min-width:1920px) 1206px, (min-width:1080px) 603px, (min-width:768px) 301px"
          />
          <enhanced:img
            src="$lib/assets/postExampleLight.png"
            class="z-0 rounded-[15px] shadow dark:hidden"
            alt="post example light"
            sizes="(min-width:1920px) 1206px, (min-width:1080px) 603px, (min-width:768px) 301px"
          />
        </div>
      </div>
    </div>
  </div>
</section>
