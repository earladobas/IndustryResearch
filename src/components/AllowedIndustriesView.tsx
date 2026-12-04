import { useMemo, useState } from 'react';
import { ArrowLeft, Search } from 'lucide-react';
import { ALLOWED_INDUSTRIES } from '../data/allowedIndustries';

interface AllowedIndustriesViewProps {
  onGoToWorkbench: () => void;
}

export function AllowedIndustriesView({ onGoToWorkbench }: AllowedIndustriesViewProps) {
  const [industrySearch, setIndustrySearch] = useState('');

  const filteredIndustries = useMemo(() => {
    const q = industrySearch.trim().toLowerCase();
    if (!q) return ALLOWED_INDUSTRIES;
    return ALLOWED_INDUSTRIES.filter((ind) => ind.toLowerCase().includes(q));
  }, [industrySearch]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">
            Allowed Industries ({ALLOWED_INDUSTRIES.length})
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Every classified company outputs one exact industry label from this controlled list.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToWorkbench}
          className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Workbench</span>
        </button>
      </div>

      <div className="relative max-w-sm">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
          aria-hidden="true"
        />
        <input
          type="search"
          value={industrySearch}
          onChange={(e) => setIndustrySearch(e.target.value)}
          placeholder="Search allowed industries..."
          className="w-full rounded-md border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-1 focus:ring-blue-600"
        />
      </div>

      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 divide-slate-100">
          {filteredIndustries.length === 0 ? (
            <div className="col-span-2 px-4 py-8 text-center text-xs text-slate-500">
              No allowed industries match "{industrySearch}".
            </div>
          ) : (
            filteredIndustries.map((industry) => (
              <div
                key={industry}
                className="border-b border-slate-100 px-4 py-2.5 text-xs text-slate-800"
              >
                {industry}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
