import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import type { CompanyQueueItem, ConfidenceLevel } from '../types/research';
import { ALLOWED_INDUSTRIES } from '../data/allowedIndustries';
import type { ExternalParseOutcome } from '../utils/externalImport';

type ConfidenceFilter = 'all' | 'high' | 'review' | 'error';

interface ResultsGridProps {
  items: CompanyQueueItem[];
  isRunning: boolean;
  onRetryRow: (id: string) => void;
  onRetryAllFailed: () => void;
  onUpdateIndustry: (id: string, newIndustry: string) => void;
  onApplyExternalResults: (rawText: string) => ExternalParseOutcome;
  onClearResults: () => void;
  onLoadSample: () => void;
}

function ConfidenceLabel({ level }: { level: ConfidenceLevel }) {
  if (level === 'High') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>High</span>
      </span>
    );
  }
  if (level === 'Medium') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 whitespace-nowrap">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Medium</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-red-700 whitespace-nowrap">
      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>Low</span>
    </span>
  );
}

export function ResultsGrid({
  items,
  isRunning,
  onRetryRow,
  onRetryAllFailed,
  onUpdateIndustry,
  onApplyExternalResults,
  onClearResults,
  onLoadSample,
}: ResultsGridProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState<ConfidenceFilter>('all');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [copiedCount, setCopiedCount] = useState<number | null>(null);
  const [copiedCompanyId, setCopiedCompanyId] = useState<string | null>(null);
  const [copiedPromptId, setCopiedPromptId] = useState<string | null>(null);
  const [copiedConfidence, setCopiedConfidence] = useState<'Low' | 'Medium' | null>(null);
  const [copiedAiBatch, setCopiedAiBatch] = useState<number | null>(null);
  const [openGoogleAiTab, setOpenGoogleAiTab] = useState(false);
  const [pasteText, setPasteText] = useState('');
  const [pasteFeedback, setPasteFeedback] = useState<{
    matchedCount: number;
    unmatchedLines: string[];
  } | null>(null);

  const stats = useMemo(() => {
    let completed = 0;
    let high = 0;
    let medium = 0;
    let low = 0;
    let errors = 0;

    for (const item of items) {
      if (item.status === 'completed' && item.result) {
        completed++;
        if (item.result.confidence === 'High') high++;
        else if (item.result.confidence === 'Medium') medium++;
        else low++;
      } else if (item.status === 'error') {
        errors++;
      }
    }
    return { total: items.length, completed, high, medium, low, review: medium + low, errors };
  }, [items]);

  const pendingQuotaItems = useMemo(() => {
    if (isRunning) return [];
    const errorsFirst = items.filter((i) => i.status === 'error');
    const queuedAfter = items.filter((i) => i.status === 'queued');
    return [...errorsFirst, ...queuedAfter];
  }, [items, isRunning]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === 'high') {
        if (item.status !== 'completed' || item.result?.confidence !== 'High') return false;
      } else if (filter === 'review') {
        if (
          item.status !== 'completed' ||
          (item.result?.confidence !== 'Medium' && item.result?.confidence !== 'Low')
        ) {
          return false;
        }
      } else if (filter === 'error') {
        if (item.status !== 'error') return false;
      }

      if (!q) return true;
      const r = item.result;
      return (
        item.company.toLowerCase().includes(q) ||
        (r?.officialName ?? '').toLowerCase().includes(q) ||
        (r?.primaryIndustry ?? '').toLowerCase().includes(q)
      );
    });
  }, [items, searchQuery, filter]);

  const handleCopyCompanyName = async (id: string, name: string) => {
    if (!name) return;
    try {
      await navigator.clipboard.writeText(name);
      setCopiedCompanyId(id);
      window.setTimeout(() => {
        setCopiedCompanyId((prev) => (prev === id ? null : prev));
      }, 1500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleCopyGooglePrompt = async (id: string, companyName: string) => {
    const prompt = `What industry does this belong ${companyName}, which among these Industry (${ALLOWED_INDUSTRIES.join(', ')}).\n\nFormat your answer as a single line:\n${companyName} | EXACT_ALLOWED_INDUSTRY | CONFIDENCE (High, Medium, or Low)`;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedPromptId(id);
      window.setTimeout(() => {
        setCopiedPromptId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const buildBatchPrompt = (targetItems: CompanyQueueItem[]): string => {
    const companyLines = targetItems
      .map((it, idx) => {
        const name = it.result?.officialName || it.company;
        return it.hint ? `${idx + 1}. ${name} (${it.hint})` : `${idx + 1}. ${name}`;
      })
      .join('\n');

    return `What industry does these company belongs to:\n${companyLines}\n\nOutput format (return ONLY one line per company, no extra commentary):\nCOMPANY | EXACT_ALLOWED_INDUSTRY | CONFIDENCE\n\nRules:\n- Use ONLY an exact string from Choices (Allowed Industries) below.\n- CONFIDENCE must be High, Medium, or Low.\n\nChoices (Allowed Industries):\n${ALLOWED_INDUSTRIES.join(', ')}`;
  };

  const handleCopyConfidencePrompt = async (level: 'Low' | 'Medium') => {
    const matching = items.filter(
      (i) => i.status === 'completed' && i.result?.confidence === level,
    );
    if (matching.length === 0) return;

    const prompt = buildBatchPrompt(matching);

    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedConfidence(level);
      window.setTimeout(() => {
        setCopiedConfidence((prev) => (prev === level ? null : prev));
      }, 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleCopyPendingBatchForGoogleAi = async () => {
    const batch = pendingQuotaItems.slice(0, 8);
    if (batch.length === 0) return;

    const prompt = buildBatchPrompt(batch);

    try {
      await navigator.clipboard.writeText(prompt);
      setCopiedAiBatch(batch.length);
      window.setTimeout(() => {
        setCopiedAiBatch(null);
      }, 2500);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  const handleApplyPastedResults = () => {
    if (!pasteText.trim()) return;
    const outcome = onApplyExternalResults(pasteText);
    setPasteFeedback({
      matchedCount: outcome.matchedCount,
      unmatchedLines: outcome.unmatchedLines,
    });
    setPasteText('');
  };

  const handleCopyIndustries = async () => {
    const industries = filteredItems
      .map((item) => item.result?.primaryIndustry ?? '')
      .filter((val) => val.length > 0);

    if (industries.length === 0) return;

    try {
      await navigator.clipboard.writeText(industries.join('\n'));
      setCopiedCount(industries.length);
      window.setTimeout(() => setCopiedCount(null), 2000);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  };

  return (
    <section className="flex-1 min-w-0 space-y-4" aria-label="Classification results">
      {/* Compact Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 rounded-lg border border-slate-200 bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="px-4 py-2.5">
          <div className="text-xs text-slate-500">Total</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {stats.total}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-xs text-slate-500">Classified</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-slate-900">
            {stats.completed}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-xs text-slate-500">High Confidence</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-emerald-700">
            {stats.high}
          </div>
        </div>
        <div className="px-4 py-2.5">
          <div className="text-xs text-slate-500">Needs Review</div>
          <div className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-amber-700">
            {stats.review}
          </div>
        </div>
      </div>

      {items.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-16 text-center">
          <h3 className="text-base font-semibold text-slate-900">
            Ready to Classify Your Company List
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600 leading-relaxed">
            Paste your companies on the left or upload a CSV. Results appear in an aligned
            drag-to-copy Industry column so you can copy and paste straight into spreadsheets.
          </p>
          <div className="mt-6">
            <button
              type="button"
              onClick={onLoadSample}
              className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              Load &amp; Classify Sample List
            </button>
          </div>
        </div>
      ) : (
        <>
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[240px]">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter company or industry..."
                  className="w-full rounded-md border border-slate-200 bg-white py-1.5 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div className="flex items-center gap-1 rounded-md bg-slate-200/70 p-0.5">
                {(
                  [
                    { id: 'all', label: `All (${stats.total})` },
                    { id: 'high', label: `High (${stats.high})` },
                    { id: 'review', label: `Review (${stats.review})` },
                    { id: 'error', label: `Errors (${stats.errors})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`rounded px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      filter === tab.id
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {stats.errors > 0 && !isRunning && (
                <button
                  type="button"
                  onClick={onRetryAllFailed}
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retry Failed ({stats.errors})</span>
                </button>
              )}

              {pendingQuotaItems.length > 0 && !isRunning && (
                <div className="inline-flex items-center rounded-md border border-blue-200 bg-blue-50/70">
                  {openGoogleAiTab ? (
                    <a
                      href="https://www.google.com/search?udm=50"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void handleCopyPendingBatchForGoogleAi()}
                      title={`Copy the next ${Math.min(8, pendingQuotaItems.length)} unfinished companies and open Google Search AI Mode in a new tab`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 rounded-l-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedAiBatch !== null ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied {copiedAiBatch} &amp; Opened Google AI</span>
                        </>
                      ) : (
                        <>
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Google AI: Next {Math.min(8, pendingQuotaItems.length)} (
                            {pendingQuotaItems.length} left)
                          </span>
                        </>
                      )}
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleCopyPendingBatchForGoogleAi()}
                      title={`Copy the next ${Math.min(8, pendingQuotaItems.length)} unfinished companies with the prompt (does not open a new tab)`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 rounded-l-md whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {copiedAiBatch !== null ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied {copiedAiBatch} Prompt</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>
                            Copy Next {Math.min(8, pendingQuotaItems.length)} (
                            {pendingQuotaItems.length} left)
                          </span>
                        </>
                      )}
                    </button>
                  )}

                  <label
                    title="When checked, clicking also opens Google Search AI Mode in a new tab"
                    className="inline-flex items-center gap-1.5 border-l border-blue-200 px-2.5 py-1.5 text-[11px] font-medium text-blue-800 hover:bg-blue-100/70 rounded-r-md cursor-pointer select-none whitespace-nowrap"
                  >
                    <input
                      type="checkbox"
                      checked={openGoogleAiTab}
                      onChange={(e) => setOpenGoogleAiTab(e.target.checked)}
                      className="h-3 w-3 rounded border-blue-300 text-blue-700 focus:ring-blue-600 cursor-pointer"
                    />
                    <span>Open tab</span>
                  </label>
                </div>
              )}

              {stats.low > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyConfidencePrompt('Low')}
                  title="Copy all Low-confidence companies with the allowed industries prompt (0 API requests)"
                  className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedConfidence === 'Low' ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied Low Prompt ({stats.low})</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Low Prompt ({stats.low})</span>
                    </>
                  )}
                </button>
              )}

              {stats.medium > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyConfidencePrompt('Medium')}
                  title="Copy all Medium-confidence companies with the allowed industries prompt (0 API requests)"
                  className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedConfidence === 'Medium' ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied Medium Prompt ({stats.medium})</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Medium Prompt ({stats.medium})</span>
                    </>
                  )}
                </button>
              )}

              {stats.completed > 0 && (
                <button
                  type="button"
                  onClick={() => void handleCopyIndustries()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedCount !== null ? (
                    <>
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copied {copiedCount}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Copy Industry Column</span>
                    </>
                  )}
                </button>
              )}

              {!isRunning && (
                <button
                  type="button"
                  onClick={onClearResults}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-700 hover:border-red-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-2.5">
            <div>
              <h3 className="text-xs font-semibold text-slate-900">
                Paste External Results
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Paste lines formatted as{' '}
                <span className="font-mono text-slate-700">
                  COMPANY | INDUSTRY | CONFIDENCE
                </span>{' '}
                (confidence is optional and defaults to High). Matching companies are updated
                and cached automatically.
              </p>
            </div>

            <textarea
              rows={3}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'DOOA HAIR AND BEAUTY LIMITED | Cosmetics, Beauty Supply & Personal Care Products | High\nDR PAWPAW LIMITED | Cosmetics, Beauty Supply & Personal Care Products | High'}
              className="w-full rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs">
                {pasteFeedback && (
                  <span
                    className={
                      pasteFeedback.matchedCount > 0
                        ? 'text-emerald-700 font-medium'
                        : 'text-amber-700 font-medium'
                    }
                  >
                    Updated {pasteFeedback.matchedCount}{' '}
                    {pasteFeedback.matchedCount === 1 ? 'company' : 'companies'}
                    {pasteFeedback.unmatchedLines.length > 0
                      ? ` (${pasteFeedback.unmatchedLines.length} unmatched).`
                      : '.'}
                  </span>
                )}
              </div>

              <button
                type="button"
                disabled={!pasteText.trim() || isRunning}
                onClick={handleApplyPastedResults}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apply to List</span>
              </button>
            </div>
          </div>

          {/* Split-DOM Aligned Grid: Left (non-selectable metadata) + Right (isolated drag-to-copy Industry column) */}
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            {filteredItems.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500">
                No matching companies found for the current filter.
              </div>
            ) : (
              <div className="min-w-[660px] flex items-stretch">
                {/* Left Pane: # + Company + Confidence + Actions (select-none so dragging the Industry column never picks these up) */}
                <div className="flex-1 min-w-0 select-none">
                  <div className="h-10 flex items-center gap-3 border-b border-slate-200 bg-slate-50 px-4 text-xs font-medium text-slate-600">
                    <span className="w-8 shrink-0 font-mono">#</span>
                    <span className="flex-1 min-w-0">Company</span>
                    <span className="w-24 shrink-0">Confidence</span>
                    <span className="w-20 shrink-0 text-right">Actions</span>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {filteredItems.map((item, idx) => {
                      const r = item.result;
                      return (
                        <div
                          key={item.id}
                          className={`h-11 flex items-center gap-3 px-4 text-sm ${
                            item.status === 'researching'
                              ? 'bg-blue-50/20'
                              : item.status === 'error'
                                ? 'bg-red-50/25'
                                : ''
                          }`}
                        >
                          <span className="w-8 shrink-0 font-mono text-xs tabular-nums text-slate-400">
                            {idx + 1}
                          </span>

                          <div className="flex-1 min-w-0 flex items-center gap-1.5">
                            <div
                              className="min-w-0 truncate"
                              title={
                                r?.notes
                                  ? `${r.officialName} — ${r.notes}`
                                  : item.error || item.company
                              }
                            >
                              <span className="font-medium text-slate-900">
                                {r?.officialName || item.company}
                              </span>
                              {item.hint && (
                                <span className="ml-2 text-xs text-slate-400">{item.hint}</span>
                              )}
                            </div>
                            <button
                              type="button"
                              title={`Copy ${r?.officialName || item.company}`}
                              aria-label={`Copy company name ${r?.officialName || item.company}`}
                              onClick={() =>
                                void handleCopyCompanyName(
                                  item.id,
                                  r?.officialName || item.company,
                                )
                              }
                              className="shrink-0 rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                            >
                              {copiedCompanyId === item.id ? (
                                <Check
                                  className="h-3.5 w-3.5 text-emerald-700"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          </div>

                          <div className="w-24 shrink-0">
                            {item.status === 'queued' && (
                              <span className="text-xs text-slate-400">Queued</span>
                            )}
                            {item.status === 'researching' && (
                              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700">
                                <Loader2
                                  className="h-3 w-3 animate-spin shrink-0"
                                  aria-hidden="true"
                                />
                                <span>Working</span>
                              </span>
                            )}
                            {item.status === 'error' && (
                              <span
                                className="inline-flex items-center gap-1 text-xs font-medium text-red-700"
                                title={item.error}
                              >
                                <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Error</span>
                              </span>
                            )}
                            {item.status === 'completed' && r && (
                              <ConfidenceLabel level={r.confidence} />
                            )}
                          </div>

                          <div className="w-20 shrink-0 flex items-center justify-end gap-1">
                            {item.status === 'completed' && r && (
                              <button
                                type="button"
                                title="Edit industry"
                                aria-label={`Edit industry for ${r.officialName}`}
                                onClick={() =>
                                  setEditingId((prev) => (prev === item.id ? null : item.id))
                                }
                                className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            )}
                            {item.status === 'error' && (
                              <button
                                type="button"
                                disabled={isRunning}
                                onClick={() => onRetryRow(item.id)}
                                className="rounded border border-slate-200 bg-white px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                              >
                                Retry
                              </button>
                            )}
                            <a
                              href={`https://www.google.com/search?q=${encodeURIComponent(
                                `What industry does ${r?.officialName || item.company} belong to`,
                              )}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={() =>
                                void handleCopyGooglePrompt(
                                  item.id,
                                  r?.officialName || item.company,
                                )
                              }
                              title={
                                copiedPromptId === item.id
                                  ? 'Full 204-industry prompt copied!'
                                  : `Search Google for ${r?.officialName || item.company} & copy full industry prompt`
                              }
                              aria-label={`Search Google for ${r?.officialName || item.company}`}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-blue-700 cursor-pointer"
                            >
                              {copiedPromptId === item.id ? (
                                <Check
                                  className="h-3.5 w-3.5 text-emerald-700"
                                  aria-hidden="true"
                                />
                              ) : (
                                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Pane: Isolated contiguous Industry column for pure drag-and-copy */}
                <div className="w-[280px] sm:w-[340px] md:w-[380px] shrink-0 border-l border-slate-200 flex flex-col">
                  <div className="h-10 flex items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 text-xs font-medium text-slate-600 select-none">
                    <span>Industry (Drag Down to Copy)</span>
                    {stats.completed > 0 && (
                      <button
                        type="button"
                        onClick={() => void handleCopyIndustries()}
                        className="font-medium text-blue-700 hover:text-blue-800 whitespace-nowrap cursor-pointer"
                      >
                        {copiedCount !== null ? 'Copied' : 'Copy'}
                      </button>
                    )}
                  </div>

                  <div className="select-text divide-y divide-slate-200 bg-white">
                    {filteredItems.map((item) => {
                      const r = item.result;
                      const isEditing = editingId === item.id;

                      if (isEditing && r) {
                        return (
                          <div key={item.id} className="h-11 flex items-center px-2.5 bg-blue-50/30">
                            <select
                              autoFocus
                              aria-label={`Select industry for ${r.officialName}`}
                              value={
                                ALLOWED_INDUSTRIES.includes(r.primaryIndustry)
                                  ? r.primaryIndustry
                                  : ALLOWED_INDUSTRIES[0]
                              }
                              onChange={(e) => {
                                onUpdateIndustry(item.id, e.target.value);
                                setEditingId(null);
                              }}
                              onBlur={() => setEditingId(null)}
                              className="w-full rounded border border-blue-400 bg-white px-2 py-1 text-xs font-medium text-slate-900 focus:outline-none"
                            >
                              {ALLOWED_INDUSTRIES.map((ind) => (
                                <option key={ind} value={ind}>
                                  {ind}
                                </option>
                              ))}
                            </select>
                          </div>
                        );
                      }

                      if (item.status === 'completed' && r) {
                        return (
                          <div
                            key={item.id}
                            className="h-11 flex items-center px-3.5 text-sm font-medium text-slate-900"
                            title={r.primaryIndustry}
                          >
                            <span className="truncate">{r.primaryIndustry}</span>
                          </div>
                        );
                      }

                      if (item.status === 'error') {
                        const isQuotaErr = Boolean(
                          item.error &&
                            (item.error.toLowerCase().includes('quota') ||
                              item.error.toLowerCase().includes('rate limit')),
                        );
                        return (
                          <div
                            key={item.id}
                            className="h-11 flex items-center px-3.5 text-xs text-red-600 bg-red-50/25 select-none"
                            title={item.error}
                          >
                            <span className="truncate">
                              {isQuotaErr ? 'Quota limit reached' : item.error || 'Failed'}
                            </span>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={item.id}
                          className="h-11 flex items-center px-3.5 text-xs text-slate-400 select-none"
                        >
                          {item.status === 'researching' ? 'Classifying...' : '—'}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
