import { useRef, useState } from 'react';
import { FileSpreadsheet, Play, Square, Upload } from 'lucide-react';
import { SAMPLE_DATASETS } from '../data/samples';
import { parseCompanyInputText, parseCsvFile } from '../utils/csv';

type InputTab = 'paste' | 'csv' | 'samples';

interface InputPanelProps {
  rawInput: string;
  onChangeRawInput: (value: string) => void;
  isRunning: boolean;
  progressCurrent: number;
  progressTotal: number;
  onStartResearch: () => void;
  onStopResearch: () => void;
}

export function InputPanel({
  rawInput,
  onChangeRawInput,
  isRunning,
  progressCurrent,
  progressTotal,
  onStartResearch,
  onStopResearch,
}: InputPanelProps) {
  const [activeTab, setActiveTab] = useState<InputTab>('paste');
  const [csvMeta, setCsvMeta] = useState<{
    fileName: string;
    rowCount: number;
  } | null>(null);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsedRows = parseCompanyInputText(rawInput);

  const handleFile = async (file: File) => {
    setCsvError(null);
    if (file.size > 2 * 1024 * 1024) {
      setCsvError('File exceeds 2 MB limit. Please upload a smaller CSV or TXT list.');
      return;
    }
    try {
      const text = await file.text();
      const { rows } = parseCsvFile(text);
      if (rows.length === 0) {
        setCsvError('No company rows found in this file.');
        return;
      }
      const formatted = rows
        .map((r) => (r.hint ? `${r.company} | ${r.hint}` : r.company))
        .join('\n');
      onChangeRawInput(formatted);
      setCsvMeta({
        fileName: file.name,
        rowCount: rows.length,
      });
      setActiveTab('paste');
    } catch {
      setCsvError('Could not read file. Ensure it is UTF-8 encoded CSV or plain text.');
    }
  };

  return (
    <aside className="w-full lg:w-[340px] shrink-0">
      <div className="rounded-lg border border-slate-200 bg-white">
        <div className="p-4 pb-3">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Company List</h2>
            <span className="font-mono text-xs tabular-nums text-slate-500">
              {parsedRows.length} {parsedRows.length === 1 ? 'company' : 'companies'}
            </span>
          </div>

          <div
            role="tablist"
            aria-label="Input source"
            className="grid grid-cols-3 gap-1 rounded-md bg-slate-100 p-1"
          >
            {(
              [
                { id: 'paste', label: 'Paste List' },
                { id: 'csv', label: 'Upload CSV' },
                { id: 'samples', label: 'Samples' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="px-4 pb-4">
          {activeTab === 'paste' && (
            <div>
              <label htmlFor="company-list-input" className="sr-only">
                Enter company names, one per line
              </label>
              <textarea
                id="company-list-input"
                value={rawInput}
                onChange={(e) => onChangeRawInput(e.target.value)}
                disabled={isRunning}
                rows={11}
                placeholder={`TAKBEER POULTRY & PRODUCTS LTD\nTHE BEE FARMERS ASSOCIATION LIMITED\nTHE LAKES FREERANGE EGG COMPANY LTD.`}
                className="w-full resize-y rounded-md border border-slate-200 bg-slate-50/50 px-3 py-2.5 font-mono text-xs leading-relaxed text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none focus:ring-1 focus:ring-blue-600 disabled:opacity-60"
              />
              <div className="mt-2 flex items-center justify-between gap-2 text-xs text-slate-500">
                <span>One company per line. Optional domain/country after |</span>
                {rawInput.trim().length > 0 && !isRunning && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeRawInput('');
                      setCsvMeta(null);
                    }}
                    className="font-medium text-slate-600 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Clear
                  </button>
                )}
              </div>
              {csvMeta && (
                <p className="mt-2 text-xs text-slate-600">
                  Loaded <span className="font-medium text-slate-900">{csvMeta.fileName}</span> ·{' '}
                  <span className="tabular-nums">{csvMeta.rowCount}</span> rows
                </p>
              )}
            </div>
          )}

          {activeTab === 'csv' && (
            <div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.txt"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFile(file);
                  e.target.value = '';
                }}
              />
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFile(file);
                }}
                className={`flex flex-col items-center justify-center rounded-md border border-dashed px-4 py-8 text-center transition-colors ${
                  isDragging
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-300 bg-slate-50/50'
                }`}
              >
                <FileSpreadsheet className="h-7 w-7 text-slate-400 mb-2" aria-hidden="true" />
                <p className="text-sm font-medium text-slate-800">Drop a CSV or text file</p>
                <p className="mt-1 text-xs text-slate-500">
                  Auto-detects company and optional hint columns.
                </p>
                <button
                  type="button"
                  disabled={isRunning}
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Choose File</span>
                </button>
              </div>
              {csvError && (
                <p role="alert" className="mt-2 text-xs text-red-700">
                  {csvError}
                </p>
              )}
            </div>
          )}

          {activeTab === 'samples' && (
            <div className="divide-y divide-slate-200 border-t border-b border-slate-200">
              {SAMPLE_DATASETS.map((sample) => (
                <div
                  key={sample.id}
                  className="flex items-center justify-between gap-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {sample.name}
                    </p>
                    <p className="text-xs text-slate-500 truncate">{sample.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={() => {
                      onChangeRawInput(sample.rawInput);
                      setCsvMeta(null);
                      setActiveTab('paste');
                    }}
                    className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:border-slate-300 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Load
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 p-4 bg-slate-50/60 rounded-b-lg">
          {!isRunning ? (
            <>
              <button
                type="button"
                disabled={parsedRows.length === 0}
                onClick={onStartResearch}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2"
              >
                <Play className="h-4 w-4" aria-hidden="true" />
                <span>
                  Classify {parsedRows.length > 0 ? `${parsedRows.length} ` : ''}
                  {parsedRows.length === 1 ? 'Company' : 'Companies'}
                </span>
              </button>
              <p className="mt-2 text-center text-[11px] text-slate-500">
                Runs Fast Batch. Click a row&apos;s refresh icon for a focused single-company retry.
              </p>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <span>Classifying companies</span>
                <span className="font-mono tabular-nums">
                  {progressCurrent}/{progressTotal}
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="h-full bg-blue-700 transition-transform duration-200 origin-left"
                  style={{
                    transform: `scaleX(${progressTotal > 0 ? progressCurrent / progressTotal : 0})`,
                  }}
                />
              </div>
              <button
                type="button"
                onClick={onStopResearch}
                className="w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                <span>Stop</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
