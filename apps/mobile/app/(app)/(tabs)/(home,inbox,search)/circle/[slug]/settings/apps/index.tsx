import type { KeyedListItem } from "@/components/lists/types";
import { m } from "@reintersect/copy/messages";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { useCircleAppStreamEditor } from "@/components/circles/settings/CircleAppStreamEditor";
import { CircleAppStreamForm } from "@/components/circles/settings/CircleAppStreamForm";
import { CircleAppStreamsList } from "@/components/circles/settings/CircleAppStreamsList";
import { CircleAppStreamUrlReveal } from "@/components/circles/settings/CircleAppStreamUrlReveal";
import {
  CIRCLE_NOT_FOUND_MESSAGE,
  useCircleSettings,
} from "@/components/circles/settings/useCircleSettings";
import { NotFoundState } from "@/components/NotFoundState";
import { SettingsList } from "@/components/settings/SettingsList";

const NO_ITEMS: ReadonlyArray<KeyedListItem> = [];

export default function CircleAppsSettingsScreen() {
  const params = useLocalSearchParams<{ slug: string; new?: string }>();
  const { slug } = params;
  const { circle, canManage, notFound } = useCircleSettings(slug);
  const editor = useCircleAppStreamEditor(slug);
  const [composing, setComposing] = useState(params.new === "1");

  const closeForm = () => {
    if (editor.editing) editor.cancelEdit();
    setComposing(false);
  };

  const saveForm = async () => {
    const saved = await editor.save();
    if (saved) setComposing(false);
  };

  if (!(circle && canManage)) {
    return (
      <SettingsList
        testID="circleAppsSettingsScreen"
        title={m.settings_circle_webhooks_title()}
        items={NO_ITEMS}
        header={notFound ? <NotFoundState message={CIRCLE_NOT_FOUND_MESSAGE} /> : null}
        renderItem={() => null}
      />
    );
  }

  return (
    <>
      <CircleAppStreamsList
        testID="circleAppsSettingsScreen"
        title={m.settings_circle_webhooks_title()}
        header={
          editor.reveal ? (
            <CircleAppStreamUrlReveal
              reveal={editor.reveal}
              onCopy={editor.copyUrl}
              onDone={editor.dismissReveal}
            />
          ) : null
        }
        slug={slug}
        teamId={circle.id}
        pending={editor.pending}
        onAdd={() => {
          editor.dismissReveal();
          setComposing(true);
        }}
        onEdit={editor.startEdit}
        onCopyUrl={editor.copyUrl}
        onRevealUrl={editor.revealUrl}
      />
      <CircleAppStreamForm
        editor={editor}
        visible={composing || editor.editing}
        onClose={closeForm}
        onSave={() => {
          void saveForm();
        }}
      />
    </>
  );
}
