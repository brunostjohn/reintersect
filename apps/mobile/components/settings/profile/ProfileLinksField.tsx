import type { LinkDraft } from "./profileLinksDraft";
import { m } from "@reintersect/copy/messages";
import { MEMBER_PROFILE_LINKS_MAX } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Plus, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { TextField } from "@/components/native/TextField";
import { ProfileLinkGlyph } from "@/components/profileCard/ProfileLinkGlyph";
import { useTheme } from "@/hooks/useTheme";
import { checkLinkDrafts, linkDraftKind, linksKey, toLinkDrafts } from "./profileLinksDraft";

const SAVE_DEBOUNCE_MS = 500;

export interface ProfileLinksFieldProps {
  links: ReadonlyArray<string>;
  failure?: string;
  onSave: (links: ReadonlyArray<string>) => void;
}

export const ProfileLinksField = ({ links, failure, onSave }: ProfileLinksFieldProps) => {
  const theme = useTheme();
  const valueKey = linksKey(links);
  const [drafts, setDrafts] = useState(() => toLinkDrafts({ links, serial: 0 }));
  const [serial, setSerial] = useState(links.length);
  const [seen, setSeen] = useState(valueKey);
  const [saved, setSaved] = useState(valueKey);
  const [focused, setFocused] = useState(false);
  const [pending, setPending] = useState(false);
  const [invalidIds, setInvalidIds] = useState<ReadonlyArray<string>>([]);
  const [addedId, setAddedId] = useState<string | null>(null);
  const full = drafts.length >= MEMBER_PROFILE_LINKS_MAX;

  if (valueKey !== seen) {
    setSeen(valueKey);
    setSaved(valueKey);
    if (!focused) {
      setDrafts(toLinkDrafts({ links, serial }));
      setSerial(serial + links.length);
    }
  }

  const save = (current: ReadonlyArray<LinkDraft>) => {
    setPending(false);
    const checked = checkLinkDrafts(current);

    setInvalidIds(checked.invalidIds);
    if (checked.invalidIds.length > 0 || linksKey(checked.links) === saved) return;

    setSaved(linksKey(checked.links));
    onSave(checked.links);
  };

  useEffect(() => {
    if (!pending) return undefined;

    const timer = setTimeout(() => save(drafts), SAVE_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  });

  const change = (id: string, value: string) => {
    setDrafts(Array.map(drafts, (draft) => (draft.id === id ? { id, value } : draft)));
    setInvalidIds(Array.filter(invalidIds, (invalidId) => invalidId !== id));
    setPending(true);
  };

  const add = () => {
    const id = `link-${serial}`;

    setSerial(serial + 1);
    setAddedId(id);
    setDrafts([...drafts, { id, value: "" }]);
  };

  const remove = (id: string) => {
    const next = Array.filter(drafts, (draft) => draft.id !== id);

    setDrafts(next);
    save(next);
  };

  return (
    <View className="min-w-0 px-4 pt-4 pb-2">
      <Text className="font-medium text-sm">{m.member_profile_links_label()}</Text>
      <Text className="mt-px text-[13px] text-muted-foreground leading-[18px]">
        {m.member_profile_links_hint({ max: MEMBER_PROFILE_LINKS_MAX })}
      </Text>
      {drafts.length > 0 ? (
        <View className="mt-2.5 gap-2">
          {drafts.map((draft, index) => {
            const invalid = Array.contains(invalidIds, draft.id);

            return (
              <View key={draft.id} className="min-w-0">
                <View className="min-w-0 flex-row items-center gap-2">
                  <View className="size-4 shrink-0 items-center justify-center">
                    <ProfileLinkGlyph
                      kind={linkDraftKind(draft.value)}
                      color={theme.mutedForeground}
                    />
                  </View>
                  <TextField
                    value={draft.value}
                    onChangeText={(value) => change(draft.id, value)}
                    onFocus={() => setFocused(true)}
                    onBlur={() => {
                      setFocused(false);
                      save(drafts);
                    }}
                    autoFocus={draft.id === addedId}
                    placeholder={m.member_profile_links_placeholder()}
                    accessibilityLabel={m.member_profile_links_item_label({ position: index + 1 })}
                    accessibilityHint={invalid ? m.member_profile_links_invalid() : undefined}
                    invalid={invalid}
                    keyboardType="url"
                    textContentType="URL"
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="done"
                    containerClassName="min-w-0 flex-1"
                  />
                  <Pressable
                    onPress={() => remove(draft.id)}
                    accessibilityRole="button"
                    accessibilityLabel={m.member_profile_links_remove({ position: index + 1 })}
                    className="size-8 shrink-0 items-center justify-center rounded-full active:bg-muted"
                  >
                    <Icon icon={X} size={16} tone="secondary" />
                  </Pressable>
                </View>
                {invalid ? (
                  <Text
                    accessibilityLiveRegion="polite"
                    className="pt-1 pl-6 text-[13px] text-destructive leading-5"
                  >
                    {m.member_profile_links_invalid()}
                  </Text>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : null}
      <View className="mt-2 min-h-8 flex-row items-center justify-between gap-3">
        {full ? (
          <Text className="text-[13px] text-muted-foreground leading-5">
            {m.member_profile_links_full({ max: MEMBER_PROFILE_LINKS_MAX })}
          </Text>
        ) : (
          <Pressable
            onPress={add}
            accessibilityRole="button"
            className="-ml-2 h-8 flex-row items-center gap-1.5 rounded-md px-2 active:bg-muted"
          >
            <Icon icon={Plus} size={14} tone="secondary" />
            <Text className="font-medium text-[13px] text-muted-foreground">
              {m.member_profile_links_add()}
            </Text>
          </Pressable>
        )}
        {failure ? (
          <Text
            accessibilityLiveRegion="polite"
            className="shrink text-right text-[13px] text-destructive leading-5"
          >
            {failure}
          </Text>
        ) : null}
      </View>
    </View>
  );
};
