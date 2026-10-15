<script module lang="ts">
  import type { FilesType } from "./filesModel";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { CHAT_STORY_TEAM } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { storyPage } from "$lib/components/circleChat/shell/shellStoryFixtures";
  import FilesPlayground from "./FilesPlayground.svelte";
  import { withFilesType } from "./filesModel";

  const { Story } = defineMeta({
    title: "Dashboard/Circle chat/Files",
    component: FilesPlayground,
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const MANY = 3000;

  const SCROLLED_PX = 2400;

  const PAGED_PAST = 120;

  const PAGING_TIMEOUT_MS = 15_000;

  const filesPage = (type: FilesType) => {
    const { state } = storyPage("files", CHAT_STORY_TEAM.slug).sveltekit_experimental;

    return {
      sveltekit_experimental: {
        state: { ...state, page: { ...state.page, url: withFilesType(state.page.url, type) } },
      },
    };
  };

  const scrollerOf = (canvasElement: HTMLElement, rowSelector: string) =>
    waitFor(() => {
      const found = canvasElement.querySelector<HTMLElement>("[data-files-scroller]");

      expect(found?.querySelector(rowSelector)).not.toBeNull();

      return found;
    });

  const deepestRow = (canvasElement: HTMLElement, attribute: string, prefix: string) =>
    Math.max(
      -1,
      ...Array.from(canvasElement.querySelectorAll(`[${attribute}^="${prefix}"]`), (row) =>
        Number(row.getAttribute(attribute)?.slice(prefix.length)),
      ),
    );

  const pageThrough =
    (attribute: string, prefix: string) =>
    async ({ canvasElement }: PlayContext) => {
      const scroller = await scrollerOf(canvasElement, `[${attribute}]`);

      await waitFor(
        async () => {
          scroller?.scrollTo({ top: scroller.scrollHeight });
          await expect(deepestRow(canvasElement, attribute, prefix)).toBeGreaterThan(PAGED_PAST);
        },
        { timeout: PAGING_TIMEOUT_MS },
      );
    };

  const untilTile =
    (id: string) =>
    async ({ canvasElement }: PlayContext) => {
      const scroller = await scrollerOf(canvasElement, "[data-media-tile]");

      await waitFor(
        async () => {
          scroller?.scrollTo({ top: scroller.scrollHeight });
          await expect(canvasElement.querySelector(`[data-media-tile="${id}"]`)).not.toBeNull();
        },
        { timeout: PAGING_TIMEOUT_MS },
      );
    };

  const groupBy =
    (option: string) =>
    async ({ canvasElement }: PlayContext) => {
      const trigger = await waitFor(() =>
        within(canvasElement).getByRole("button", { name: /Group files/ }),
      );

      await userEvent.click(trigger);
      await userEvent.click(await within(document.body).findByText(option));
    };

  const searchFor =
    (text: string) =>
    async ({ canvasElement }: PlayContext) => {
      const field = await waitFor(() => within(canvasElement).getByRole("searchbox"));

      await userEvent.type(field, text);
    };

  const pickType =
    (label: string) =>
    async ({ canvasElement }: PlayContext) => {
      const chip = await waitFor(() => within(canvasElement).getByRole("button", { name: label }));

      await userEvent.click(chip);
      await expect(chip).toHaveAttribute("aria-pressed", "true");
    };

  const scrollFeed = async ({ canvasElement }: PlayContext) => {
    const scroller = await scrollerOf(canvasElement, "[data-file-row]");

    scroller?.scrollTo({ top: SCROLLED_PX });
    await waitFor(async () => {
      await expect(canvasElement.querySelector("[data-files-pinned-heading]")).not.toBeNull();
    });
  };

  const expandShares = async ({ canvasElement }: PlayContext) => {
    const [toggle] = await waitFor(() =>
      within(canvasElement).getAllByRole("button", { name: /Shared 3 times/ }),
    );

    if (toggle === undefined) return;

    await userEvent.click(toggle);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
  };

  const openPreview = async ({ canvasElement }: PlayContext) => {
    const name = await waitFor(() =>
      within(canvasElement).getByRole("button", { name: "launch-plan.pdf" }),
    );

    await userEvent.click(name);
    await waitFor(async () => {
      await expect(within(document.body).getByRole("dialog")).toBeVisible();
    });
  };
</script>

<Story name="All files, dark" args={{ theme: "dark" }} />

<Story name="All files, light" args={{ theme: "light" }} />

<Story name="A day with photos and files" args={{ theme: "dark" }} />

<Story
  name="A day split across two pages"
  args={{ theme: "dark", day: "split" }}
  play={untilTile("photo-split-76")}
/>

<Story name="A day of only photos" args={{ theme: "light", day: "photos" }} />

<Story name="Photos and videos" args={{ theme: "dark" }} parameters={filesPage("media")} />

<Story
  name="3,000 photos"
  exportName="ThreeThousandPhotos"
  args={{ theme: "dark", photos: MANY }}
  parameters={filesPage("media")}
/>

<Story
  name="3,000 photos, paging down"
  exportName="ThreeThousandPhotosPagingDown"
  args={{ theme: "dark", photos: MANY }}
  parameters={filesPage("media")}
  play={pageThrough("data-media-tile", "photo-archive-")}
/>

<Story
  name="3,000 photos in all files"
  exportName="ThreeThousandPhotosInAllFiles"
  args={{ theme: "light", photos: MANY }}
  play={pageThrough("data-media-tile", "photo-archive-")}
/>

<Story name="Documents only" args={{ theme: "dark" }} play={pickType("Documents")} />

<Story name="Grouped by conversation" args={{ theme: "dark" }} play={groupBy("By conversation")} />

<Story name="Grouped by person" args={{ theme: "light" }} play={groupBy("By person")} />

<Story name="Searching" args={{ theme: "dark" }} play={searchFor("pricing")} />

<Story name="Search with no matches" args={{ theme: "dark" }} play={searchFor("zebra")} />

<Story
  name="Documents, searching"
  args={{ theme: "dark" }}
  parameters={filesPage("doc")}
  play={searchFor("log")}
/>

<Story name="Quick look at a file" args={{ theme: "dark" }} play={openPreview} />

<Story name="3,000 files" exportName="ThreeThousandFiles" args={{ theme: "dark", count: MANY }} />

<Story
  name="3,000 files, paging down"
  exportName="ThreeThousandFilesPagingDown"
  args={{ theme: "dark", count: MANY }}
  play={pageThrough("data-file-id", "file-archive-")}
/>

<Story
  name="Scrolled, the heading stays pinned"
  args={{ theme: "dark", count: MANY }}
  play={scrollFeed}
/>

<Story name="Empty circle" args={{ theme: "dark", fixture: "empty" }} />

<Story name="Loading" args={{ theme: "dark", fixture: "loading" }} />

<Story name="Error" args={{ theme: "dark", fixture: "error" }} />

<Story name="Phone, dark" args={{ theme: "dark" }} globals={PHONE} />

<Story name="Phone, light" args={{ theme: "light" }} globals={PHONE} />

<Story
  name="Phone, photos and videos"
  args={{ theme: "dark" }}
  parameters={filesPage("media")}
  globals={PHONE}
/>

<Story
  name="Phone, grouped by conversation"
  args={{ theme: "dark" }}
  globals={PHONE}
  play={groupBy("By conversation")}
/>

<Story
  name="Phone, scrolled through many files"
  args={{ theme: "light", count: MANY }}
  globals={PHONE}
  play={scrollFeed}
/>

<Story name="Phone, loading" args={{ theme: "dark", fixture: "loading" }} globals={PHONE} />

<Story name="Links, dark" args={{ theme: "dark" }} parameters={filesPage("links")} />

<Story name="Links, light" args={{ theme: "light" }} parameters={filesPage("links")} />

<Story
  name="Links grouped by conversation"
  args={{ theme: "dark" }}
  parameters={filesPage("links")}
  play={groupBy("By conversation")}
/>

<Story
  name="Links grouped by person"
  args={{ theme: "light" }}
  parameters={filesPage("links")}
  play={groupBy("By person")}
/>

<Story
  name="Searching links"
  args={{ theme: "dark" }}
  parameters={filesPage("links")}
  play={searchFor("stripe")}
/>

<Story
  name="Links search with no matches"
  args={{ theme: "dark" }}
  parameters={filesPage("links")}
  play={searchFor("zebra")}
/>

<Story
  name="Links, shared several times, expanded"
  args={{ theme: "dark" }}
  parameters={filesPage("links")}
  play={expandShares}
/>

<Story
  name="3,000 links, paging down"
  exportName="ThreeThousandLinksPagingDown"
  args={{ theme: "dark", count: MANY }}
  parameters={filesPage("links")}
  play={pageThrough("data-link-row", "share-archive-")}
/>

<Story
  name="Links, empty"
  args={{ theme: "dark", fixture: "empty" }}
  parameters={filesPage("links")}
/>

<Story
  name="Links, loading"
  args={{ theme: "dark", fixture: "loading" }}
  parameters={filesPage("links")}
/>

<Story
  name="Links, error"
  args={{ theme: "dark", fixture: "error" }}
  parameters={filesPage("links")}
/>

<Story
  name="Phone, links, dark"
  args={{ theme: "dark" }}
  parameters={filesPage("links")}
  globals={PHONE}
/>

<Story
  name="Phone, links, light"
  args={{ theme: "light" }}
  parameters={filesPage("links")}
  globals={PHONE}
/>

<Story
  name="Phone, links, expanded"
  args={{ theme: "light" }}
  parameters={filesPage("links")}
  globals={PHONE}
  play={expandShares}
/>
