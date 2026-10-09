// i18n-ignore-file: synthetic fixture data

const words = (list: string) => list.split("|");

export const FIRST_NAMES = words(
  "Ada|Amara|Bea|Cato|Dara|Eli|Esme|Fabia|Femi|Greta|Hugo|Ines|Iris|Jonah|Kai|Lena|Luca|Mae|Mira|Nadia|Niko|Odile|Oren|Pia|Quinn|Rafa|Rosa|Sami|Suki|Theo|Uma|Vera|Wren|Xavi|Yara|Zane|Alba|Clio|Dov|Noor",
);

export const LAST_NAMES = words(
  "Abara|Bianchi|Castell|Dufresne|Eriksen|Ferraz|Gallo|Haddad|Ibarra|Jansen|Kowal|Lindqvist|Moreau|Nakamura|Okafor|Petrov|Quiroga|Rossi|Sato|Tanaka|Ueda|Varga|Weiss|Xu|Yilmaz|Zielinski|Achebe|Brennan|Costa|Dimitrov|Esposito|Fontaine",
);

export const LONG_FIRST_NAMES = words("Maximiliana|Bartholomew|Anastasiya|Konstantinos");

export const LONG_LAST_NAMES = words(
  "Featherstonehaugh-Abernathy|Wolfeschlegel-Steinhausen|Papadopoulou-Vasilakis|Montgomery-Fitzwilliam",
);

export const ORGANISATIONS = words(
  "Northwind|Halcyon|Brightline|Copperleaf|Meridian|Tidewater|Foxglove|Ironbark|Lanternfish|Bluebell|Quarry|Juniper|Saltmarsh|Kestrel|Orchard|Pinecone|Ridgeway|Silverthorn|Waypoint|Ember",
);

export const ORGANISATION_SUFFIXES = words("Labs|Group|Studio|Partners|Capital|Health");

export const NOUNS = words(
  "Billing|Ledger|Search|Onboarding|Payments|Routing|Identity|Pricing|Inventory|Analytics|Messaging|Scheduling|Checkout|Ingest|Export|Calendar|Recap|Forecast|Support|Compliance|Growth|Hiring|Mobile|Desktop|Sync|Storage|Gateway|Notifications|Audit|Reporting",
);

export const SYSTEM_SUFFIXES = words("Service|API|Pipeline|Worker|Cluster|Queue");

export const CODENAMES = words(
  "Atlas|Beacon|Cinder|Delta|Echo|Falcon|Garnet|Harbor|Indigo|Juno|Kepler|Lumen|Mosaic|Nimbus|Onyx|Polaris|Quasar|Rook|Sierra|Topaz|Umbra|Vesper|Willow|Zephyr",
);

export const PROJECT_SUFFIXES = words("Migration|Launch|Rebuild|Rollout|Pilot|Revamp");

export const PRODUCT_SUFFIXES = words("Pay|Desk|Cloud|Go|Pro|Studio");

export const PLACES = words(
  "Dublin|Lisbon|Berlin|Lagos|Nairobi|Kyoto|Oslo|Porto|Austin|Toronto|Seoul|Bogota|Krakow|Tallinn|Accra|Melbourne|Valencia|Montreal|Cork|Galway",
);

export const DOCUMENT_SUFFIXES = words("Memo|Roadmap|Spec|Playbook|Brief|Review");

export const OTHER_WORDS = words(
  "Offsite|OKRs|Retro|All hands|Launch week|Hackathon|Budget|Pricing tiers|Office move|Holiday rota|Security audit|Board meeting",
);

export const LONG_TAILS = words(
  "and the quarterly reconciliation backlog|cross-team dependency review for the second half|with the regional rollout and support handover|including the legacy importer deprecation plan",
);

export const WORKSPACES = words("Northwind|Halcyon|Brightline|Meridian");

export const RELATIONS = words(
  "works_on|works_with|owns|depends_on|part_of|uses|reports_to|located_in|decided|reviewed|mentions|maintains",
);
