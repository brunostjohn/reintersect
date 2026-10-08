import type { MdxBlockProps } from "./types";
import { MdxButton, MdxPreview, MdxSuggestions } from "./MdxActions";
import { MdxChart } from "./MdxChart";
import { MdxDetails, MdxFaq } from "./MdxDetails";
import { MdxCallout, MdxCard, MdxComparison, MdxCta } from "./MdxLayout";
import { MdxFileDownload, MdxGallery, MdxImage, MdxVideo } from "./MdxMedia";
import { MdxStats } from "./MdxStats";
import { MdxSteps } from "./MdxSteps";
import { MdxTabs } from "./MdxTabs";

export const MdxBlock = ({ token, renderBlocks }: MdxBlockProps) => {
  const props = { token, renderBlocks };
  switch (token.tagName) {
    case "Chart":
      return <MdxChart {...props} />;
    case "Details":
      return <MdxDetails {...props} />;
    case "FAQ":
      return <MdxFaq {...props} />;
    case "Callout":
      return <MdxCallout {...props} />;
    case "Card":
      return <MdxCard {...props} />;
    case "CTA":
      return <MdxCta {...props} />;
    case "Comparison":
      return <MdxComparison {...props} />;
    case "Steps":
    case "Walkthrough":
      return <MdxSteps {...props} />;
    case "Stats":
      return <MdxStats {...props} />;
    case "Tabs":
      return <MdxTabs {...props} />;
    case "Suggestions":
      return <MdxSuggestions {...props} />;
    case "Button":
      return <MdxButton {...props} />;
    case "Preview":
      return <MdxPreview {...props} />;
    case "Gallery":
      return <MdxGallery {...props} />;
    case "Image":
      return <MdxImage {...props} />;
    case "Video":
      return <MdxVideo {...props} />;
    case "FileDownload":
      return <MdxFileDownload {...props} />;
    default:
      return token.tokens.length > 0 ? renderBlocks(token.tokens) : null;
  }
};
