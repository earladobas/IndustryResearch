export const ALLOWED_INDUSTRIES: readonly string[] = [
  'Aerospace',
  'Aerospace & Defense',
  'Agricultural Chemical Manufacturing',
  'Agriculture',
  'Aircraft Manufacturing',
  'Alcoholic Beverage Wholesale',
  'Animals & Livestock',
  'Apparel',
  'Apparel & Accessories Retail',
  'Appliances',
  'Architecture and Engineering',
  'Architecture, Engineering & Design',
  'Audio and Video Equipment Manufacturing',
  'Automotive',
  'Automotive Parts',
  'Basic Chemical Manufacturing',
  'Beer, Wine, and Liquor Stores',
  'Beverage Manufacturing',
  'Boats & Submarines',
  'Broadcasting',
  'Broadcasting and Media',
  'Building and Dwelling Services',
  'Building Materials',
  'Chemical Wholesale',
  'Chemicals',
  'Chemicals & Related Products',
  'civil engineering',
  'Civil Engineering Construction',
  'Cleaning Products',
  'Clothing and Apparel Manufacturing',
  'Clothing and Apparel Stores',
  'Clothing and Apparel Wholesale',
  'Commercial Printing',
  'Commercial Real Estate Leasing',
  'Computer and Office Machine Repair and Maintenance',
  'Computer and Peripheral Equipment Manufacturing',
  'Computer Equipment & Peripherals',
  'Computer Programming',
  'Computer related services',
  'Computer System Design Services',
  'Computer, Office Equipment and Software Merchant Wholesalers',
  'Construction',
  'Construction and Hardware Materials Wholesale',
  'Construction Machinery Manufacturing',
  'Consumer Electronics & Computers Retail',
  'Consumer Electronics Repair and Maintenance',
  'Cosmetics, Beauty Supply & Personal Care Products',
  'Crop and Animal Production',
  'Crops',
  'Custom computer programming',
  'Custom Software & IT Services',
  'Defense',
  'Electrical Equipment and Appliances Manufacturing',
  'Electricity, Oil & Gas',
  'Electromedical and Control Instruments Manufacturing',
  'Electronic Equipment Repair and Maintenance',
  'Electronics',
  'Electronics and Appliances Stores',
  'Electronics Wholesale',
  'Energy',
  'Energy, Utilities & Waste',
  'Engineering',
  'Engineering Services',
  'Engineering Software',
  'Enterprise Resource Planning (ERP) Software',
  'Flowers, Gifts & Specialty Stores',
  'Food & Beverage',
  'Food & Beverages',
  'Food and Beverage',
  'Food Manufacturing',
  'Food Service',
  'Forestry',
  'Forestry and Logging',
  'Furniture',
  'Furniture Manufacturing',
  'General Automotive Repair',
  'Grocery Retail',
  'Grocery Stores',
  'Grocery Wholesale',
  'Hand, Power & Lawn-care Tools',
  'Health & Nutrition Products',
  'Health and Personal Care Wholesale',
  'Health Care',
  'Healthcare',
  'Healthcare - Wellness & Fitness',
  'Healthcare Services',
  'Healthcare Software',
  'Home Improvement & Hardware Retail',
  'Industrial Machinery & Equipment',
  'Industrial Machinery Repair and Maintenance',
  'Industrial Supply',
  'Jewelry & Watch Retail',
  'Logistics & Supply Chain',
  'Machinery',
  'Machinery and Equipment Manufacturing',
  'Machinery Wholesale',
  'Manufacturing',
  'Marine Shipping & Transportation',
  'Maritime',
  'mechanical or industrial engineering',
  'Medical & Surgical Hospitals',
  'Medical Devices & Equipment',
  'Medical Equipment and Supplies',
  'Medical Laboratories & Imaging Centers',
  'Medical Specialists',
  'Metal Products Manufacturing',
  'Metals',
  'Metals and Minerals Wholesale',
  'Metals Mining',
  'Minerals & Mining',
  'Mining',
  'Miscellaneous Wholesale',
  'Motor Vehicle and Parts Dealers',
  'Motor Vehicle Manufacturing',
  'Motor Vehicle Parts Manufacturing',
  'Motor Vehicle Rental',
  'Motor Vehicle Repair and Maintenance',
  'Motor Vehicle Wholesale',
  'Motor Vehicles',
  'Movie Theaters',
  'Multimedia & Graphic Design',
  'Multimedia, Games & Graphics Software',
  'Natural Gas Distribution',
  'Networking Software',
  'Non-Metallic Mineral Product Manufacturing',
  'Non-Metallic Minerals Mining',
  'Non-store Retail',
  'Office Products Retail & Distribution',
  'Oil & Gas Exploration & Services',
  'Organizations',
  'Paint, Coating, and Adhesive Manufacturing',
  'Paper Product Manufacturing',
  'Pet Products',
  'Petroleum and Natural Gas Extraction',
  'Petroleum Product Manufacturing',
  'Petroleum Wholesale',
  'Pharmaceutical Manufacturing',
  'Pharmaceuticals',
  'Pharmacies and Personal Care Stores',
  'Photofinishing',
  'Photographic & Optical Equipment',
  'Photographic Services',
  'Photography Studio',
  'Physicians and Health Practitioners',
  'Pipeline Transportation',
  'Plastic, Packaging & Containers',
  'Plastics & Rubber',
  'Pottery, Ceramics, and Plumbing Fixture Manufacturing',
  'Pulp & Paper',
  'Pulp & Paper Products',
  'Recreation',
  'Repair Services',
  'Research & Development',
  'Research and Development Services',
  'Residential and Commercial Building Construction',
  'Restaurants',
  'Restaurants and Bars',
  'Retail',
  'Retail -  Ecommerce',
  'Rubber and Plastic Product Manufacturing',
  'Seafood Product Preparation and Packaging',
  'Security Products & Services',
  'Security Software',
  'Semiconductor and Other Electronic Component Manufacturing',
  'Ship and Boat Building',
  'Software',
  'Specialty Construction Trade Contractors',
  'Sporting & Recreational Equipment Retail',
  'Sporting Goods',
  'Sporting Goods and Recreation Stores',
  'Sporting Goods Stores',
  'Sports Teams & Leagues',
  'Steel & Metal',
  'Storage & System Management Software',
  'Storage and Warehousing',
  'Supply Chain Management (SCM) Software',
  'Support Activities for Oil and Gas Operations',
  'Technology',
  'Telecommunication Equipment',
  'Telecommunications',
  'Telephony & Wireless',
  'Test & Measurement Equipment',
  'Textile Manufacturing',
  'Textiles & Apparel',
  'Tires & Rubber',
  'Toys & Games',
  'Train and Railroad Equipment Manufacturing',
  'Translation & Linguistic Services',
  'Transportation',
  'Transportation and Logistics',
  'Utilities',
  'Veterinary Services',
  'Vitamins, Supplements & Health Stores',
  'Waste Management',
  'Waste Treatment, Environmental Services & Recycling',
  'Watches & Jewelry',
  'Water and Sewage Services',
  'Water Treatment',
  'Weapons and Ammunition Manufacturing',
  'Wire & Cable',
  'Wired Telecommunications Carriers',
  'Wireless Telecommunications Carriers',
  'Wood Product Manufacturing',
] as const;

