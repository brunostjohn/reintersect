import type { IntegrationReferenceDetails } from "@reintersect/effect/schema/externalReferences";
import type {
  BlockUiAttribution,
  IntegrationGrantedDetails,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { m } from "@reintersect/copy/messages";
import {
  integrationKindLabel,
  integrationUpdatedAt,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { Text } from "@reintersect/ui-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { BlockUiTree } from "@/components/blocks/core/BlockUiTree";
import { BlockAttribution } from "@/components/blocks/frame/BlockAttribution";
import { useTimestamp } from "@/hooks/useTimestamp";
import { IntegrationWithheldNotice } from "./IntegrationWithheldNotice";

const GrantedCard = ({ details }: { details: IntegrationGrantedDetails }) => {
  const subtitle = details.subtitle?.trim();
  const summary = details.summary.trim();

  if (!(subtitle || summary)) return null;

  return (
    <View className="min-w-0 gap-1.5">
      {subtitle ? (
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-[18px]">
          {subtitle}
        </Text>
      ) : null}
      {summary ? (
        <Text numberOfLines={3} className="text-[13px] text-foreground/80 leading-5">
          {summary}
        </Text>
      ) : null}
    </View>
  );
};

const GrantedBody = ({
  details,
  attribution,
}: {
  details: IntegrationGrantedDetails;
  attribution: BlockUiAttribution | undefined;
}) => {
  const frame = useMemo(() => ({ attribution, bare: true, fromDevInstall: false }), [attribution]);

  return details.block ? (
    <BlockUiTree
      tree={details.block}
      standalone
      frame={frame}
      fallback={<GrantedCard details={details} />}
    />
  ) : (
    <GrantedCard details={details} />
  );
};

const UpdatedAt = ({ at }: { at: Date }) => {
  const time = useTimestamp(at);

  return (
    <>
      <Text accessibilityElementsHidden className="text-[12.5px] text-muted-foreground leading-5">
        ·
      </Text>
      <Text
        numberOfLines={1}
        className="shrink-0 text-[12.5px] text-muted-foreground leading-5 tabular-nums"
      >
        {m.common_status_updated_at({ time })}
      </Text>
    </>
  );
};

export interface IntegrationReferenceBodyProps {
  readonly details: IntegrationReferenceDetails;
  readonly attribution: BlockUiAttribution | undefined;
}

export const IntegrationReferenceBody = ({
  details,
  attribution,
}: IntegrationReferenceBodyProps) => {
  const updatedAt =
    details.access === "granted" ? integrationUpdatedAt(details.updatedAt) : undefined;

  return (
    <View className="min-w-0 gap-3">
      {details.access === "granted" ? (
        <GrantedBody details={details} attribution={attribution} />
      ) : (
        <IntegrationWithheldNotice
          access={details.access}
          noun={integrationKindLabel(details.identifier)}
          appName={attribution?.name}
        />
      )}
      <View className="min-w-0 flex-row items-center gap-1.5">
        <View className="min-w-0 shrink">
          <BlockAttribution attribution={attribution} />
        </View>
        {updatedAt ? <UpdatedAt at={updatedAt} /> : null}
      </View>
    </View>
  );
};
