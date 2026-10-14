<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { isLikelyEmail, isLikelyPhone } from "@reintersect/effect/schema";
  import { Switch } from "@reintersect/ui";
  import AutosaveField from "$lib/components/ui/settings/parts/fields/AutosaveField.svelte";

  type ContactField = "phone" | "email" | "shareEmail";

  interface ContactChange {
    readonly phone?: string | null;
    readonly email?: string | null;
    readonly shareEmail?: boolean;
  }

  interface Props {
    phone: string | null;
    email: string | null;
    shareEmail: boolean;
    signInEmail: string;
    failed: ReadonlyArray<string>;
    onsave: (change: ContactChange) => void;
  }

  const { phone, email, shareEmail, signInEmail, failed, onsave }: Props = $props();

  const saveFailure = (field: ContactField) =>
    failed.includes(field) ? m.settings_user_profile_save_failed() : undefined;
  const validatePhone = (value: string) =>
    value.length === 0 || isLikelyPhone(value) ? undefined : m.member_profile_phone_invalid();
  const validateEmail = (value: string) =>
    isLikelyEmail(value) ? undefined : m.member_profile_email_invalid();
</script>

<div class="px-4 pt-4 pb-2 @sm:px-5" data-profile-contact-fields="">
  <AutosaveField
    id="profile-phone"
    label={m.member_profile_phone_label()}
    value={phone ?? ""}
    hint={m.member_profile_phone_hint()}
    placeholder={m.member_profile_phone_placeholder()}
    autocomplete="tel"
    failure={saveFailure("phone")}
    validate={validatePhone}
    onsave={(next) => onsave({ phone: next.length === 0 ? null : next })}
  />
</div>

<div class="border-t border-border/70">
  <div class="flex items-center gap-4 px-4 py-4 @sm:px-5">
    <label for="profile-share-email" class="min-w-0 flex-1 select-none">
      <span class="block text-sm font-medium">{m.member_profile_share_email_label()}</span>
      <span class="mt-px block text-pretty text-[13px] text-muted-foreground">
        {m.member_profile_share_email_hint()}
      </span>
      {#if failed.includes("shareEmail")}
        <span role="alert" class="mt-px block text-[13px] text-destructive">
          {m.settings_user_profile_save_failed()}
        </span>
      {/if}
    </label>
    <Switch
      id="profile-share-email"
      class="shrink-0"
      checked={shareEmail}
      onCheckedChange={(next) => onsave({ shareEmail: next })}
    />
  </div>
  {#if shareEmail}
    <div class="-mt-1 px-4 pb-2 @sm:px-5">
      <AutosaveField
        id="profile-email"
        label={m.member_profile_email_label()}
        value={email ?? signInEmail}
        hint={m.member_profile_email_hint()}
        autocomplete="email"
        failure={saveFailure("email")}
        validate={validateEmail}
        onsave={(next) => onsave({ email: next })}
      />
    </div>
  {/if}
</div>
