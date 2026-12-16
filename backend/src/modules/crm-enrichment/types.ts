import type { CompanyFindingResult, FindingProposal } from "./company-findings";
import type { CompanyFieldChange } from "@/modules/crm/structured-profile";

export type Evidence = {
  kind: "erp" | "customs" | "contact_pool" | "web" | "excel" | "manual";
  label: string;
  url?: string;
  record?: string;
  observedAt: string;
  note?: string;
};
export type Field =
  | "email"
  | "telefon"
  | "website_url"
  | "adres"
  | "ilgili_kisi"
  | "country_code"
  | "country_label"
  | "legal_name"
  | "domain";
export type Proposal = {
  id: string;
  field: Field;
  before: string | null;
  value: string;
  source: Evidence;
  confidence: "source" | "review";
  conflict: boolean;
  selectedByDefault: boolean;
};
export const researchGroups = ['contact', 'people', 'profile', 'product'] as const;
export type ResearchGroup = typeof researchGroups[number];
export const defaultResearchGroups: ResearchGroup[] = ['contact', 'people', 'profile'];

export type CompanyItem = {
  contactProposals?: import("./contacts-preview").ContactProposal[];
  customerId: string;
  code: string;
  name: string;
  revision: string;
  identityStatus: "matched" | "review" | "unresolved";
  country: string | null;
  webChecked?: boolean;
  sourceHighlights?: { id: string; label: string; value: string; sourceRef: string }[];
  proposals: Proposal[];
  candidates: unknown[];
  steps: {
    name: string;
    status: "done" | "error" | "not_found" | "skipped";
    detail: string;
    warning?: { code: string; message: string; settingsPath: string; accountUrl: string };
  }[];
  contacts?: {
    name: string;
    title?: string | null;
    email?: string | null;
    phone?: string | null;
    source: Evidence;
  }[];
  research?: { finding: string; source: Evidence }[];
  companyFindings?: FindingProposal[];
  companyFields?: CompanyFieldChange[];
};
export type ImportCandidate = {
  id: string;
  code: string;
  name: string;
  country: string | null;
  domain: string | null;
  revision: string;
  matches: string[];
  current: Record<string, string | null>;
};
export type ImportContact = {
  name: string;
  title?: string;
  email?: string;
  phone?: string;
  note?: string;
};
export type ImportRow = {
  row: number;
  sheet: string;
  values: Record<string, string>;
  errors: string[];
  warnings: string[];
  targetId: string | null;
  targetRevision: string | null;
  action: "create" | "existing" | "conflict" | "invalid" | "skipped";
  candidates?: ImportCandidate[];
  choice?: { type: "same" | "different" | "skip"; reason?: string; fields?: string[] };
  duplicateOf?: number;
  contactReview?: { people: ImportContact[]; unresolved: string[] };
};
export type JobResult = {
  review?: {row:number;reason:string}[];
  items?: CompanyItem[];
  rows?: ImportRow[];
  headers?: string[];
  mapping?: Record<string, string>;
  samples?: Record<string, string[]>;
  headerRow?: number;
  sheet?: string;
  summary: Record<string, number>;
  applied?: {
    customerIds: string[];
    fields: number;
    created: number;
    existing: number;
    skipped: number;
    companyResults?: CompanyFindingResult[];
    changed?: boolean;
    profileChanges?: { customerId: string; code: string; changes: CompanyFieldChange[] };
  };
};
export type ResearchInput = { ids: string[]; web: boolean };
