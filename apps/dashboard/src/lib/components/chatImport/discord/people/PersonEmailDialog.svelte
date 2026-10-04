<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { Button, Input, IsPhone, Label, ResponsiveDialog } from "@reintersect/ui";
  import { watch } from "runed";
  import { isEmailAddress } from "./discordPeople";

  interface PersonEmailTarget {
    readonly name: string;
    readonly email: string;
  }

  interface Props {
    target: PersonEmailTarget | undefined;
    onSave: (email: string) => void;
    onClose: () => void;
  }

  const { target, onSave, onClose }: Props = $props();

  const id = $props.id();
  const isPhone = new IsPhone();

  let email = $state("");
  let attempted = $state(false);
  let lastTarget = $state.raw<PersonEmailTarget>();

  const open = $derived(target !== undefined);
  const shown = $derived(target ?? lastTarget);
  const changing = $derived((shown?.email ?? "").length > 0);
  const invalid = $derived(attempted && !isEmailAddress(email));
  const title = $derived(
    changing
      ? m.chat_import_discord_people_email_change_title({ name: shown?.name ?? "" })
      : m.chat_import_discord_people_email_add_title({ name: shown?.name ?? "" }),
  );

  const focusOnOpen: Attachment<HTMLInputElement> = (input) => {
    input.focus();
  };

  watch(
    () => open,
    (opened) => {
      if (!opened || target === undefined) return;

      ({ email } = target);
      attempted = false;
      lastTarget = target;
    },
  );

  const submit = (event: SubmitEvent) => {
    event.preventDefault();
    attempted = true;
    if (!isEmailAddress(email)) return;

    onSave(email.trim());
  };

  const setOpen = (next: boolean) => {
    if (!next) onClose();
  };
</script>

<ResponsiveDialog.Root {open} onOpenChange={setOpen} drawerRepositionInputs={false}>
  <ResponsiveDialog.Content
    class="gap-0 p-0 sm:max-w-md sm:rounded-xl"
    dialogOnOpenAutoFocus={(event) => event.preventDefault()}
    dialogOnCloseAutoFocus={(event) => event.preventDefault()}
  >
    <form class="flex flex-col" novalidate onsubmit={submit}>
      <ResponsiveDialog.Header class="space-y-1.5 p-5 pb-4 text-left" dialogClass="pr-12">
        <ResponsiveDialog.Title class="text-base">{title}</ResponsiveDialog.Title>
        <ResponsiveDialog.Description class="text-pretty text-sm">
          {m.chat_import_discord_people_email_description()}
        </ResponsiveDialog.Description>
      </ResponsiveDialog.Header>

      <div class="flex flex-col gap-1.5 px-5">
        <Label for="{id}-email" class="text-[13px]">{m.common_forms_email()}</Label>
        <Input
          id="{id}-email"
          type="email"
          inputmode="email"
          autocomplete="off"
          spellcheck="false"
          bind:value={email}
          placeholder={m.chat_import_discord_people_email_placeholder()}
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${id}-error` : undefined}
          {@attach focusOnOpen}
        />
        {#if invalid}
          <p id="{id}-error" class="text-[13px] text-destructive" role="alert">
            {m.chat_import_discord_people_email_invalid()}
          </p>
        {/if}
      </div>

      <ResponsiveDialog.Footer
        class="gap-2 p-5 pt-4"
        dialogClass="items-center"
        drawerClass="pb-[max(1.25rem,env(safe-area-inset-bottom))]"
      >
        {#if !isPhone.current}
          <Button variant="ghost" onclick={onClose}>{m.common_actions_cancel()}</Button>
        {/if}
        <Button
          type="submit"
          class="min-h-11 bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80 md:min-h-10"
        >
          {changing
            ? m.chat_import_discord_people_email_save()
            : m.chat_import_discord_people_add_email()}
        </Button>
      </ResponsiveDialog.Footer>
    </form>
  </ResponsiveDialog.Content>
</ResponsiveDialog.Root>
