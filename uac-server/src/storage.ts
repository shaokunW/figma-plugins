import type { ApplyReport, StoredSpec } from './types.js';

interface State {
  spec: StoredSpec | null;
  latestReport: ApplyReport | null;
}

const state: State = {
  spec: null,
  latestReport: null,
};

export function getStoredSpec(): StoredSpec | null {
  return state.spec;
}

export function saveSpec(spec: StoredSpec): void {
  state.spec = spec;
}

export function getLatestReport(): ApplyReport | null {
  return state.latestReport;
}

export function saveLatestReport(report: ApplyReport): void {
  state.latestReport = report;
}
