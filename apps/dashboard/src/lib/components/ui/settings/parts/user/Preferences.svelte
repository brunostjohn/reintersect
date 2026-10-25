<script lang="ts">
  import type { AgentNoun, SendKey } from "$lib/preferences";
  import Monitor from "@lucide/svelte/icons/monitor";
  import Moon from "@lucide/svelte/icons/moon";
  import Sun from "@lucide/svelte/icons/sun";
  import { m } from "@reintersect/copy/messages";
  import { IsPhone } from "@reintersect/ui";
  import { userPrefersMode } from "mode-watcher";
  import PreferenceRow from "$lib/components/ui/settings/parts/user/PreferenceRow.svelte";
  import VoiceRecognitionSetting from "$lib/components/ui/settings/parts/user/VoiceRecognitionSetting.svelte";
  import { cmdOrCtrl, useFeatureFlag } from "$lib/hooks";
  import { useAgentNoun, useSendKeyPreferences } from "$lib/preferences";

  const sendKeys = useSendKeyPreferences();
  const agentNoun = useAgentNoun();
  const agentsFlag = useFeatureFlag(
    () => "agents",
    () => ({ inDevValue: true, fallbackValue: false }),
  );
  const isPhone = new IsPhone();

  const SEND_KEY_OPTIONS: readonly { value: SendKey; label: string }[] = [
    { value: "enter", label: m.common_labels_enter_key() },
    {
      value: "mod-enter",
      label: m.common_labels_modifier_enter_key({ modifier: cmdOrCtrl }),
    },
  ];

  const AGENT_NOUN_OPTIONS: readonly { value: AgentNoun; label: string }[] = [
    { value: "agent", label: m.settings_user_preferences_noun_agents() },
    { value: "clanker", label: m.settings_user_preferences_noun_clankers() },
    { value: "meeseeks", label: m.settings_user_preferences_noun_meeseeks() },
  ];

  const THEME_OPTIONS = [
    { value: "light", label: m.settings_user_preferences_theme_light(), icon: Sun },
    { value: "dark", label: m.settings_user_preferences_theme_dark(), icon: Moon },
    { value: "system", label: m.settings_user_preferences_theme_system(), icon: Monitor },
  ] as const;
</script>

<div class="mx-auto w-full max-w-[704px] px-4 pb-24 pt-6 sm:px-10 lg:pt-11">
  <header class="mb-8 min-w-0">
    <h1 class="text-xl font-semibold tracking-[-0.02em]">{m.settings_user_nav_preferences()}</h1>
    <p class="mt-1.5 text-[13px] text-muted-foreground sm:text-[13.5px]">
      {m.settings_user_preferences_description()}
    </p>
  </header>

  {#if !isPhone.current}
    <section class="mb-10" aria-label={m.settings_user_preferences_keyboard()}>
      <h2 class="mb-3 text-[15px] font-medium">{m.settings_user_preferences_keyboard()}</h2>
      <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
        <PreferenceRow
          label={m.settings_user_preferences_send_messages_label()}
          description={m.settings_user_preferences_send_messages_description()}
          options={SEND_KEY_OPTIONS}
          value={sendKeys.messages}
          onChange={(sendKey) => sendKeys.set("messages", sendKey)}
        />
        <div class="border-t border-border/70"></div>
        <PreferenceRow
          label={m.settings_user_preferences_send_replies_label()}
          description={m.settings_user_preferences_send_replies_description()}
          options={SEND_KEY_OPTIONS}
          value={sendKeys.replies}
          onChange={(sendKey) => sendKeys.set("replies", sendKey)}
        />
      </div>
    </section>
  {/if}

  <section aria-label={m.settings_user_preferences_appearance()}>
    <h2 class="mb-3 text-[15px] font-medium">{m.settings_user_preferences_appearance()}</h2>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      <PreferenceRow
        label={m.settings_user_preferences_theme_label()}
        description={m.settings_user_preferences_theme_description()}
        options={THEME_OPTIONS}
        value={userPrefersMode.current}
        onChange={(mode) => {
          userPrefersMode.current = mode;
        }}
      />
      {#if agentsFlag.flagValue}
        <div class="border-t border-border/70"></div>
        <PreferenceRow
          label={m.settings_user_preferences_terminology_label()}
          description={m.settings_user_preferences_terminology_description()}
          options={AGENT_NOUN_OPTIONS}
          value={agentNoun.current}
          onChange={(noun) => agentNoun.set(noun)}
        />
      {/if}
    </div>
  </section>

  <VoiceRecognitionSetting class="mt-10" />
</div>
