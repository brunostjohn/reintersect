import manifest from "./manifest.json";
import binUrl from "./sample.bin?url";
import csvUrl from "./sample.csv?url";
import docxUrl from "./sample.docx?url";
import mdUrl from "./sample.md?url";
import mp3Url from "./sample.mp3?url";
import odsUrl from "./sample.ods?url";
import odtUrl from "./sample.odt?url";
import pagesUrl from "./sample.pages?url";
import pdfUrl from "./sample.pdf?url";
import pptxUrl from "./sample.pptx?url";
import tsUrl from "./sample.ts.txt?url";
import ttfUrl from "./sample.ttf?url";
import wavUrl from "./sample.wav?url";
import xlsxUrl from "./sample.xlsx?url";
import cfgUrl from "./sample-unknown-text.cfg?url";
import woff2Url from "./sample-variable.woff2?url";

export const FILE_PREVIEW_FIXTURES = {
  pdf: { url: pdfUrl, ...manifest.pdf },
  xlsx: { url: xlsxUrl, ...manifest.xlsx },
  csv: { url: csvUrl, ...manifest.csv },
  ods: { url: odsUrl, ...manifest.ods },
  odt: { url: odtUrl, ...manifest.odt },
  docx: { url: docxUrl, ...manifest.docx },
  pptx: { url: pptxUrl, ...manifest.pptx },
  pages: { url: pagesUrl, ...manifest.pages },
  wav: { url: wavUrl, ...manifest.wav },
  mp3: { url: mp3Url, ...manifest.mp3 },
  ttf: { url: ttfUrl, ...manifest.ttf },
  woff2: { url: woff2Url, ...manifest.woff2 },
  ts: { url: tsUrl, ...manifest.ts },
  md: { url: mdUrl, ...manifest.md },
  bin: { url: binUrl, ...manifest.bin },
  cfg: { url: cfgUrl, ...manifest.cfg },
};
