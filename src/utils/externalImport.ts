import { normalizeToAllowedIndustry } from '../data/allowedIndustries';
import type { CompanyQueueItem, ConfidenceLevel } from '../types/research';

export interface ExternalIndustryUpdate {
  primaryIndustry: string;
  confidence: ConfidenceLevel;
}

export interface ExternalParseOutcome {
  updatesById: Map<string, ExternalIndustryUpdate>;
  matchedCount: number;
  unmatchedLines: string[];
}

function normExact(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ');
}

function normLoose(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function stripTrailingHint(value: string): string {
  return value.replace(/\s*\([^)]*\)\s*$/, '').trim();
}

function parseConfidence(raw: string | undefined): ConfidenceLevel {
  const lower = (raw ?? '').trim().toLowerCase();
  if (lower.startsWith('low')) return 'Low';
  if (lower.startsWith('med')) return 'Medium';
  return 'High';
}

function isHeaderOrSeparatorLine(cells: string[]): boolean {
  if (cells.every((c) => /^[-:\s]+$/.test(c))) return true;
  const first = (cells[0] ?? '').trim().toLowerCase();
  const second = (cells[1] ?? '').trim().toLowerCase();
  if (
    (first === 'company' || first === 'company name') &&
    (second.includes('industry') || second.includes('allowed'))
  ) {
    return true;
  }
  return false;
}

function splitExternalLine(line: string): string[] | null {
  let cleaned = line.trim();
  if (!cleaned) return null;

  // Strip markdown bullet/numbering prefixes like "1. ", "1) ", "- ", "* "
  cleaned = cleaned.replace(/^(?:\d+[.)]\s+|[-*•]\s+)/, '').trim();
  if (!cleaned) return null;

  // Handle markdown table rows "| col1 | col2 | col3 |"
  if (cleaned.startsWith('|') && cleaned.endsWith('|')) {
    cleaned = cleaned.slice(1, -1).trim();
  }

  if (cleaned.includes('|')) {
    const parts = cleaned.split('|').map((p) => p.trim());
    if (parts.length >= 2 && !isHeaderOrSeparatorLine(parts)) {
      return parts;
    }
    return null;
  }

  if (cleaned.includes('\t')) {
    const parts = cleaned.split('\t').map((p) => p.trim());
    if (parts.length >= 2 && !isHeaderOrSeparatorLine(parts)) {
      return parts;
    }
    return null;
  }

  // Fallback for "Company — Industry" or "Company - Industry" or "Company: Industry"
  const sepMatch = cleaned.match(/^(.+?)\s+(?:—|–|-|:)\s+(.+)$/);
  if (sepMatch) {
    return [sepMatch[1].trim(), sepMatch[2].trim()];
  }

  return null;
}

function findMatchingItem(
  companyQuery: string,
  items: CompanyQueueItem[],
): CompanyQueueItem | null {
  const candidates = [companyQuery, stripTrailingHint(companyQuery)].filter(
    (v, idx, arr) => v.length > 0 && arr.indexOf(v) === idx,
  );

  for (const candidate of candidates) {
    const targetExact = normExact(candidate);
    const exactMatch = items.find(
      (it) =>
        normExact(it.company) === targetExact ||
        (it.result?.officialName && normExact(it.result.officialName) === targetExact),
    );
    if (exactMatch) return exactMatch;
  }

  for (const candidate of candidates) {
    const targetLoose = normLoose(candidate);
    if (!targetLoose) continue;
    const looseMatch = items.find(
      (it) =>
        normLoose(it.company) === targetLoose ||
        (it.result?.officialName && normLoose(it.result.officialName) === targetLoose),
    );
    if (looseMatch) return looseMatch;
  }

  const targetLoose = normLoose(stripTrailingHint(companyQuery));
  if (targetLoose.length >= 4) {
    const partialMatches = items.filter((it) => {
      const a = normLoose(it.company);
      const b = it.result?.officialName ? normLoose(it.result.officialName) : '';
      return (
        (a.length >= 4 && (a.includes(targetLoose) || targetLoose.includes(a))) ||
        (b.length >= 4 && (b.includes(targetLoose) || targetLoose.includes(b)))
      );
    });
    if (partialMatches.length === 1) {
      return partialMatches[0];
    }
  }

  return null;
}

export function parseExternalClassifications(
  rawText: string,
  items: CompanyQueueItem[],
): ExternalParseOutcome {
  const updatesById = new Map<string, ExternalIndustryUpdate>();
  const unmatchedLines: string[] = [];

  const lines = rawText.split(/\r?\n/);
  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('```')) continue;

    const parts = splitExternalLine(trimmed);
    if (!parts) {
      // Ignore plain markdown table dividers that returned null
      if (!/^\|?[-:\s|]+\|?$/.test(trimmed)) {
        unmatchedLines.push(trimmed);
      }
      continue;
    }

    const companyPart = parts[0];
    const industryPart = parts[1];
    const confidencePart = parts[2];

    if (!companyPart || !industryPart) {
      unmatchedLines.push(trimmed);
      continue;
    }

    const matchedItem = findMatchingItem(companyPart, items);
    if (!matchedItem) {
      unmatchedLines.push(trimmed);
      continue;
    }

    updatesById.set(matchedItem.id, {
      primaryIndustry: normalizeToAllowedIndustry(industryPart),
      confidence: parseConfidence(confidencePart),
    });
  }

  return {
    updatesById,
    matchedCount: updatesById.size,
    unmatchedLines,
  };
}
