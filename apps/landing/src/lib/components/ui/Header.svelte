<script lang="ts">
  import { Button } from "@reintersect/ui";
  import { Menu, X } from "@reintersect/ui/icons";

  let menuState = $state(false);

  const menuItems = [
    // { name: "Features", href: "#" },
    // { name: "Solution", href: "#" },
    // { name: "Pricing", href: "#" },
    // { name: "About", href: "#" },
  ];
</script>

<header>
  <nav
    data-state={menuState && "active"}
    class="fixed z-20 w-full border-b border-dashed bg-white backdrop-blur dark:bg-zinc-950/50 md:relative lg:dark:bg-transparent"
  >
    <div class="m-auto max-w-5xl px-6">
      <div class="flex flex-wrap items-center justify-between gap-6 py-3 lg:gap-0 lg:py-4">
        <div class="flex w-full justify-between lg:w-auto">
          <a href="/" aria-label="home" class="flex items-center space-x-2 text-2xl font-semibold">
            Reintersect
          </a>

          <!-- <button
            onclick={() => (menuState = !menuState)}
            aria-label={menuState === true ? "Close Menu" : "Open Menu"}
            class="relative z-20 -m-2.5 -mr-4 block cursor-pointer p-2.5 lg:hidden"
          >
            <Menu
              class="in-data-[state=active]:rotate-180 in-data-[state=active]:scale-0 in-data-[state=active]:opacity-0 m-auto size-6 duration-200"
            />
            <X
              class="in-data-[state=active]:rotate-0 in-data-[state=active]:scale-100 in-data-[state=active]:opacity-100 absolute inset-0 m-auto size-6 -rotate-180 scale-0 opacity-0 duration-200"
            />
          </button> -->
        </div>

        <div
          class="in-data-[state=active]:block lg:in-data-[state=active]:flex mb-6 hidden w-full flex-wrap items-center justify-end space-y-8 rounded-3xl border bg-background p-6 shadow-2xl shadow-zinc-300/20 dark:shadow-none md:flex-nowrap lg:m-0 lg:flex lg:w-fit lg:gap-6 lg:space-y-0 lg:border-transparent lg:bg-transparent lg:p-0 lg:shadow-none dark:lg:bg-transparent"
        >
          <div class="lg:pr-4">
            <ul class="space-y-6 text-base lg:flex lg:gap-8 lg:space-y-0 lg:text-sm">
              {#each menuItems as item, index (index)}
                <li>
                  <a
                    href={item.href}
                    class="block text-muted-foreground duration-150 hover:text-accent-foreground"
                  >
                    <span>{item.name}</span>
                  </a>
                </li>
              {/each}
            </ul>
          </div>

          <!-- <div
            class="flex w-full flex-col space-y-3 sm:flex-row sm:gap-3 sm:space-y-0 md:w-fit lg:border-l lg:pl-6"
          > -->
          <div
            class="flex w-full flex-col space-y-3 sm:flex-row sm:gap-3 sm:space-y-0 md:w-fit lg:pl-6"
          >
            <!-- <Button variant="outline" size="sm" href="#">
              <span>Login</span>
            </Button> -->
            <Button size="sm" href="/#waitlist">Sign up to the waitlist</Button>
          </div>
        </div>
      </div>
    </div>
  </nav>
</header>
