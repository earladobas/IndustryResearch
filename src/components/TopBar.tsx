import { Download } from 'lucide-react';

export type WorkspaceView = 'workbench' | 'industries' | 'history';

interface TopBarProps {
  activeView: WorkspaceView;
  onSelectView: (view: WorkspaceView) => void;
  completedCount: number;
  requestsToday: number;
  onResetRequests: () => void;
  onExportCsv: () => void;
}

const NAV_ITEMS: Array<{ id: WorkspaceView; label: string }> = [
  { id: 'workbench', label: 'Workbench' },
  { id: 'industries', label: 'Allowed Industries' },
  { id: 'history', label: 'Batch History' },
];

export function TopBar({
  activeView,
  onSelectView,
  completedCount,
  requestsToday,
  onResetRequests,
  onExportCsv,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-4 sm:gap-8 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => onSelectView('workbench')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded-sm"
        >
          Earl&apos;s Industry Finder
        </button>

        <nav
          aria-label="Primary"
          className="flex items-center gap-6 overflow-x-auto text-sm font-medium"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectView(item.id)}
                className={`relative py-4 whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  isActive
                    ? 'text-blue-700 font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-700"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 whitespace-nowrap"
            title="Live API requests used today (cached companies cost 0 requests)"
          >
            <span className="hidden sm:inline">Requests Today:</span>
            <span className="sm:hidden">Req:</span>
            <span className="font-mono font-semibold tabular-nums text-slate-900">
              {requestsToday}
            </span>
            {requestsToday > 0 && (
              <button
                type="button"
                onClick={onResetRequests}
                title="Reset request counter"
                className="ml-1 text-[11px] font-medium text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onExportCsv}
            disabled={completedCount === 0}
            className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
    </header>
  );
}
