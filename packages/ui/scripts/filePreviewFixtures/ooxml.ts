import { zipEntries } from "./zip.ts";

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const PACKAGE_RELS = "http://schemas.openxmlformats.org/package/2006/relationships";
const OFFICE_RELS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const CONTENT_TYPES = "http://schemas.openxmlformats.org/package/2006/content-types";
const OOXML_TYPE = "application/vnd.openxmlformats-officedocument";
const DRAWING_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const PRESENTATION_NS = "http://schemas.openxmlformats.org/presentationml/2006/main";
const WORD_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

interface Relationship {
  readonly id: string;
  readonly type: string;
  readonly target: string;
}

const relationships = (entries: ReadonlyArray<Relationship>) =>
  `${XML_HEADER}<Relationships xmlns="${PACKAGE_RELS}">${entries
    .map(
      ({ id, type, target }) =>
        `<Relationship Id="${id}" Type="${OFFICE_RELS}/${type}" Target="${target}"/>`,
    )
    .join("")}</Relationships>`;

const contentTypes = (overrides: Record<string, string>) =>
  `${XML_HEADER}<Types xmlns="${CONTENT_TYPES}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${Object.entries(
    overrides,
  )
    .map(([part, type]) => `<Override PartName="/${part}" ContentType="${OOXML_TYPE}.${type}"/>`)
    .join("")}</Types>`;

const wordParagraph = (text: string, style?: string) =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t>${text}</w:t></w:r></w:p>`;

export const buildDocx = () =>
  zipEntries({
    "[Content_Types].xml": contentTypes({
      "word/document.xml": "wordprocessingml.document.main+xml",
      "word/styles.xml": "wordprocessingml.styles+xml",
    }),
    "_rels/.rels": relationships([
      { id: "rId1", type: "officeDocument", target: "word/document.xml" },
    ]),
    "word/_rels/document.xml.rels": relationships([
      { id: "rId1", type: "styles", target: "styles.xml" },
    ]),
    "word/styles.xml": `${XML_HEADER}<w:styles xmlns:w="${WORD_NS}"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="36"/></w:rPr></w:style></w:styles>`,
    "word/document.xml": `${XML_HEADER}<w:document xmlns:w="${WORD_NS}"><w:body>${[
      wordParagraph("Reintersect sample document", "Heading1"),
      wordParagraph("This document exercises the Word preview."),
      wordParagraph("Paragraphs keep their order and their text."),
      wordParagraph("The last paragraph closes the fixture."),
    ].join("")}</w:body></w:document>`,
  });

const SLIDE_TITLES: ReadonlyArray<string> = [
  "Reintersect sample slide 1",
  "Reintersect sample slide 2",
];

const SHAPE_TREE_HEAD =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>';

const PRESENTATION_ROOT = `xmlns:a="${DRAWING_NS}" xmlns:r="${OFFICE_RELS}" xmlns:p="${PRESENTATION_NS}"`;

const COLOR_MAP =
  'bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"';

const slide = (title: string) =>
  `${XML_HEADER}<p:sld ${PRESENTATION_ROOT}><p:cSld><p:spTree>${SHAPE_TREE_HEAD}<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="457200" y="1828800"/><a:ext cx="8229600" cy="1143000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="4000"/><a:t>${title}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`;

const solidFill = (color: string) => `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`;

const THEME_COLORS: ReadonlyArray<readonly [string, string]> = [
  ["dk1", "000000"],
  ["lt1", "FFFFFF"],
  ["dk2", "1F2937"],
  ["lt2", "F3F4F6"],
  ["accent1", "4F46E5"],
  ["accent2", "22D3EE"],
  ["accent3", "10B981"],
  ["accent4", "F59E0B"],
  ["accent5", "EF4444"],
  ["accent6", "8B5CF6"],
  ["hlink", "2563EB"],
  ["folHlink", "7C3AED"],
];

const theme = () => {
  const colors = THEME_COLORS.map(
    ([name, color]) => `<a:${name}><a:srgbClr val="${color}"/></a:${name}>`,
  ).join("");
  const fonts = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>';
  const fills = solidFill("4F46E5").repeat(3);
  const lines = `<a:ln w="9525">${solidFill("000000")}</a:ln>`.repeat(3);
  const effects = "<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3);

  return `${XML_HEADER}<a:theme xmlns:a="${DRAWING_NS}" name="Sample"><a:themeElements><a:clrScheme name="Sample">${colors}</a:clrScheme><a:fontScheme name="Sample"><a:majorFont>${fonts}</a:majorFont><a:minorFont>${fonts}</a:minorFont></a:fontScheme><a:fmtScheme name="Sample"><a:fillStyleLst>${fills}</a:fillStyleLst><a:lnStyleLst>${lines}</a:lnStyleLst><a:effectStyleLst>${effects}</a:effectStyleLst><a:bgFillStyleLst>${fills}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`;
};

export const buildPptx = () =>
  zipEntries({
    "[Content_Types].xml": contentTypes({
      "ppt/presentation.xml": "presentationml.presentation.main+xml",
      "ppt/slideMasters/slideMaster1.xml": "presentationml.slideMaster+xml",
      "ppt/slideLayouts/slideLayout1.xml": "presentationml.slideLayout+xml",
      "ppt/slides/slide1.xml": "presentationml.slide+xml",
      "ppt/slides/slide2.xml": "presentationml.slide+xml",
      "ppt/theme/theme1.xml": "theme+xml",
    }),
    "_rels/.rels": relationships([
      { id: "rId1", type: "officeDocument", target: "ppt/presentation.xml" },
    ]),
    "ppt/presentation.xml": `${XML_HEADER}<p:presentation ${PRESENTATION_ROOT}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    "ppt/_rels/presentation.xml.rels": relationships([
      { id: "rId1", type: "slideMaster", target: "slideMasters/slideMaster1.xml" },
      { id: "rId2", type: "slide", target: "slides/slide1.xml" },
      { id: "rId3", type: "slide", target: "slides/slide2.xml" },
      { id: "rId4", type: "theme", target: "theme/theme1.xml" },
    ]),
    "ppt/slideMasters/slideMaster1.xml": `${XML_HEADER}<p:sldMaster ${PRESENTATION_ROOT}><p:cSld><p:spTree>${SHAPE_TREE_HEAD}</p:spTree></p:cSld><p:clrMap ${COLOR_MAP}/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": relationships([
      { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
      { id: "rId2", type: "theme", target: "../theme/theme1.xml" },
    ]),
    "ppt/slideLayouts/slideLayout1.xml": `${XML_HEADER}<p:sldLayout ${PRESENTATION_ROOT} type="blank"><p:cSld name="Blank"><p:spTree>${SHAPE_TREE_HEAD}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": relationships([
      { id: "rId1", type: "slideMaster", target: "../slideMasters/slideMaster1.xml" },
    ]),
    ...Object.fromEntries(
      SLIDE_TITLES.flatMap((title, index) => [
        [`ppt/slides/slide${index + 1}.xml`, slide(title)],
        [
          `ppt/slides/_rels/slide${index + 1}.xml.rels`,
          relationships([
            { id: "rId1", type: "slideLayout", target: "../slideLayouts/slideLayout1.xml" },
          ]),
        ],
      ]),
    ),
    "ppt/theme/theme1.xml": theme(),
  });
