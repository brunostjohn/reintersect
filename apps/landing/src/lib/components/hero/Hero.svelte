<script lang="ts">
  import Rocket from "@lucide/svelte/icons/rocket";
  import { Button } from "@reintersect/ui";
  import DogpatchLogo from "$lib/components/hero/DogpatchLogo.svelte";
  import FoundersLogo from "$lib/components/hero/FoundersLogo.svelte";
</script>

<div
  aria-hidden="true"
  class="absolute inset-0 isolate z-[-1] hidden opacity-50 contain-strict lg:block"
>
  <div
    class="absolute left-0 top-0 h-[80rem] w-[35rem] -translate-y-[21.875rem] -rotate-45 rounded-full bg-[radial-gradient(68.54%_68.72%_at_55.02%_31.46%,hsla(0,0%,85%,.08)_0,hsla(0,0%,55%,.02)_50%,hsla(0,0%,45%,0)_80%)]"
  ></div>
  <div
    class="absolute left-0 top-0 h-[80rem] w-60 -rotate-45 rounded-full bg-[radial-gradient(50%_50%_at_50%_50%,hsla(0,0%,85%,.06)_0,hsla(0,0%,45%,.02)_80%,transparent_100%)] [translate:5%_-50%]"
  ></div>
  <div
    class="absolute left-0 top-0 h-[80rem] w-60 -translate-y-[21.875rem] -rotate-45 bg-[radial-gradient(50%_50%_at_50%_50%,hsla(0,0%,85%,.04)_0,hsla(0,0%,45%,.02)_80%,transparent_100%)]"
  ></div>
</div>

<section class="overflow-hidden bg-white dark:bg-transparent">
  <div class="mx-auto max-w-7xl px-6 pt-24">
    <div class="max-w-3xl text-center sm:mx-auto lg:mr-auto lg:mt-0 lg:w-4/5">
      <!-- <a href="/" class="rounded-(--radius) mx-auto flex w-fit items-center gap-2 border p-1 pr-3">
        <span class="rounded-[calc(var(--radius)-0.25rem)] bg-muted px-2 py-1 text-xs">New</span>
        <span class="text-sm">Now accepting waitlist signups</span>
        <span class="bg-(--color-border) block h-4 w-px"></span>

        <ArrowRight class="size-4" />
      </a> -->

      <h1
        class="mt-8 text-balance text-4xl font-semibold md:text-5xl xl:text-6xl xl:[line-height:1.125]"
      >
        Discuss. Decide. Do.
      </h1>
      <p class="mx-auto mt-8 hidden max-w-2xl text-wrap text-lg sm:block">
        Reintersect is the first collaboration hub that makes sure you communicate with purpose,
        decide with clarity, and do with confidence. Without even trying.
        <!-- Reintersect is the first collaboration hub that makes sure your teams communicate with purpose,
        decide with clarity, and do with confidence. All while staying aligned without even trying. -->
      </p>
      <p class="mx-auto mt-6 max-w-2xl text-wrap sm:hidden">
        Reintersect is the first collaboration hub that makes sure you communicate with purpose,
        decide with clarity, and do with confidence. Without even trying.
      </p>

      <div class="mt-8">
        <Button size="lg" href="/#waitlist">
          <Rocket class="relative size-4" />
          Sign up to the waitlist
        </Button>
      </div>
    </div>
  </div>

  <div class="relative mt-16">
    <div
      aria-hidden="true"
      class="absolute inset-0 left-0 top-0 z-10 h-full w-full bg-gradient-to-b from-transparent from-35% to-background"
    ></div>
    <div class="relative mx-auto max-w-6xl overflow-hidden px-4">
      <enhanced:img
        class="z-2 relative rounded-2xl border border-border/25 p-2"
        src="$lib/assets/window.png"
        alt="app screen"
        sizes="(min-width:1920px) 2557px, (min-width:1080px) 1278px, (min-width:768px) 639px"
      />
    </div>
  </div>
</section>
<section class="relative z-10 bg-background py-16">
  <div class="m-auto max-w-5xl px-6">
    <h2 class="text-center text-lg font-medium">Supported by the best.</h2>
    <div
      class="mx-auto mt-20 flex max-w-4xl flex-wrap items-center justify-center gap-x-12 gap-y-8 sm:gap-x-16 sm:gap-y-12"
    >
      <a href="https://dogpatchlabs.com" class="contents">
        <DogpatchLogo class="h-12 w-fit text-primary" />
      </a>
      <a href="https://joinfounders.co" class="contents">
        <FoundersLogo class="h-12 w-fit text-primary" />
      </a>
      <!-- <img
        class="h-5 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/nvidia.svg"
        alt="Nvidia Logo"
        height="20"
        width="auto"
      />
      <img
        class="h-4 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/column.svg"
        alt="Column Logo"
        height="16"
        width="auto"
      />
      <img
        class="h-4 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/github.svg"
        alt="GitHub Logo"
        height="16"
        width="auto"
      />
      <img
        class="h-5 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/nike.svg"
        alt="Nike Logo"
        height="20"
        width="auto"
      />
      <img
        class="h-4 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/laravel.svg"
        alt="Laravel Logo"
        height="16"
        width="auto"
      />
      <img
        class="h-7 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/lilly.svg"
        alt="Lilly Logo"
        height="28"
        width="auto"
      />
      <img
        class="h-5 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/lemonsqueezy.svg"
        alt="Lemon Squeezy Logo"
        height="20"
        width="auto"
      />
      <img
        class="h-6 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/openai.svg"
        alt="OpenAI Logo"
        height="24"
        width="auto"
      />
      <img
        class="h-4 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/tailwindcss.svg"
        alt="Tailwind CSS Logo"
        height="16"
        width="auto"
      />
      <img
        class="h-5 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/vercel.svg"
        alt="Vercel Logo"
        height="20"
        width="auto"
      />
      <img
        class="h-5 w-fit dark:invert"
        src="https://html.tailus.io/blocks/customers/zapier.svg"
        alt="Zapier Logo"
        height="20"
        width="auto"
      /> -->
    </div>
  </div>
</section>
