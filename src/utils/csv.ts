import type { CompanyQueueItem } from '../types/research';

export interface ParsedCompanyRow {
  company: string;
  hint: string;
}

export function parseCompanyInputText(raw: string): ParsedCompanyRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const seen = new Set<string>();
  const rows: ParsedCompanyRow[] = [];

  for (const line of lines) {
    let company = line;
    let hint = '';

    if (line.includes('\t')) {
      const parts = line.split('\t').map((p) => p.trim());
      company = parts[0] || '';
      hint = parts.slice(1).filter(Boolean).join(', ');
    } else if (line.includes('|')) {
      const parts = line.split('|').map((p) => p.trim());
      company = parts[0] || '';
      hint = parts.slice(1).filter(Boolean).join(', ');
    } else if (line.includes(',')) {
      const commaIdx = line.indexOf(',');
      const first = line.slice(0, commaIdx).trim();
      const rest = line.slice(commaIdx + 1).trim();
      if (/^(inc\.?|llc|ltd\.?|limited|corp\.?|co\.?|plc|gmbh|s\.a\.?|ag)\.?$/i.test(rest)) {
        company = line;
      } else {
        company = first;
        hint = rest;
      }
    }

    if (!company) continue;
    const dedupeKey = `${company.toLowerCase()}::${hint.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    rows.push({ company, hint });
  }

  return rows;
}

function parseCsvRecords(text: string): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field.trim());
        field = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(field.trim());
        records.push(row);
        row = [];
        field = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(field.trim());
        records.push(row);
        row = [];
        field = '';
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    records.push(row);
  }

  return records.filter((r) => r.some((cell) => cell.length > 0));
}

export function parseCsvFile(csvText: string): {
  rows: ParsedCompanyRow[];
  detectedColumns: string[];
} {
  const records = parseCsvRecords(csvText);
  if (records.length === 0) {
    return { rows: [], detectedColumns: [] };
  }

  const firstRow = records[0];
  const headerKeywords = [
    'company',
    'organization',
    'org',
    'name',
    'account',
    'firm',
    'business',
    'entity',
    'domain',
    'website',
    'url',
    'country',
    'location',
    'hq',
    'hint',
    'notes',
  ];

  const hasHeader = firstRow.some((cell) =>
    headerKeywords.some((kw) => cell.toLowerCase().includes(kw)),
  );

  const detectedColumns = hasHeader ? firstRow : firstRow.map((_, idx) => `Column ${idx + 1}`);
  const dataRows = hasHeader ? records.slice(1) : records;

  let companyCol = 0;
  const hintCols: number[] = [];

  if (hasHeader) {
    const companyIdx = firstRow.findIndex((col) =>
      /^(company|company_name|company name|organization|org|name|account|firm|entity|business)$/i.test(
        col.trim(),
      ),
    );
    if (companyIdx !== -1) {
      companyCol = companyIdx;
    } else {
      const partialIdx = firstRow.findIndex((col) =>
        /(company|organization|name|account|firm)/i.test(col),
      );
      if (partialIdx !== -1) companyCol = partialIdx;
    }

    firstRow.forEach((col, idx) => {
      if (idx === companyCol) return;
      if (/(domain|website|url|country|location|city|state|hq|hint|note|ticker)/i.test(col)) {
        hintCols.push(idx);
      }
    });

    if (hintCols.length === 0 && firstRow.length > 1) {
      firstRow.forEach((_, idx) => {
        if (idx !== companyCol && hintCols.length < 2) hintCols.push(idx);
      });
    }
  } else if (firstRow.length > 1) {
    for (let i = 1; i < Math.min(firstRow.length, 3); i++) {
      hintCols.push(i);
    }
  }

  const seen = new Set<string>();
  const rows: ParsedCompanyRow[] = [];

  for (const record of dataRows) {
    const company = (record[companyCol] ?? '').trim();
    if (!company) continue;
    const hintParts = hintCols.map((idx) => (record[idx] ?? '').trim()).filter(Boolean);
    const hint = hintParts.join(', ');
    const dedupeKey = `${company.toLowerCase()}::${hint.toLowerCase()}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    rows.push({ company, hint });
  }

  return { rows, detectedColumns };
}

function escapeCsvCell(value: string): string {
  const safe = value ?? '';
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportResultsToCsv(
  items: CompanyQueueItem[],
  filenamePrefix = 'sectorscope-industries',
): void {
  const headers = [
    'Input Company',
    'Official Name',
    'Industry',
    'Confidence',
    'Notes',
    'Status',
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];

  for (const item of items) {
    const r = item.result;
    const row = [
      item.company,
      r?.officialName ?? '',
      r?.primaryIndustry ?? '',
      r?.confidence ?? '',
      r?.notes ?? item.error ?? '',
      item.status,
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const dateStamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${filenamePrefix}-${dateStamp}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
