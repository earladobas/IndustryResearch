export type ResearchMode = 'fast' | 'grounded';
export type ConfidenceLevel = 'High' | 'Medium' | 'Low';
export type RowStatus = 'queued' | 'researching' | 'completed' | 'error';

export interface CompanyClassification {
  inputQuery: string;
  officialName: string;
  primaryIndustry: string;
  confidence: ConfidenceLevel;
  notes: string;
  researchedAt: string;
  manuallyEdited?: boolean;
}

export interface CompanyQueueItem {
  id: string;
  company: string;
  hint: string;
  status: RowStatus;
  result?: CompanyClassification;
  error?: string;
}

export interface BatchHistoryEntry {
  id: string;
  name: string;
  createdAt: string;
  mode: ResearchMode;
  items: CompanyQueueItem[];
}
