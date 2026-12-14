// Click-to-sort for every data table in the app.
// One delegated click listener: clicking a header in a table's <thead> sorts that
// table's <tbody> rows by the column (ascending, then descending on the next click).
// The sort is re-applied when React re-renders the rows (filters, paging, edits).
// Skipped: printable documents (.a4-sheet), anything inside [data-nosort], headers
// with no text, multi-row headers, and clicks on controls inside a header.

type SortState = { col: number; dir: 1 | -1; observer: MutationObserver };
const states = new WeakMap<HTMLTableElement, SortState>();

const DATE_RE = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/; // dd/mm/yyyy
const ISO_RE = /^\d{4}-\d{2}-\d{2}/;

function sortKey(text: string): { n: number | null; s: string } {
  const t = text.trim();
  if (!t || t === '—' || t === '-') return { n: null, s: '' };
  const d = DATE_RE.exec(t);
  if (d) return { n: Date.UTC(+d[3], +d[2] - 1, +d[1]), s: t };
  if (ISO_RE.test(t)) { const v = Date.parse(t); if (!isNaN(v)) return { n: v, s: t }; }
  // Money / numbers: "USD 1,250.00", "(1,200.00)", "12%", "-5".
  const m = /^[A-Z]{0,3}\s*([(-]?)\s*[$€£]?\s*([\d,]+(?:\.\d+)?)\)?\s*%?\s*[A-Z]{0,3}$/.exec(t);
  if (m) { const v = parseFloat(m[2].replace(/,/g, '')); return { n: m[1] ? -v : v, s: t }; }
  return { n: null, s: t.toLowerCase() };
}

function cellIndex(row: HTMLTableRowElement, col: number): HTMLTableCellElement | null {
  let i = 0;
  for (const c of Array.from(row.cells)) { if (i === col) return c; i += c.colSpan || 1; if (i > col) return null; }
  return null;
}

function applySort(table: HTMLTableElement) {
  const st = states.get(table);
  if (!st) return;
  st.observer.disconnect();
  for (const body of Array.from(table.tBodies)) {
    const rows = Array.from(body.rows);
    // Rows that span the whole table (empty states, group totals) are left out of the sort.
    const data = rows.filter((r) => r.cells.length > 1);
    if (data.length < 2) continue;
    const keyed = data.map((r, i) => ({ r, i, k: sortKey(cellIndex(r, st.col)?.innerText ?? '') }));
    keyed.sort((a, b) => {
      const an = a.k.n, bn = b.k.n;
      let c: number;
      if (an !== null && bn !== null) c = an - bn;
      else if (!a.k.s && b.k.s) return 1; // blanks last, either direction
      else if (a.k.s && !b.k.s) return -1;
      else c = a.k.s.localeCompare(b.k.s, undefined, { numeric: true });
      return c * st.dir || a.i - b.i;
    });
    const anchor = data[data.length - 1].nextSibling;
    keyed.forEach(({ r }) => body.insertBefore(r, anchor));
  }
  for (const body of Array.from(table.tBodies)) st.observer.observe(body, { childList: true, subtree: true, characterData: true });
}

function markHeader(table: HTMLTableElement, th: HTMLTableCellElement | null, dir: 1 | -1) {
  table.tHead?.querySelectorAll('th[aria-sort]').forEach((h) => h.removeAttribute('aria-sort'));
  th?.setAttribute('aria-sort', dir === 1 ? 'ascending' : 'descending');
}

function onClick(e: MouseEvent) {
  const target = e.target as HTMLElement;
  if (target.closest('button, a, input, select, textarea, label, [role="button"]')) return;
  const th = target.closest('th') as HTMLTableCellElement | null;
  if (!th || !th.closest('thead')) return;
  const table = th.closest('table') as HTMLTableElement | null;
  if (!table || table.closest('.a4-sheet, [data-nosort]')) return;
  if (!table.tHead || table.tHead.rows.length !== 1 || !th.innerText.trim()) return;

  let col = 0;
  for (const c of Array.from(table.tHead.rows[0].cells)) { if (c === th) break; col += c.colSpan || 1; }

  const prev = states.get(table);
  const dir: 1 | -1 = prev && prev.col === col && prev.dir === 1 ? -1 : 1;
  if (prev) { prev.col = col; prev.dir = dir; }
  else {
    let pending = false;
    const observer = new MutationObserver(() => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; if (table.isConnected) applySort(table); else observer.disconnect(); });
    });
    states.set(table, { col, dir, observer });
  }
  markHeader(table, th, dir);
  applySort(table);
}

export function enableTableSort() {
  document.addEventListener('click', onClick);
}
