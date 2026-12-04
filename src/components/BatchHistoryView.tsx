import { ArrowLeft, Download, RotateCcw, Trash2 } from 'lucide-react';
import type { BatchHistoryEntry } from '../types/research';
import { exportResultsToCsv } from '../utils/csv';

interface BatchHistoryViewProps {
  history: BatchHistoryEntry[];
  onRestoreBatch: (entry: BatchHistoryEntry) => void;
  onDeleteBatch: (id: string) => void;
  onClearHistory: () => void;
  onGoToWorkbench: () => void;
}

export function BatchHistoryView({
  history,
  onRestoreBatch,
  onDeleteBatch,
  onClearHistory,
  onGoToWorkbench,
}: BatchHistoryViewProps) {
  if (history.length === 0) {
    return (
      <div className="mx-auto max-w-[1440px] px-4 py-8 sm:px-6">
        <div className="rounded-lg border border-slate-200 bg-white px-6 py-16 text-center">
          <h2 className="text-base font-semibold text-slate-900">
            No Saved Research Batches
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">
            Completed classification runs are saved locally in your browser so you can reopen or
            re-export them anytime.
          </p>
          <button
            type="button"
            onClick={onGoToWorkbench}
            className="mt-6 inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Workbench</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-6 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Batch History
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Previous classification runs stored locally in this browser.
          </p>
        </div>
        <button
          type="button"
          onClick={onClearHistory}
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:text-red-700 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Clear All History</span>
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
              <th scope="col" className="py-2.5 pl-4 pr-3">
                Batch
              </th>
              <th scope="col" className="px-3 py-2.5">
                Date
              </th>
              <th scope="col" className="px-3 py-2.5">
                Mode
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                Classified
              </th>
              <th scope="col" className="px-3 py-2.5 text-right">
                High Confidence
              </th>
              <th scope="col" className="py-2.5 pl-3 pr-4 text-right">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 text-sm">
            {history.map((entry) => {
              const completed = entry.items.filter(
                (i) => i.status === 'completed' && i.result,
              );
              const highCount = completed.filter(
                (i) => i.result?.confidence === 'High',
              ).length;
              const dateText = new Date(entry.createdAt).toLocaleString(undefined, {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
              });

              return (
                <tr key={entry.id} className="hover:bg-slate-50">
                  <td className="py-3 pl-4 pr-3">
                    <div className="font-medium text-slate-900">{entry.name}</div>
                    <div className="mt-0.5 text-xs text-slate-500 truncate max-w-md">
                      {entry.items
                        .slice(0, 4)
                        .map((i) => i.company)
                        .join(', ')}
                      {entry.items.length > 4 ? ` +${entry.items.length - 4} more` : ''}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {dateText}
                  </td>
                  <td className="px-3 py-3 text-xs text-slate-600 whitespace-nowrap">
                    {entry.mode === 'grounded' ? 'Web-Grounded' : 'Fast Batch'}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-900">
                    {completed.length}/{entry.items.length}
                  </td>
                  <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-emerald-700">
                    {highCount}
                  </td>
                  <td className="py-3 pl-3 pr-4 text-right">
                    <div className="inline-flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => onRestoreBatch(entry)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => exportResultsToCsv(entry.items)}
                        className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                      >
                        <Download className="h-3 w-3" aria-hidden="true" />
                        <span>CSV</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBatch(entry.id)}
                        aria-label={`Delete ${entry.name}`}
                        className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
