<script lang="ts">
  import Files from "@lucide/svelte/icons/files";
  import WandSparkles from "@lucide/svelte/icons/wand-sparkles";
  import windowImage from "$lib/assets/charts.webp";
</script>

<section class="py-16 md:py-32">
  <div class="mx-auto max-w-5xl space-y-8 px-6 md:space-y-16">
    <h2 class="relative z-10 max-w-xl text-4xl font-medium lg:text-5xl">
      <!-- Prevent creeping creeping scaling challenges by having your sctructures grow as fast as your organisation. -->
      <!-- Documents that live with you. -->
      Living documents that are actually alive.
    </h2>
    <div class="relative">
      <div class="relative z-10 space-y-4 md:w-1/2">
        <p class="text-muted-foreground">
          <!-- Documents that create, update in the background so you have the most latest accurate information at your fingertips -->
          We understand how important documents are to not lose or silo your teams' knowledge.
          Reintersect Documents
          <span class="font-medium text-primary"
            >update themselves in the background so everyone in your teams can move fast with
            confidence</span
          >.
        </p>

        <p class="text-muted-foreground">
          We keep you in the driver's seat. Your documents can be updated by our advanced Machine
          Learning models or by you. Full transparency. Full control.
        </p>

        <div class="grid grid-cols-2 gap-3 pt-6 sm:gap-4">
          <div class="space-y-3">
            <div class="flex items-center gap-2">
              <Files class="size-4" />
              <h3 class="text-sm font-medium">Versioned</h3>
            </div>
            <p class="text-sm text-muted-foreground">
              We keep track of all changes and allow you to revert to any previous version without
              endless duplicates.
            </p>
          </div>
          <div class="space-y-2">
            <div class="flex items-center gap-2">
              <WandSparkles class="size-4" />
              <h3 class="text-sm font-medium">Powerful</h3>
            </div>
            <p class="text-sm text-muted-foreground">
              By connecting to the tools you love, your docs contain rich, interactive blocks and
              intelligent sections.
            </p>
          </div>
        </div>
      </div>
      <div class="mt-12 md:absolute md:-inset-y-16 md:inset-x-0 md:mt-0">
        <div
          aria-hidden="true"
          class="absolute inset-0 z-[1] hidden bg-gradient-to-l from-transparent to-background to-55% md:block"
        ></div>
        <div class="relative h-fit rounded-2xl border border-dotted border-border/50 p-2">
          <img
            src={windowImage}
            class="hidden h-fit rounded-[12px] dark:block"
            alt="payments illustration dark"
            width={1207}
            height={929}
          >
          <img
            src={windowImage}
            class="rounded-[12px] shadow dark:hidden"
            alt="payments illustration light"
            width={1207}
            height={929}
          >
        </div>
      </div>
    </div>
  </div>
</section>
