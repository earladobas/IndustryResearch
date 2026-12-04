export interface SampleDataset {
  id: string;
  name: string;
  description: string;
  rawInput: string;
}

export const SAMPLE_DATASETS: SampleDataset[] = [
  {
    id: 'enterprise-tech',
    name: 'Global Tech & Cloud',
    description: '10 software, semiconductor, and fintech companies',
    rawInput: [
      'Stripe | stripe.com',
      'ASML | Netherlands',
      'Snowflake',
      'Veeva Systems',
      'Cloudflare',
      'Databricks',
      'Shopify',
      'Adyen',
      'Linear | linear.app',
      'CrowdStrike',
    ].join('\n'),
  },
  {
    id: 'industrial-energy',
    name: 'Industrial & Energy',
    description: '8 manufacturing, logistics, and energy leaders',
    rawInput: [
      'Caterpillar',
      'Maersk',
      'NextEra Energy',
      'Siemens Energy',
      'Rockwell Automation',
      'Flexport',
      'Nucor',
      'Schneider Electric',
    ].join('\n'),
  },
  {
    id: 'healthcare-biotech',
    name: 'Healthcare & Biotech',
    description: '8 pharma, medtech, and diagnostics companies',
    rawInput: [
      'Eli Lilly',
      'Moderna',
      'Intuitive Surgical',
      'Illumina',
      'Dexcom',
      'Tempus AI',
      'Teladoc Health',
      'Novo Nordisk',
    ].join('\n'),
  },
  {
    id: 'uk-agrifood',
    name: 'Agri-Food & Associations',
    description: '6 UK food, agriculture, and association entities',
    rawInput: [
      'TAKBEER POULTRY & PRODUCTS LTD',
      'THE BEE FARMERS ASSOCIATION LIMITED',
      'THE LAKES FREERANGE EGG COMPANY LTD.',
      'Cranswick plc',
      'Hilton Food Group',
      'Greencore Group',
    ].join('\n'),
  },
];
