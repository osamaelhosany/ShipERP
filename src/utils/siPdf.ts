/**
 * Fillable PDF (AcroForm) for the export Shipping Instruction / Shipping Declaration.
 *
 *  - generateSiPdf(): builds the blank form the customer fills in (or a filled copy).
 *  - parseSiPdf():    reads the typed values back out of the returned PDF.
 *
 * Fields are named `si.<key>` and `ctr.<row>.<column>` so the import is exact and
 * does not depend on OCR. pdf-lib is loaded lazily to keep the main bundle small.
 */
import type { PDFFont, PDFPage, PDFForm, PDFDocument as PDFDocumentType } from 'pdf-lib';
import { SiContainerLine } from '../types/erp';
import {
  CONTAINER_COLUMNS,
  CONTAINER_TYPES,
  SI_FIELDS,
  SI_SECTIONS,
  SiData,
  SiDocType,
  SiFieldDef,
  isFieldRequired,
  normalizeImported,
} from './siFields';
import { IMDG_CLASSES } from '../services/db';
import { fmtDate } from './dates';
import { saveFile, SaveOutcome } from './saveFile';

export const SI_PDF_FORM_VERSION = 'ShipERP-SI-Form-v1';

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 34;
const CONTENT_W = PAGE_W - MARGIN * 2;
const GAP = 8;
const COL_W = (CONTENT_W - GAP * 3) / 4;
const LABEL_H = 9;
const BOX_H = 16;
const AREA_H = 30;
const BOTTOM = 40;

/** Strip characters the standard PDF fonts cannot draw (labels only; field values are unaffected). */
const latin = (s: string) => s.replace(/[^\x20-\x7E -ÿ]/g, '');

const hasNonLatin = (s: string) => /[^\x00-\xFF]/.test(s);

function docTitle(docType: SiDocType) {
  return docType === 'shipping_declaration' ? 'SHIPPING DECLARATION' : 'SHIPPING INSTRUCTION';
}

