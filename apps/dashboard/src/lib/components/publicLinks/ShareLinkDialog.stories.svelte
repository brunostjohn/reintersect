<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { Button, Switch } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import ShareLinkDialog, { type ShareLinkDialogCopy } from "./ShareLinkDialog.svelte";

  const COPY: ShareLinkDialogCopy = {
    title: m.public_links_dialog_title_post(),
    description: m.public_links_dialog_description(),
    offTitle: m.public_links_dialog_off_title(),
    offHint: m.public_links_dialog_off_hint(),
    onTitle: m.public_links_dialog_on_title(),
    onHint: m.public_links_dialog_on_hint_post_replies(),
    linkLabel: m.public_links_dialog_link_label(),
    create: m.public_links_dialog_create(),
    creating: m.public_links_dialog_creating(),
    stop: m.public_links_dialog_stop(),
    updating: m.public_links_dialog_updating(),
  };

  const LINK = "https://shared.reintersect.com/post/q3Vd8mP0bXz7Lk2Nw9TfYc4Rj6Hs1Ga5Ue0Oi8Ky2Ep";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const noop = () => undefined;

  const neverSettles = () => new Promise<void>(() => undefined);

  const blocked = () => Promise.reject(new Error("Clipboard blocked"));

  const clickCopy = async () =>
    userEvent.click(
      await within(document.body).findByRole("button", { name: m.common_actions_copy() }),
    );

  const { Story } = defineMeta({
    title: "Dashboard/Public links/Share link dialog",
    component: ShareLinkDialog,
    parameters: { layout: "fullscreen" },
    args: {
      open: true,
      link: null,
      pending: null,
      copy: COPY,
      onCreate: noop,
      onStop: noop,
      onCopy: noop,
    },
  });
</script>

{#snippet withRows(props: ComponentProps<typeof ShareLinkDialog>)}
  <ShareLinkDialog {...props}>
    <div class="flex items-center gap-4">
      <div class="flex min-w-0 flex-1 flex-col gap-0.5">
        <p class="text-sm font-medium leading-5">{m.public_links_dialog_replies_label()}</p>
        <p class="text-[13px] leading-snug text-muted-foreground">
          {m.public_links_dialog_replies_hint()}
        </p>
      </div>
      <Switch checked aria-label={m.public_links_dialog_replies_label()} />
    </div>
    {#if props.link}
      <div class="flex items-center gap-3 border-t border-border pt-4">
        <p class="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground">
          {m.public_links_dialog_as_of({ time: "Oct 7 at 3:04 PM" })}
        </p>
        <Button variant="outline" class="h-8 shrink-0 px-3"
          >{m.public_links_dialog_update()}</Button
        >
      </div>
    {/if}
  </ShareLinkDialog>
{/snippet}

<Story name="Off" />

<Story name="Off, cannot create" args={{ canCreate: false }} />

<Story name="Creating" args={{ pending: "create" }} />

<Story name="On" args={{ link: LINK }} />

<Story name="On, cannot stop" args={{ link: LINK, canStop: false }} />

<Story name="Copying" args={{ link: LINK, onCopy: neverSettles }} play={clickCopy} />

<Story name="Copied" args={{ link: LINK }} play={clickCopy} />

<Story name="Copy failed" args={{ link: LINK, onCopy: blocked }} play={clickCopy} />

<Story name="Updating" args={{ link: LINK, pending: "update" }} template={withRows} />

<Story name="Loading" args={{ loading: true }} />

<Story name="Off with rows" template={withRows} />

<Story name="On with rows" args={{ link: LINK }} template={withRows} />

<Story name="Phone off" globals={PHONE} />

<Story name="Phone loading" globals={PHONE} args={{ loading: true }} />

<Story name="Phone off with rows" globals={PHONE} template={withRows} />

<Story name="Phone on with rows" globals={PHONE} args={{ link: LINK }} template={withRows} />

<Story name="Phone copied" globals={PHONE} args={{ link: LINK }} play={clickCopy} />

<Story
  name="Phone updating"
  globals={PHONE}
  args={{ link: LINK, pending: "update" }}
  template={withRows}
/>
