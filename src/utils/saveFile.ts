/**
 * Save a generated file (PDF, DOCX, CSV...) to the user's computer.
 *
 * In a normal browser tab this is a plain `<a download>` click. When ShipERP runs
 * inside a sandboxed viewer that blocks direct downloads (e.g. a published Claude
 * artifact preview), the viewer's `downloads` capability is used instead, which
 * shows the user a save confirmation.
 */

type DownloadsApi = { save: (req: { filename: string; data: Blob }) => Promise<unknown> };
type ClaudeHost = { use?: (name: string) => Promise<unknown> };

let downloadsApi: Promise<DownloadsApi | null> | null = null;

function hostDownloads(): Promise<DownloadsApi | null> {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  if (!host?.use) return Promise.resolve(null);
  if (!downloadsApi) {
    downloadsApi = host
      .use('downloads')
      .then((api) => (api && typeof (api as DownloadsApi).save === 'function' ? (api as DownloadsApi) : null))
      .catch(() => null);
  }
  return downloadsApi;
}

function anchorDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export type SaveOutcome = 'saved' | 'declined';

/** Saves `blob` as `filename`. Resolves 'declined' if the user refused the viewer's save prompt. */
export async function saveFile(blob: Blob, filename: string): Promise<SaveOutcome> {
  const api = await hostDownloads();
  if (api) {
    try {
      await api.save({ filename, data: blob });
      return 'saved';
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'declined' || code === 'rate_limited') return 'declined';
      // Any other refusal: fall back to a normal browser download below.
    }
  }
  anchorDownload(blob, filename);
  return 'saved';
}

/** CSV with a UTF-8 BOM so Excel opens Arabic text correctly. */
export const saveCsv = (csv: string, filename: string) =>
  saveFile(new Blob(['﻿' + csv.replace(/^﻿/, '')], { type: 'text/csv;charset=utf-8' }), filename);