function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (font.widthOfTextAtSize(next, size) > width && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function fit(text: string, font: PDFFont, size: number, width: number) {
  let t = text;
  while (t.length > 1 && font.widthOfTextAtSize(t, size) > width) t = t.slice(0, -1);
  return t === text ? t : t.slice(0, -1) + '.';
}

function dropdownOptions(f: SiFieldDef): string[] {
  if (f.kind === 'imo') return IMDG_CLASSES;
  return (f.options || []).map((o) => o.label);
}

function optionLabel(f: SiFieldDef, value: unknown): string {
  const v = String(value ?? '');
  if (!v) return '';
  if (f.kind === 'imo') return v;
  return f.options?.find((o) => o.value === v)?.label || v;
}

export interface GenerateSiPdfOptions {
  docType: SiDocType;
  companyName?: string;
  data?: SiData;
  /** Read-only booking particulars (vessel, routing, equipment...) printed under the booking reference. */
  bookingSummary?: Array<[string, string]>;
  /** Letterhead from Admin > Appearance > Document headers: logo (PNG/JPEG data URL) and company detail lines. */
  header?: { logo?: string; showLogo?: boolean; logoH?: number; lines?: string[] };
  /** Blank container rows in the customer form. */
  containerRows?: number;
}

export async function generateSiPdf(opts: GenerateSiPdfOptions): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, PDFName, PDFBool } = await import('pdf-lib');
  const data: SiData = opts.data || {};
  const docType = opts.docType;
  const pdf: PDFDocumentType = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form: PDFForm = pdf.getForm();
  const company = latin(opts.companyName || 'ShipERP Lines Ltd.');

  pdf.setTitle(`${docTitle(docType)} - ${company}`);
  pdf.setSubject(SI_PDF_FORM_VERSION);
  pdf.setKeywords([SI_PDF_FORM_VERSION, docType]);
  pdf.setCreator('ShipERP');

  const ink = rgb(0.06, 0.15, 0.23);
  const muted = rgb(0.35, 0.44, 0.51);
  const accent = rgb(0.06, 0.3, 0.46);
  const red = rgb(0.75, 0.22, 0.17);
  const boxBg = rgb(0.97, 0.98, 1);
  const boxBorder = rgb(0.62, 0.7, 0.78);

  let nonLatinValues = false;
  const pages: PDFPage[] = [];
  let page!: PDFPage;
  let y = 0;

  const newPage = () => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    pages.push(page);
    y = PAGE_H - MARGIN;
    if (pages.length > 1) {
      page.drawText(`${docTitle(docType)} (continued)`, { x: MARGIN, y: y - 10, size: 9, font: bold, color: accent });
      y -= 22;
    }
  };
  const ensure = (h: number) => {
    if (y - h < BOTTOM) newPage();
  };

  const addText = (
    name: string,
    x: number,
    top: number,
    w: number,
    h: number,
    value: string,
    multiline = false,
    readOnly = false
  ) => {
    const tf = form.createTextField(name);
    if (multiline) tf.enableMultiline();
    tf.addToPage(page, {
      x,
      y: top - h,
      width: w,
      height: h,
      borderColor: boxBorder,
      borderWidth: 0.6,
      backgroundColor: readOnly ? rgb(0.93, 0.95, 0.97) : boxBg,
      textColor: ink,
      font,
    });
    tf.setFontSize(multiline ? 7.5 : 8);
    if (value) {
      if (hasNonLatin(value)) nonLatinValues = true;
      tf.setText(value);
    }
    if (readOnly) tf.enableReadOnly();
    return tf;
  };

  const addDropdown = (name: string, x: number, top: number, w: number, h: number, options: string[], value: string, editable = false) => {
    const dd = form.createDropdown(name);
    dd.addOptions(['', ...options]);
    if (editable) dd.enableEditing();
    dd.addToPage(page, {
      x,
      y: top - h,
      width: w,
      height: h,
      borderColor: boxBorder,
      borderWidth: 0.6,
      backgroundColor: boxBg,
      textColor: ink,
      font,
    });
    dd.setFontSize(7.5);
    if (value) {
      if (!options.includes(value)) {
        if (hasNonLatin(value)) nonLatinValues = true;
        dd.addOptions([value]);
      }
      dd.select(value);
    }
  };

  const drawLabel = (f: { label: string }, x: number, top: number, w: number, required: boolean) => {
    const size = 6.6;
    const star = required ? ' *' : '';
    const text = fit(latin(f.label).toUpperCase(), font, size, w - (required ? 8 : 0));
    page.drawText(text, { x, y: top - 7, size, font, color: muted });
    if (required) {
      page.drawText(star, { x: x + font.widthOfTextAtSize(text, size), y: top - 7, size: 8, font: bold, color: red });
    }
  };

  // ------------------------------------------------------------------ header
  newPage();
  const hLines = (opts.header?.lines || []).map((l) => latin(l)).filter(Boolean).slice(0, 5);
  const bandH = Math.max(46, 40 + hLines.length * 8.5);
  page.drawRectangle({ x: MARGIN, y: y - bandH, width: CONTENT_W, height: bandH, color: accent });
  let textX = MARGIN + 10;
  const logoUrl = opts.header?.showLogo !== false ? opts.header?.logo || '' : '';
  const m = /^data:image\/(png|jpe?g);base64,(.+)$/i.exec(logoUrl);
  if (m) {
    try {
      const bytes = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
      const img = /png/i.test(m[1]) ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const maxH = Math.min(bandH - 10, Math.max(20, (opts.header?.logoH || 44) * 0.75));
      const sc = Math.min(maxH / img.height, 110 / img.width);
      const w = img.width * sc;
      const h = img.height * sc;
      page.drawRectangle({ x: MARGIN + 6, y: y - 5 - h - 4, width: w + 8, height: h + 8, color: rgb(1, 1, 1) });
      page.drawImage(img, { x: MARGIN + 10, y: y - 5 - h, width: w, height: h });
      textX = MARGIN + 10 + w + 14;
    } catch {
      /* unreadable logo: print the name only */
    }
  }
  page.drawText(company, { x: textX, y: y - 18, size: 13, font: bold, color: rgb(1, 1, 1) });
  page.drawText(`${docTitle(docType)} - EXPORT SHIPMENT`, {
    x: textX,
    y: y - 31,
    size: 9,
    font: bold,
    color: rgb(0.85, 0.92, 0.98),
  });
  hLines.forEach((l, i) =>
    page.drawText(fit(l, font, 6.8, PAGE_W - MARGIN - 175 - textX), { x: textX, y: y - 42 - i * 8.5, size: 6.8, font, color: rgb(0.85, 0.92, 0.98) })
  );
  const refLabel = 'REF:';
  page.drawText(refLabel, { x: PAGE_W - MARGIN - 160, y: y - 18, size: 8, font: bold, color: rgb(1, 1, 1) });
  y -= bandH;
  // Reference box inside header (read only, filled by the line)
  addText('meta.ref', PAGE_W - MARGIN - 135, y + bandH - 12, 125, 14, String(data.no || ''), false, true);
  // Hidden doc-type marker
  const marker = form.createTextField('meta.doc_type');
  marker.setText(docType);
  marker.addToPage(page, { x: 0, y: 0, width: 0, height: 0, borderWidth: 0 });
  marker.enableReadOnly();

  y -= 8;
  const intro = [
    'Please complete this form ELECTRONICALLY (Adobe Acrobat Reader or any PDF viewer), save it and send it back to us.',
    'Do not print, hand-write or scan: the typed fields are read automatically into our system. Fields marked * are mandatory.',
    'Dates: DD/MM/YYYY. Weights in KG. One line per container in the container table.',
  ];
  for (const line of intro) {
    page.drawText(line, { x: MARGIN, y: y - 8, size: 7.2, font, color: muted });
    y -= 10;
  }
  y -= 4;

  // ------------------------------------------------------------------ sections
  let secNo = 0;
  const sectionHeader = (title: string) => {
    ensure(14 + LABEL_H + BOX_H + 10);
    secNo++;
    page.drawRectangle({ x: MARGIN, y: y - 14, width: CONTENT_W, height: 14, color: rgb(0.89, 0.93, 0.96) });
    page.drawText(`${secNo}. ${title.toUpperCase()}`, { x: MARGIN + 5, y: y - 10, size: 8, font: bold, color: accent });
    y -= 19;
  };

  for (const sec of SI_SECTIONS) {

    if (sec.id === 'containers') {
      const lines: SiContainerLine[] = data.containers && data.containers.length ? data.containers : [];
      const rows = Math.max(lines.length, opts.containerRows ?? (opts.data ? 3 : 8));
      sectionHeader(sec.title);
      const totalW = CONTAINER_COLUMNS.reduce((s, c) => s + c.width, 0);
      const scale = CONTENT_W / totalW;
      const drawTableHeader = () => {
        let x = MARGIN;
        for (const col of CONTAINER_COLUMNS) {
          const w = col.width * scale;
          const req = ['container_no', 'container_type', 'seal_no', 'cargo_weight_kg'].includes(col.key);
          drawLabel({ label: col.label }, x + 1, y, w - 2, req);
          x += w;
        }
        y -= LABEL_H + 1;
      };
      drawTableHeader();
      for (let i = 0; i < rows; i++) {
        if (y - BOX_H - 3 < BOTTOM) {
          newPage();
          drawTableHeader();
        }
        const line = lines[i];
        let x = MARGIN;
        for (const col of CONTAINER_COLUMNS) {
          const w = col.width * scale - 2;
          const name = `ctr.${i}.${col.key}`;
          const val = line ? String(line[col.key] ?? '') : '';
          if (col.key === 'container_type') addDropdown(name, x, y, w, BOX_H, CONTAINER_TYPES, val, true);
          else addText(name, x, y, w, BOX_H, val);
          x += col.width * scale;
        }
        y -= BOX_H + 3;
      }
      page.drawText('Cargo weight per container in KG. VGM is declared separately to the line. Attach a separate sheet if more containers.', {
        x: MARGIN,
        y: y - 7,
        size: 6.5,
        font,
        color: muted,
      });
      y -= 14;
      continue;
    }

    const fields = SI_FIELDS.filter(
      (f) => f.section === sec.id && f.customer !== false
    );
    if (!fields.length) continue;
    sectionHeader(sec.id === 'special' ? `${sec.title} (mandatory if applicable)` : sec.title);

    // Pack fields into rows of 4 columns
    let row: SiFieldDef[] = [];
    let used = 0;
    const flush = () => {
      if (!row.length) return;
      const heights = row.map((f) =>
        f.kind === 'checkbox'
          ? Math.max(14, wrapText(latin(f.label), font, 7.4, CONTENT_W - 20).length * 9 + 4)
          : LABEL_H + (f.kind === 'textarea' ? AREA_H : BOX_H)
      );
      const rowH = Math.max(...heights);
      ensure(rowH + 6);
      let x = MARGIN;
      for (const f of row) {
        const span = f.span || 1;
        const w = COL_W * span + GAP * (span - 1);
        const required = isFieldRequired(f, { ...data, doc_type: docType });
        const name = `si.${String(f.key)}`;
        const raw = data[f.key];
        if (f.kind === 'checkbox') {
          const cb = form.createCheckBox(name);
          cb.addToPage(page, {
            x,
            y: y - 11,
            width: 10,
            height: 10,
            borderColor: boxBorder,
            borderWidth: 0.8,
            backgroundColor: boxBg,
          });
          if (raw === true) cb.check();
          const lines = wrapText(latin(f.label), font, 7.4, w - 20);
          lines.forEach((ln, idx) => {
            page.drawText(ln, { x: x + 16, y: y - 8 - idx * 9, size: 7.4, font, color: ink });
          });
          if (required) page.drawText('*', { x: x + 11, y: y - 8, size: 8, font: bold, color: red });
        } else {
          drawLabel(f, x, y, w, required);
          const top = y - LABEL_H;
          if (f.kind === 'select' || f.kind === 'imo') {
            addDropdown(
              name,
              x,
              top,
              w,
              BOX_H,
              dropdownOptions(f),
              optionLabel(f, raw),
              f.key === 'package_kind' || f.key === 'cargo_currency'
            );
          } else {
            const shown = raw == null ? '' : f.kind === 'date' || f.kind === 'datetime' ? fmtDate(String(raw)) : String(raw);
            addText(name, x, top, w, f.kind === 'textarea' ? AREA_H : BOX_H, shown, f.kind === 'textarea');
          }
        }
        x += w + GAP;
      }
      y -= rowH + 6;
      row = [];
      used = 0;
    };
    for (const f of fields) {
      const span = f.span || 1;
      if (used + span > 4) flush();
      row.push(f);
      used += span;
    }
    flush();
    if (sec.id === 'booking' && opts.bookingSummary?.length) {
      const cols = 3;
      const cw = CONTENT_W / cols;
      opts.bookingSummary.forEach(([label, value], i) => {
        if (i % cols === 0) ensure(20);
        const x = MARGIN + (i % cols) * cw;
        page.drawText(fit(latin(label).toUpperCase(), font, 6.4, cw - 6), { x, y: y - 6, size: 6.4, font, color: muted });
        page.drawText(fit(latin(value || '-'), bold, 8, cw - 6), { x, y: y - 16, size: 8, font: bold, color: ink });
        if (i % cols === cols - 1 || i === opts.bookingSummary!.length - 1) y -= 21;
      });
    } else if (sec.id === 'booking') {
      page.drawText(
        'Vessel, voyage, ports, equipment, freight terms and cut-offs are taken from the booking confirmation.',
        { x: MARGIN, y: y - 6, size: 6.6, font, color: muted }
      );
      y -= 12;
    }
    y -= 2;
  }

  // Signature line
  ensure(40);
  y -= 16;
  page.drawLine({ start: { x: MARGIN, y }, end: { x: MARGIN + 200, y }, thickness: 0.6, color: muted });
  page.drawLine({ start: { x: PAGE_W - MARGIN - 200, y }, end: { x: PAGE_W - MARGIN, y }, thickness: 0.6, color: muted });
  page.drawText('Authorised signature & company stamp', { x: MARGIN, y: y - 9, size: 7, font, color: muted });
  page.drawText(`Received by ${company}`, { x: PAGE_W - MARGIN - 200, y: y - 9, size: 7, font, color: muted });

  // Footers
  pages.forEach((p, i) => {
    p.drawText(`${SI_PDF_FORM_VERSION}  |  ${docTitle(docType)}  |  Page ${i + 1} of ${pages.length}`, {
      x: MARGIN,
      y: 20,
      size: 6.5,
      font,
      color: muted,
    });
  });

  if (nonLatinValues) {
    // Let the PDF viewer render values (e.g. Arabic) the standard fonts cannot encode.
    form.acroForm.dict.set(PDFName.of('NeedAppearances'), PDFBool.True);
    return pdf.save({ updateFieldAppearances: false });
  }
  return pdf.save();
}

