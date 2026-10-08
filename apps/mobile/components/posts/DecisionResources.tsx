import type { JSONContent } from "@tiptap/core";
import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Link2 } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { useOpenAgentLink } from "@/components/agents/AgentLink";
import { DecisionStatementsSheet } from "@/components/posts/DecisionStatementsSheet";
import { decisionResourceStatements } from "@/components/posts/decisionResourceStatements";
import { PostSectionHeader } from "@/components/posts/PostSectionHeader";
import { LedgerRow, ResourceChip, ResourceGlyph } from "@/components/posts/resourceLedger";
import { captureMobileEvent } from "@/lib/analytics";
import { haptics } from "@/lib/haptics";

type Decision = NonNullable<Post["currentDecision"]>;
type DecisionResource = Decision["resources"][number];

const OPEN_ROW_LIMIT = 8;
const HTTP_URL = /^https?:\/\//iu;
const viewedCitations = new Set<string>();

const httpUrl = (url: string | null | undefined) => (url && HTTP_URL.test(url) ? url : null);

const resourceTitle = (resource: DecisionResource) => resource.resource?.title ?? resource.label;

const resourceUrl = (resource: DecisionResource) =>
  httpUrl(resource.resource?.url) ?? httpUrl(resource.url);

interface ResourceRowProps {
  resource: DecisionResource;
  onOpen: (resource: DecisionResource, url: string) => void;
  onShowStatements: (resource: DecisionResource) => void;
}

const ResourceRow = ({ resource, onOpen, onShowStatements }: ResourceRowProps) => {
  const url = resourceUrl(resource);
  const title = resourceTitle(resource);
  const cited = resource.citationCount > 0;

  return (
    <LedgerRow
      testID="decisionResourceRow"
      label={title}
      role="link"
      leading={<ResourceGlyph provider={resource.provider} />}
      onPress={url ? () => onOpen(resource, url) : undefined}
      trailing={
        cited ? (
          <Pressable
            testID="decisionResourceCitedButton"
            accessibilityRole="button"
            accessibilityLabel={m.circles_decision_resource_show_statements()}
            onPress={() => onShowStatements(resource)}
            hitSlop={{ bottom: 12, left: 6, right: 6, top: 12 }}
            className="active:opacity-70"
          >
            <ResourceChip kind="cited" label={m.circles_resource_chip_cited()} />
          </Pressable>
        ) : (
          <ResourceChip kind="link" label={m.circles_decision_resource_referenced()} />
        )
      }
      menu={
        url
          ? {
              label: m.circles_resource_actions_label({ name: title }),
              items: [
                {
                  label: m.common_actions_open(),
                  icon: "arrow-up-right",
                  onPress: () => onOpen(resource, url),
                },
              ],
            }
          : undefined
      }
    >
      <Text numberOfLines={1} className="text-[13px] text-foreground leading-5">
        {title}
      </Text>
    </LedgerRow>
  );
};

export interface DecisionResourcesProps {
  decision: Decision;
}

export const DecisionResources = ({ decision }: DecisionResourcesProps) => {
  const openLink = useOpenAgentLink();
  const [expanded, setExpanded] = useState<boolean | null>(null);
  const [selected, setSelected] = useState<DecisionResource | null>(null);
  const [statementsOpen, setStatementsOpen] = useState(false);

  const { resources } = decision;
  const total = resources.length;
  if (total === 0) return null;

  const statements = decisionResourceStatements(decision.document as JSONContent);
  const statementsFor = (resource: DecisionResource) =>
    statements.filter((statement) =>
      statement.sources.some((source) => source.ref === resource.externalRef),
    );
  const open = expanded ?? total <= OPEN_ROW_LIMIT;

  const openResource = (resource: DecisionResource, url: string) => {
    captureMobileEvent("decision_resource_clicked", {
      decision_id: decision.id,
      post_id: decision.postId,
      provider: resource.provider,
      cited: resource.citationCount > 0,
    });
    openLink(url);
  };

  const showStatements = (resource: DecisionResource) => {
    haptics.select();
    const viewKey = `${decision.id}:${resource.externalRef}`;
    if (!viewedCitations.has(viewKey)) {
      viewedCitations.add(viewKey);
      captureMobileEvent("decision_resource_citations_viewed", {
        decision_id: decision.id,
        post_id: decision.postId,
        provider: resource.provider,
        citation_count: resource.citationCount,
        statement_count: statementsFor(resource).length,
      });
    }
    setSelected(resource);
    setStatementsOpen(true);
  };

  return (
    <View testID="decisionResourcesBlock" className="mt-3">
      <PostSectionHeader
        testID="decisionResourcesToggle"
        icon={Link2}
        title={
          total > 1
            ? m.circles_resources_heading_count({ count: total })
            : m.circles_resources_heading()
        }
        open={open}
        onToggle={() => setExpanded(!open)}
      />
      {open ? (
        <View className="gap-1.5 pt-1">
          {resources.map((resource) => (
            <ResourceRow
              key={resource.externalRef}
              resource={resource}
              onOpen={openResource}
              onShowStatements={showStatements}
            />
          ))}
        </View>
      ) : null}
      <DecisionStatementsSheet
        open={statementsOpen}
        statements={selected ? statementsFor(selected) : []}
        onClose={() => setStatementsOpen(false)}
      />
    </View>
  );
};
