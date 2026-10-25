import type { CopyText } from "$lib/copy/types";
import type { IntegrationsCatalog, IntegrationToolkit } from "$lib/integrations/types";
import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
import { isIntegrationGroupId } from "$lib/integrations/search";
import { DEVELOPERS_HREF } from "$lib/links";
import { INTEGRATIONS_PAGE, segmentMarkdown } from "$lib/seo";
import { CLOSE_BLOCKS, FOOTER_BLOCKS, joinBlocks, linkList } from "./blocks";

interface FeatureCopy {
  name: string;
  body: CopyText;
}

const featureBlocks = (features: readonly FeatureCopy[]) =>
  features.flatMap((feature) => [
    `### ${feature.name}`,
    segmentMarkdown(feature.body, INTEGRATIONS_PAGE.path),
  ]);

const toolkitGroupBlocks = (toolkits: readonly IntegrationToolkit[]) =>
  Object.keys(INTEGRATIONS_COPY.groups)
    .filter(isIntegrationGroupId)
    .flatMap((id) => {
      const names = toolkits
        .filter((toolkit) => toolkit.groups[0] === id)
        .map((toolkit) => `- ${toolkit.name}`);

      return names.length === 0 ? [] : [`### ${INTEGRATIONS_COPY.groups[id]}`, names.join("\n")];
    });

export const renderIntegrationsMarkdown = (catalog: IntegrationsCatalog) =>
  joinBlocks([
    `# ${INTEGRATIONS_PAGE.title}`,
    INTEGRATIONS_COPY.line(catalog.countLabel),
    `## ${INTEGRATIONS_COPY.historyHeading}`,
    INTEGRATIONS_COPY.historyLine,
    ...featureBlocks(INTEGRATIONS_COPY.history),
    `## ${INTEGRATIONS_COPY.builtInHeading}`,
    INTEGRATIONS_COPY.builtInLine,
    ...featureBlocks(INTEGRATIONS_COPY.builtIn),
    `## ${INTEGRATIONS_COPY.buildHeading}`,
    INTEGRATIONS_COPY.build,
    `\`\`\`sh\n${INTEGRATIONS_COPY.buildCommand}\n\`\`\``,
    linkList([{ text: INTEGRATIONS_COPY.docsLink, href: DEVELOPERS_HREF }]),
    `## ${INTEGRATIONS_COPY.catalogHeading(catalog.countLabel)}`,
    INTEGRATIONS_COPY.catalogLine,
    ...toolkitGroupBlocks(catalog.toolkits),
    ...CLOSE_BLOCKS,
    ...FOOTER_BLOCKS,
  ]);