export async function downloadSiPdf(opts: GenerateSiPdfOptions, filename: string): Promise<SaveOutcome> {
  const bytes = await generateSiPdf(opts);
  return saveFile(new Blob([bytes as BlobPart], { type: 'application/pdf' }), filename);
}

export interface ParsedSiPdf {
  docType: SiDocType;
  fields: SiData;
  matchedKeys: string[];
  containerCount: number;
}

export async function parseSiPdf(file: File | ArrayBuffer | Uint8Array): Promise<ParsedSiPdf> {
  const { PDFDocument, PDFTextField, PDFDropdown, PDFCheckBox, PDFRadioGroup, PDFOptionList } = await import('pdf-lib');
  const bytes = file instanceof File ? await file.arrayBuffer() : file;
  let pdf: PDFDocumentType;
  try {
    pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  } catch {
    throw new Error('The file could not be read as a PDF.');
  }
  const form = pdf.getForm();
  const raw: Record<string, string | boolean> = {};
  const ctr: Record<number, Partial<SiContainerLine>> = {};
  let docType: SiDocType | null = null;

  for (const f of form.getFields()) {
    const name = f.getName();
    let value: string | boolean = '';
    if (f instanceof PDFTextField) value = f.getText() || '';
    else if (f instanceof PDFDropdown || f instanceof PDFOptionList) value = f.getSelected()[0] || '';
    else if (f instanceof PDFCheckBox) value = f.isChecked();
    else if (f instanceof PDFRadioGroup) value = f.getSelected() || '';
    else continue;

    if (name === 'meta.doc_type') {
      if (value === 'shipping_declaration' || value === 'shipping_instruction') docType = value;
      continue;
    }
    if (name.startsWith('si.')) {
      raw[name.slice(3)] = typeof value === 'string' ? value.trim() : value;
      continue;
    }
    const m = /^ctr\.(\d+)\.(\w+)$/.exec(name);
    if (m && typeof value === 'string') {
      const idx = Number(m[1]);
      ctr[idx] = { ...(ctr[idx] || {}), [m[2]]: value.trim() };
    }
  }

  if (!Object.keys(raw).length && !Object.keys(ctr).length) {
    throw new Error(
      'No ShipERP form fields found in this PDF. Ask the customer to fill the blank ShipERP PDF form electronically (not printed/scanned).'
    );
  }

  if (!docType) {
    const kw = (pdf.getKeywords() || '') + ' ' + (pdf.getTitle() || '');
    docType = /declaration/i.test(kw) ? 'shipping_declaration' : 'shipping_instruction';
  }

  const fields = normalizeImported(raw);
  const matchedKeys = Object.keys(fields).filter((k) => {
    const v = (fields as Record<string, unknown>)[k];
    return v !== '' && v !== false && v != null;
  });

  const containers: SiContainerLine[] = Object.keys(ctr)
    .map(Number)
    .sort((a, b) => a - b)
    .map((i) => ctr[i])
    .filter((c) => c.container_no || c.seal_no || c.cargo_weight_kg || c.packages)
    .map((c, i) => ({
      id: `pdf-${i}-${Date.now().toString(36)}`,
      container_no: (c.container_no || '').replace(/\s+/g, '').toUpperCase(),
      container_type: (c.container_type || '').toUpperCase(),
      seal_no: (c.seal_no || '').toUpperCase(),
      packages: (c.packages || '').replace(/,/g, ''),
      package_kind: c.package_kind || '',
      cargo_weight_kg: (c.cargo_weight_kg || '').replace(/,/g, ''),
      tare_weight_kg: (c.tare_weight_kg || '').replace(/,/g, ''),
      cbm: (c.cbm || '').replace(/,/g, ''),
    }));
  if (containers.length) fields.containers = containers;

  fields.doc_type = docType;
  return { docType, fields, matchedKeys, containerCount: containers.length };
}
