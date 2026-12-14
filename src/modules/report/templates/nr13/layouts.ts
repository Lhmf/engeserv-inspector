import type { TechnicalReport } from '../../types';
import type { CompanyInfo } from './types';
import { renderOfficialNr13Html2027 } from './official-html-2027';
import { renderNr13ReportWithStyles } from './index';

/**
 * Versões de layout do laudo NR-13.
 * - 2025: modelo antigo (template HTML legado)
 * - 2027: modelo novo (template oficial)
 */
export type Nr13LayoutVersion = '2025' | '2027';

export const NR13_LAYOUTS: Array<{ id: Nr13LayoutVersion; label: string }> = [
  { id: '2025', label: 'Layout 2025' },
  { id: '2027', label: 'Layout 2027' },
];

export function normalizeNr13Layout(input: unknown): Nr13LayoutVersion {
  return String(input ?? '').trim() === '2025' ? '2025' : '2027';
}

export function renderNr13Layout(
  report: TechnicalReport,
  company: CompanyInfo,
  layout: Nr13LayoutVersion = '2027',
): string {
  if (layout === '2025') {
    return renderNr13ReportWithStyles({ report, company });
  }
  return renderOfficialNr13Html2027(report, company);
}