const EXACT_SET = new Set<string>(ALLOWED_INDUSTRIES);

const NORMALIZED_MAP = new Map<string, string>(
  ALLOWED_INDUSTRIES.map((industry) => [
    industry.trim().toLowerCase().replace(/\s+/g, ' '),
    industry,
  ]),
);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 1 && t !== 'and');
}

export function isAllowedIndustry(value: string): boolean {
  return EXACT_SET.has(value);
}

export function normalizeToAllowedIndustry(candidate: string): string {
  if (EXACT_SET.has(candidate)) {
    return candidate;
  }

  const normalized = candidate.trim().toLowerCase().replace(/\s+/g, ' ');
  const exactInsensitive = NORMALIZED_MAP.get(normalized);
  if (exactInsensitive) {
    return exactInsensitive;
  }

  // Token-overlap fallback to guarantee strict membership in ALLOWED_INDUSTRIES
  const candidateTokens = new Set(tokenize(candidate));
  let bestMatch = ALLOWED_INDUSTRIES[0];
  let bestScore = -1;

  for (const industry of ALLOWED_INDUSTRIES) {
    const industryTokens = tokenize(industry);
    let overlap = 0;
    for (const token of industryTokens) {
      if (candidateTokens.has(token)) overlap++;
    }
    const score =
      industryTokens.length > 0
        ? overlap / Math.max(candidateTokens.size, industryTokens.length)
        : 0;
    if (score > bestScore) {
      bestScore = score;
      bestMatch = industry;
    }
  }

  return bestScore > 0 ? bestMatch : 'Organizations';
}
