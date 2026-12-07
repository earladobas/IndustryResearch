import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { TopBar, type WorkspaceView } from './components/TopBar';
import { InputPanel } from './components/InputPanel';
import { ResultsGrid } from './components/ResultsGrid';
import { AllowedIndustriesView } from './components/AllowedIndustriesView';
import { BatchHistoryView } from './components/BatchHistoryView';
import { SAMPLE_DATASETS } from './data/samples';
import type {
  BatchHistoryEntry,
  CompanyClassification,
  CompanyQueueItem,
  ResearchMode,
} from './types/research';
import { exportResultsToCsv, parseCompanyInputText } from './utils/csv';
import {
  parseExternalClassifications,
  type ExternalParseOutcome,
} from './utils/externalImport';

const HISTORY_STORAGE_KEY = 'sectorscope_batch_history_v1';
const RESULT_CACHE_STORAGE_KEY = 'earls_industry_cache_v1';
const REQUEST_COUNTER_STORAGE_KEY = 'earls_request_counter_v1';
const FAST_BATCH_CHUNK_SIZE = 8;
const MAX_CACHED_COMPANIES = 2000;

function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadRequestsToday(): number {
  try {
    const raw = localStorage.getItem(REQUEST_COUNTER_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { date?: unknown; count?: unknown };
    if (parsed?.date === getTodayDateKey() && typeof parsed.count === 'number' && parsed.count >= 0) {
      return parsed.count;
    }
    return 0;
  } catch {
    return 0;
  }
}

function saveRequestsToday(count: number): void {
  try {
    localStorage.setItem(
      REQUEST_COUNTER_STORAGE_KEY,
      JSON.stringify({ date: getTodayDateKey(), count }),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function makeCacheKey(company: string, hint: string): string {
  return `${company.trim().toLowerCase()}::${hint.trim().toLowerCase()}`;
}

function loadResultCache(): Record<string, CompanyClassification> {
  try {
    const raw = localStorage.getItem(RESULT_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, CompanyClassification>) : {};
  } catch {
    return {};
  }
}

function saveResultCache(cache: Record<string, CompanyClassification>): void {
  try {
    const entries = Object.entries(cache);
    const trimmed =
      entries.length > MAX_CACHED_COMPANIES
        ? Object.fromEntries(entries.slice(entries.length - MAX_CACHED_COMPANIES))
        : cache;
    localStorage.setItem(RESULT_CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

async function safeParseJson(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function loadHistory(): BatchHistoryEntry[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('workbench');
  const [rawInput, setRawInput] = useState<string>(SAMPLE_DATASETS[0].rawInput);

  const [items, setItems] = useState<CompanyQueueItem[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [history, setHistory] = useState<BatchHistoryEntry[]>(() => loadHistory());
  const [requestsToday, setRequestsToday] = useState<number>(() => loadRequestsToday());

  const abortControllerRef = useRef<AbortController | null>(null);
  const isStoppingRef = useRef(false);

  const incrementRequestCounter = useCallback(() => {
    setRequestsToday((prev) => {
      const base = loadRequestsToday();
      const next = Math.max(prev, base) + 1;
      saveRequestsToday(next);
      return next;
    });
  }, []);

  const handleResetRequests = useCallback(() => {
    saveRequestsToday(0);
    setRequestsToday(0);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history.slice(0, 20)));
    } catch {
      // Ignore storage quota errors
    }
  }, [history]);

  const completedCount = useMemo(
    () => items.filter((i) => i.status === 'completed' && i.result).length,
    [items],
  );

  const progressCurrent = useMemo(
    () => items.filter((i) => i.status === 'completed' || i.status === 'error').length,
    [items],
  );

  const saveBatchToHistory = useCallback(
    (finalItems: CompanyQueueItem[], runMode: ResearchMode) => {
      const done = finalItems.filter((i) => i.status === 'completed');
      if (done.length === 0) return;
      const entry: BatchHistoryEntry = {
        id: `batch-${Date.now()}`,
        name:
          finalItems.length === 1
            ? finalItems[0].company
            : `${finalItems[0].company} + ${finalItems.length - 1} others`,
        createdAt: new Date().toISOString(),
        mode: runMode,
        items: finalItems,
      };
      setHistory((prev) => [entry, ...prev].slice(0, 20));
    },
    [],
  );

  const researchSingleEntity = async (
    item: CompanyQueueItem,
    runMode: ResearchMode,
    signal: AbortSignal,
  ): Promise<CompanyQueueItem> => {
    try {
      incrementRequestCounter();
      const res = await fetch('/api/research-company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          company: item.company,
          hint: item.hint,
          mode: runMode,
        }),
        signal,
      });

      const data = await safeParseJson(res);
      if (!res.ok || !data) {
        const errMsg =
          typeof data?.error === 'string'
            ? data.error
            : `Request failed (${res.status})`;
        return {
          ...item,
          status: 'error',
          error: errMsg,
        };
      }

      return {
        ...item,
        status: 'completed',
        error: undefined,
        result: data as unknown as CompanyClassification,
      };
    } catch (err) {
      if (signal.aborted) {
        return { ...item, status: 'queued' };
      }
      return {
        ...item,
        status: 'error',
        error: err instanceof Error ? err.message : 'Network error during classification',
      };
    }
  };

  const researchBatchChunk = async (
    chunkItems: CompanyQueueItem[],
    runMode: ResearchMode,
    signal: AbortSignal,
  ): Promise<{
    updatedItems: CompanyQueueItem[];
    fatalError: string | null;
  }> => {
    try {
      incrementRequestCounter();
      const res = await fetch('/api/research-batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          companies: chunkItems.map((it) => ({
            company: it.company,
            hint: it.hint,
          })),
          mode: runMode,
        }),
        signal,
      });

      const data = await safeParseJson(res);
      if (!res.ok) {
        const msg =
          typeof data?.error === 'string'
            ? data.error
            : res.status === 504
              ? 'Serverless timeout reached. Try retrying failed rows.'
              : `Request failed (${res.status})`;
        const isFatal =
          res.status === 403 ||
          res.status === 429 ||
          msg.includes('API key') ||
          msg.includes('Secrets') ||
          msg.includes('GEMINI_API_KEY') ||
          msg.toLowerCase().includes('quota');
        return {
          updatedItems: chunkItems.map((it) => ({
            ...it,
            status: 'error',
            error: msg,
          })),
          fatalError: isFatal ? msg : null,
        };
      }

      const resultsArray = Array.isArray(data?.results) ? data.results : [];
      const updatedItems = chunkItems.map((it, idx) => {
        const match = resultsArray[idx];
        if (match?.classification) {
          return {
            ...it,
            status: 'completed' as const,
            error: undefined,
            result: match.classification as CompanyClassification,
          };
        }
        return {
          ...it,
          status: 'error' as const,
          error: match?.error || 'Classification unavailable for this entity.',
        };
      });

      return { updatedItems, fatalError: null };
    } catch (err) {
      if (signal.aborted) {
        return {
          updatedItems: chunkItems.map((it) => ({ ...it, status: 'queued' })),
          fatalError: null,
        };
      }
      const msg = err instanceof Error ? err.message : 'Network error during classification';
      return {
        updatedItems: chunkItems.map((it) => ({
          ...it,
          status: 'error',
          error: msg,
        })),
        fatalError: null,
      };
    }
  };

  const runQueue = async (
    initialItems: CompanyQueueItem[],
    targetIds: Set<string>,
    runMode: ResearchMode,
    saveToHistoryOnComplete: boolean,
  ) => {
    if (targetIds.size === 0) {
      setItems(initialItems);
      if (saveToHistoryOnComplete) {
        saveBatchToHistory(initialItems, runMode);
      }
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    isStoppingRef.current = false;
    setIsRunning(true);
    setBatchError(null);

    let workingItems = initialItems.map((item) =>
      targetIds.has(item.id) ? { ...item, status: 'queued' as const, error: undefined } : item,
    );
    setItems(workingItems);

    const queueIndices = workingItems
      .map((item, idx) => (targetIds.has(item.id) ? idx : -1))
      .filter((idx) => idx !== -1);

    const chunkSize = queueIndices.length === 1 ? 1 : FAST_BATCH_CHUNK_SIZE;

    for (let offset = 0; offset < queueIndices.length; offset += chunkSize) {
      if (isStoppingRef.current || controller.signal.aborted) break;

      const sliceIndices = queueIndices.slice(offset, offset + chunkSize);
      const sliceSet = new Set(sliceIndices);
      const chunkItems = sliceIndices.map((idx) => workingItems[idx]);

      workingItems = workingItems.map((it, i) =>
        sliceSet.has(i) ? { ...it, status: 'researching' } : it,
      );
      setItems(workingItems);

      if (chunkItems.length > 1) {
        const { updatedItems, fatalError } = await researchBatchChunk(
          chunkItems,
          runMode,
          controller.signal,
        );

        const byId = new Map(updatedItems.map((u) => [u.id, u]));
        workingItems = workingItems.map((it) => byId.get(it.id) ?? it);
        setItems(workingItems);

        const cache = loadResultCache();
        for (const u of updatedItems) {
          if (u.status === 'completed' && u.result) {
            cache[makeCacheKey(u.company, u.hint)] = u.result;
          }
        }
        saveResultCache(cache);

        if (fatalError) {
          setBatchError(fatalError);
          controller.abort();
          isStoppingRef.current = true;
          break;
        }
      } else {
        const target = chunkItems[0];
        const idx = sliceIndices[0];
        const updated = await researchSingleEntity(target, runMode, controller.signal);

        workingItems = workingItems.map((it, i) => (i === idx ? updated : it));
        setItems(workingItems);

        if (updated.status === 'completed' && updated.result) {
          const cache = loadResultCache();
          cache[makeCacheKey(updated.company, updated.hint)] = updated.result;
          saveResultCache(cache);
        }

        if (
          updated.status === 'error' &&
          updated.error &&
          (updated.error.includes('API key') ||
            updated.error.includes('Secrets') ||
            updated.error.toLowerCase().includes('quota'))
        ) {
          setBatchError(updated.error);
          controller.abort();
          isStoppingRef.current = true;
          break;
        }
      }

      if (offset + chunkSize < queueIndices.length && !isStoppingRef.current) {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }

    setIsRunning(false);
    abortControllerRef.current = null;

    if (saveToHistoryOnComplete && !isStoppingRef.current) {
      saveBatchToHistory(workingItems, runMode);
    }
  };

  const stageWithCache = (parsed: Array<{ company: string; hint: string }>) => {
    const cache = loadResultCache();
    const staged: CompanyQueueItem[] = parsed.map((row, index) => {
      const cached = cache[makeCacheKey(row.company, row.hint)];
      if (cached) {
        return {
          id: `row-${Date.now()}-${index}`,
          company: row.company,
          hint: row.hint,
          status: 'completed',
          result: cached,
        };
      }
      return {
        id: `row-${Date.now()}-${index}`,
        company: row.company,
        hint: row.hint,
        status: 'queued',
      };
    });
    const uncachedIds = new Set(staged.filter((i) => i.status === 'queued').map((i) => i.id));
    return { staged, uncachedIds };
  };

  const handleStartResearch = () => {
    const parsed = parseCompanyInputText(rawInput);
    if (parsed.length === 0) return;

    const { staged, uncachedIds } = stageWithCache(parsed);
    setActiveView('workbench');
    void runQueue(staged, uncachedIds, 'fast', true);
  };

  const handleStopResearch = () => {
    isStoppingRef.current = true;
    abortControllerRef.current?.abort();
    setIsRunning(false);
  };

  const handleRetryRow = (id: string) => {
    if (isRunning) return;
    void runQueue(items, new Set([id]), 'fast', false);
  };

  const handleRetryAllFailed = () => {
    if (isRunning) return;
    const failedIds = new Set(items.filter((i) => i.status === 'error').map((i) => i.id));
    if (failedIds.size === 0) return;
    void runQueue(items, failedIds, 'fast', false);
  };

  const handleUpdateIndustry = (id: string, newIndustry: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== id || !it.result) return it;
        const updatedResult: CompanyClassification = {
          ...it.result,
          primaryIndustry: newIndustry,
          manuallyEdited: true,
        };
        const cache = loadResultCache();
        cache[makeCacheKey(it.company, it.hint)] = updatedResult;
        saveResultCache(cache);
        return {
          ...it,
          result: updatedResult,
        };
      }),
    );
  };

  const handleApplyExternalResults = (rawText: string): ExternalParseOutcome => {
    const outcome = parseExternalClassifications(rawText, items);
    if (outcome.matchedCount === 0) {
      return outcome;
    }

    const nowIso = new Date().toISOString();
    const cache = loadResultCache();

    setItems((prev) =>
      prev.map((it) => {
        const update = outcome.updatesById.get(it.id);
        if (!update) return it;
        const updatedResult: CompanyClassification = {
          inputQuery: it.company,
          officialName: it.result?.officialName || it.company,
          primaryIndustry: update.primaryIndustry,
          confidence: update.confidence,
          notes: it.result?.notes || 'Updated from pasted external classification.',
          researchedAt: nowIso,
          manuallyEdited: true,
        };
        cache[makeCacheKey(it.company, it.hint)] = updatedResult;
        return {
          ...it,
          status: 'completed',
          error: undefined,
          result: updatedResult,
        };
      }),
    );

    saveResultCache(cache);
    return outcome;
  };

  const handleClearResults = () => {
    if (isRunning) return;
    setItems([]);
    setBatchError(null);
  };

  const handleLoadSample = () => {
    const sample = SAMPLE_DATASETS[0].rawInput;
    setRawInput(sample);
    const parsed = parseCompanyInputText(sample);
    const { staged, uncachedIds } = stageWithCache(parsed);
    void runQueue(staged, uncachedIds, 'fast', true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeView={activeView}
        onSelectView={setActiveView}
        completedCount={completedCount}
        requestsToday={requestsToday}
        onResetRequests={handleResetRequests}
        onExportCsv={() => exportResultsToCsv(items)}
      />

      {batchError && (
        <div
          role="alert"
          className="border-b border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 sm:px-6"
        >
          <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4">
            <span>{batchError}</span>
            <button
              type="button"
              onClick={() => setBatchError(null)}
              className="font-medium underline hover:text-red-950 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <main className="flex-1">
        {activeView === 'workbench' && (
          <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6">
            <div className="mb-5">
              <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
                Company Industry Classifier
              </h1>
              <p className="mt-1 text-sm text-slate-600">
                Classify companies into the 203 allowed industries with an isolated drag-to-copy
                output column.
              </p>
            </div>

            <div className="flex flex-col lg:flex-row gap-6 items-start">
              <InputPanel
                rawInput={rawInput}
                onChangeRawInput={setRawInput}
                isRunning={isRunning}
                progressCurrent={progressCurrent}
                progressTotal={items.length}
                onStartResearch={handleStartResearch}
                onStopResearch={handleStopResearch}
              />

              <ResultsGrid
                items={items}
                isRunning={isRunning}
                onRetryRow={handleRetryRow}
                onRetryAllFailed={handleRetryAllFailed}
                onUpdateIndustry={handleUpdateIndustry}
                onApplyExternalResults={handleApplyExternalResults}
                onClearResults={handleClearResults}
                onLoadSample={handleLoadSample}
              />
            </div>
          </div>
        )}

        {activeView === 'industries' && (
          <AllowedIndustriesView onGoToWorkbench={() => setActiveView('workbench')} />
        )}

        {activeView === 'history' && (
          <BatchHistoryView
            history={history}
            onRestoreBatch={(entry) => {
              setItems(entry.items);
              setRawInput(
                entry.items
                  .map((i) => (i.hint ? `${i.company} | ${i.hint}` : i.company))
                  .join('\n'),
              );
              setActiveView('workbench');
            }}
            onDeleteBatch={(id) =>
              setHistory((prev) => prev.filter((entry) => entry.id !== id))
            }
            onClearHistory={() => setHistory([])}
            onGoToWorkbench={() => setActiveView('workbench')}
          />
        )}
      </main>
    </div>
  );
}
