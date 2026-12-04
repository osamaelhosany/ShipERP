import JSZip from 'jszip';
import { ShippingInstructionDoc } from '../types/erp';
import { SI_FIELDS } from './siFields';
import { fmtDate, parseDmy } from './dates';

const DOCX_DATE_KEYS = new Set(['first_receiving', 'cutoff_dry', 'si_cutoff', 'vgm_cutoff']);

function escapeXml(str: string): string {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const DOCX_FIELD_ROWS: Array<{
  key: keyof ShippingInstructionDoc;
  label: string;
  section?: string;
}> = [
  { key: 'doc_type', label: 'Document Type', section: 'DOCUMENT HEADER' },
  { key: 'no', label: 'SI / Declaration Ref No.' },
  { key: 'service', label: 'Service Type' },
  { key: 'customer', label: 'Client / Merchant (Customer)', section: 'PARTIES & REFERENCES' },
  { key: 'shipper_name', label: 'Shipper Name' },
  { key: 'consignee', label: 'Consignee' },
  { key: 'notify_party', label: 'Notify Party' },
  { key: 'requestor', label: 'Requestor / Contact Person' },
  { key: 'service_contract', label: 'Service Contract No.' },
  { key: 'edi_ref', label: 'EDI Reference' },
  { key: 'customer_ref', label: 'Customer Reference' },
  { key: 'po_no', label: 'PO Number' },
  { key: 'freight_terms', label: 'Freight Payment Terms', section: 'ROUTING & VOYAGE' },
  { key: 'payable_at', label: 'Freight Payable At' },
  { key: 'place_origin', label: 'Place of Origin / Receipt' },
  { key: 'pol', label: 'Port of Loading (POL)' },
  { key: 'pod', label: 'Port of Discharge (POD)' },
  { key: 'final_dest', label: 'Final Destination' },
  { key: 'vessel', label: 'Vessel Name' },
  { key: 'voyage_no', label: 'Voyage No.' },
  { key: 'haulage_pol', label: 'Haulage at POL' },
  { key: 'gate_in', label: 'Gate-In Terminal / Depot' },
  { key: 'gate_contact', label: 'Terminal / Depot Contact' },
  { key: 'cargo_mode', label: 'Cargo Mode (FCL / LCL)', section: 'CARGO & EQUIPMENT' },
  { key: 'container_type', label: 'Container Type' },
  { key: 'qty', label: 'Container Quantity' },
  { key: 'cbm', label: 'Volume (CBM)' },
  { key: 'cargo_desc', label: 'Cargo Description' },
  { key: 'packages', label: 'Packages & Kind' },
  { key: 'hs_code', label: 'HS Code' },
  { key: 'gross_weight', label: 'Gross Weight (KG)' },
  { key: 'net_weight', label: 'Net Weight (KG)' },
  { key: 'marks', label: 'Marks & Numbers' },
  { key: 'imo_haz', label: 'IMO / Haz Containers Count', section: 'DANGEROUS GOODS & SPECIAL' },
  { key: 'imo_class', label: 'IMO Hazard Class' },
  { key: 'un_no', label: 'UN Number' },
  { key: 'packing_group', label: 'Packing Group' },
  { key: 'flash_point', label: 'Flash Point' },
  { key: 'reefer', label: 'Reefer Containers Count' },
  { key: 'soc', label: 'SOC Containers Count' },
  { key: 'first_receiving', label: 'First Receiving Date', section: 'CUT-OFF DATES & NOTES' },
  { key: 'cutoff_dry', label: 'Dry Cut-Off Date' },
  { key: 'si_cutoff', label: 'SI Cut-Off Date' },
  { key: 'vgm_cutoff', label: 'VGM (SOLAS) Cut-Off Date' },
  { key: 'notes', label: 'Special Instructions / Declaration Notes' },
];

// Append the full export data set (shipper address, customs, B/L, DG, declaration...)
const BASE_DOCX_KEYS = new Set(DOCX_FIELD_ROWS.map((r) => r.key));
SI_FIELDS.filter((f) => f.kind !== 'checkbox' && !BASE_DOCX_KEYS.has(f.key)).forEach((f, i) => {
  DOCX_FIELD_ROWS.push({ key: f.key, label: f.label, section: i === 0 ? 'ADDITIONAL EXPORT DATA' : undefined });
});

function buildTableRowXml(label: string, value: string, isHeader = false): string {
  const fill = isHeader ? '0F4C75' : 'F4F8FB';
  const textColor = isHeader ? 'FFFFFF' : '10263A';
  const bold = isHeader ? '<w:b/>' : '';
  return `
    <w:tr>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="3600" w:type="dxa"/>
          <w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>
        </w:tcPr>
        <w:p>
          <w:r>
            <w:rPr><w:b/><w:color w:val="${textColor}"/><w:sz w:val="20"/></w:rPr>
            <w:t xml:space="preserve">${escapeXml(label)}</w:t>
          </w:r>
        </w:p>
      </w:tc>
      <w:tc>
        <w:tcPr>
          <w:tcW w:w="5600" w:type="dxa"/>
          ${isHeader ? `<w:shd w:val="clear" w:color="auto" w:fill="${fill}"/>` : ''}
        </w:tcPr>
        <w:p>
          <w:r>
            <w:rPr>${bold}<w:color w:val="${isHeader ? 'FFFFFF' : '000000'}"/><w:sz w:val="20"/></w:rPr>
            <w:t xml:space="preserve">${escapeXml(value)}</w:t>
          </w:r>
        </w:p>
      </w:tc>
    </w:tr>`;
}

export async function generateShippingDocxBlob(
  data: Partial<ShippingInstructionDoc>,
  companyName = 'ShipERP Lines Ltd.'
): Promise<Blob> {
  const zip = new JSZip();

  const title =
    data.doc_type === 'shipping_declaration'
      ? 'SHIPPING DECLARATION FORM'
      : 'SHIPPING INSTRUCTION (SI) FORM';

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;

  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const rowsXml = DOCX_FIELD_ROWS.map((row) => {
    const rawVal = data[row.key];
    const displayVal =
      rawVal === undefined || rawVal === null
        ? ''
        : row.key === 'doc_type'
        ? rawVal === 'shipping_declaration'
          ? 'Shipping Declaration'
          : 'Shipping Instruction'
        : DOCX_DATE_KEYS.has(row.key)
        ? fmtDate(String(rawVal))
        : String(rawVal);

    const sectionRow = row.section
      ? buildTableRowXml(row.section, 'Fill or update values in the right column', true)
      : '';
    return sectionRow + buildTableRowXml(row.label, displayVal, false);
  }).join('');

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    <w:p>
      <w:pPr><w:spacing w:after="80"/></w:pPr>
      <w:r>
        <w:rPr><w:b/><w:color w:val="0B2A45"/><w:sz w:val="32"/></w:rPr>
        <w:t>${escapeXml(companyName)} — ${escapeXml(title)}</w:t>
      </w:r>
    </w:p>
    <w:p>
      <w:pPr><w:spacing w:after="200"/></w:pPr>
      <w:r>
        <w:rPr><w:color w:val="5A7083"/><w:sz w:val="18"/></w:rPr>
        <w:t>Complete or edit the fields below and upload this .docx file directly into ShipERP Bookings to auto-fill and create your booking.</w:t>
      </w:r>
    </w:p>
    <w:tbl>
      <w:tblPr>
        <w:tblW w:w="9200" w:type="dxa"/>
        <w:tblBorders>
          <w:top w:val="single" w:sz="6" w:space="0" w:color="B0C4D4"/>
          <w:left w:val="single" w:sz="6" w:space="0" w:color="B0C4D4"/>
          <w:bottom w:val="single" w:sz="6" w:space="0" w:color="B0C4D4"/>
          <w:right w:val="single" w:sz="6" w:space="0" w:color="B0C4D4"/>
          <w:insideH w:val="single" w:sz="4" w:space="0" w:color="D5E0E9"/>
          <w:insideV w:val="single" w:sz="4" w:space="0" w:color="D5E0E9"/>
        </w:tblBorders>
      </w:tblPr>
      ${rowsXml}
    </w:tbl>
    <w:p>
      <w:pPr><w:spacing w:before="200"/></w:pPr>
      <w:r>
        <w:rPr><w:i/><w:color w:val="5A7083"/><w:sz w:val="18"/></w:rPr>
        <w:t>Shipper Declaration: We certify that the cargo particulars, weights, and dangerous goods classifications stated above are true and accurate.</w:t>
      </w:r>
    </w:p>
  </w:body>
</w:document>`;

  zip.file('[Content_Types].xml', contentTypesXml);
  zip.folder('_rels')?.file('.rels', relsXml);
  zip.folder('word')?.file('document.xml', documentXml);

  return zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}

export async function downloadShippingDocx(
  data: Partial<ShippingInstructionDoc>,
  companyName?: string,
  filename?: string
): Promise<void> {
  const blob = await generateShippingDocxBlob(data, companyName);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const prefix =
    data.doc_type === 'shipping_declaration' ? 'Shipping_Declaration' : 'Shipping_Instruction';
  a.href = url;
  a.download = filename || `${prefix}_${data.no || new Date().toISOString().slice(0, 10)}.docx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

const FIELD_ALIASES: Array<{ key: keyof ShippingInstructionDoc; aliases: string[] }> = [
  { key: 'doc_type', aliases: ['document type', 'doc type', 'form type'] },
  { key: 'no', aliases: ['si / declaration ref no', 'si ref', 'declaration ref', 'si no'] },
  { key: 'service', aliases: ['service type', 'service'] },
  { key: 'customer', aliases: ['client / merchant (customer)', 'client / merchant', 'customer', 'client', 'merchant', 'booking party'] },
  { key: 'shipper_name', aliases: ['shipper name', 'shipper', 'exporter'] },
  { key: 'consignee', aliases: ['consignee', 'importer'] },
  { key: 'notify_party', aliases: ['notify party', 'notify'] },
  { key: 'requestor', aliases: ['requestor / contact person', 'requestor', 'contact person', 'contact'] },
  { key: 'service_contract', aliases: ['service contract no', 'service contract', 'contract no'] },
  { key: 'edi_ref', aliases: ['edi reference', 'edi ref'] },
  { key: 'customer_ref', aliases: ['customer reference', 'customer ref', 'shipper ref'] },
  { key: 'po_no', aliases: ['po number', 'po no', 'purchase order'] },
  { key: 'freight_terms', aliases: ['freight payment terms', 'freight terms', 'payment terms'] },
  { key: 'payable_at', aliases: ['freight payable at', 'payable at'] },
  { key: 'place_origin', aliases: ['place of origin / receipt', 'place of origin', 'place of receipt'] },
  { key: 'pol', aliases: ['port of loading (pol)', 'port of loading', 'pol'] },
  { key: 'pod', aliases: ['port of discharge (pod)', 'port of discharge', 'pod'] },
  { key: 'final_dest', aliases: ['final destination', 'place of delivery'] },
  { key: 'vessel', aliases: ['vessel name', 'vessel'] },
  { key: 'voyage_no', aliases: ['voyage no', 'voyage number', 'voyage'] },
  { key: 'haulage_pol', aliases: ['haulage at pol', 'haulage'] },
  { key: 'gate_in', aliases: ['gate-in terminal / depot', 'gate-in terminal', 'terminal', 'depot'] },
  { key: 'gate_contact', aliases: ['terminal / depot contact', 'gate contact', 'depot contact'] },
  { key: 'cargo_mode', aliases: ['cargo mode (fcl / lcl)', 'cargo mode', 'mode'] },
  { key: 'container_type', aliases: ['container type', 'equipment type', 'container size'] },
  { key: 'qty', aliases: ['container quantity', 'quantity', 'qty', 'containers'] },
  { key: 'cbm', aliases: ['volume (cbm)', 'volume', 'cbm'] },
  { key: 'cargo_desc', aliases: ['cargo description', 'description of goods', 'commodity', 'goods description'] },
  { key: 'packages', aliases: ['packages & kind', 'packages', 'no of packages'] },
  { key: 'hs_code', aliases: ['hs code', 'tariff code'] },
  { key: 'gross_weight', aliases: ['gross weight (kg)', 'gross weight'] },
  { key: 'net_weight', aliases: ['net weight (kg)', 'net weight'] },
  { key: 'marks', aliases: ['marks & numbers', 'marks and numbers', 'marks'] },
  { key: 'imo_haz', aliases: ['imo / haz containers count', 'imo / haz', 'haz containers', 'dangerous goods count'] },
  { key: 'imo_class', aliases: ['imo hazard class', 'imo class', 'imdg class'] },
  { key: 'un_no', aliases: ['un number', 'un no'] },
  { key: 'packing_group', aliases: ['packing group', 'pg'] },
  { key: 'flash_point', aliases: ['flash point'] },
  { key: 'reefer', aliases: ['reefer containers count', 'reefer'] },
  { key: 'soc', aliases: ['soc containers count', 'soc'] },
  { key: 'first_receiving', aliases: ['first receiving date/time', 'first receiving date', 'first receiving'] },
  { key: 'cutoff_dry', aliases: ['dry cut-off date/time', 'dry cut-off date', 'dry cut-off', 'dry cutoff'] },
  { key: 'si_cutoff', aliases: ['si cut-off date/time', 'si cut-off date', 'si cut-off', 'si cutoff'] },
  { key: 'vgm_cutoff', aliases: ['vgm (solas) cut-off date/time', 'vgm (solas) cut-off date', 'vgm cut-off', 'vgm cutoff'] },
  { key: 'notes', aliases: ['special instructions / declaration notes', 'special instructions', 'declaration notes', 'notes', 'remarks'] },
];

function normalizeLabel(s: string): string {
  return s
    .toLowerCase()
    .replace(/[.:*]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchAliasKey(rawLabel: string): keyof ShippingInstructionDoc | null {
  const norm = normalizeLabel(rawLabel);
  if (!norm) return null;
  const exact = SI_FIELDS.find((f) => normalizeLabel(f.label) === norm);
  if (exact) return exact.key;
  for (const item of FIELD_ALIASES) {
    if (item.aliases.some((alias) => norm === alias || norm.includes(alias))) {
      return item.key;
    }
  }
  return null;
}

function getElementText(el: Element): string {
  const texts: string[] = [];
  const walker = el.ownerDocument.createTreeWalker(el, NodeFilter.SHOW_ELEMENT);
  let node: Node | null = walker.currentNode;
  while (node) {
    const elem = node as Element;
    if (elem.localName === 't') {
      texts.push(elem.textContent || '');
    } else if (elem.localName === 'br') {
      texts.push('\n');
    }
    node = walker.nextNode();
  }
  return texts.join('').trim();
}

export interface ParsedShippingDocxResult {
  docType: 'shipping_instruction' | 'shipping_declaration';
  fields: Partial<ShippingInstructionDoc>;
  matchedKeys: string[];
  rawText: string;
}

export async function parseShippingDocx(file: File): Promise<ParsedShippingDocxResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('Invalid .docx file: word/document.xml not found.');
  }

  const xmlStr = await docEntry.async('text');
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlStr, 'application/xml');

  const fields: Record<string, any> = {};
  const matchedKeys: string[] = [];
  const rawLines: string[] = [];

  // 1. Parse table rows (<w:tr>)
  const rows = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => el.localName === 'tr');
  for (const row of rows) {
    const cells = Array.from(row.children).filter((el) => el.localName === 'tc');
    if (cells.length >= 2) {
      const labelText = getElementText(cells[0]);
      const valText = getElementText(cells[1]);
      rawLines.push(`${labelText}: ${valText}`);
      if (!valText || valText.toLowerCase().includes('fill or update values')) continue;

      const key = matchAliasKey(labelText);
      if (key) {
        fields[key] = DOCX_DATE_KEYS.has(key) ? parseDmy(valText) || valText : valText;
        if (!matchedKeys.includes(key)) matchedKeys.push(key);
      }
    }
  }

  // 2. Parse paragraphs (<w:p>) with "Key: Value" format outside or inside tables
  const paragraphs = Array.from(xmlDoc.getElementsByTagName('*')).filter((el) => el.localName === 'p');
  for (const p of paragraphs) {
    const line = getElementText(p);
    if (!line) continue;
    rawLines.push(line);
    const colonIdx = line.indexOf(':');
    if (colonIdx > 1 && colonIdx < 48) {
      const labelPart = line.slice(0, colonIdx);
      const valPart = line.slice(colonIdx + 1).trim();
      if (!valPart) continue;
      const key = matchAliasKey(labelPart);
      if (key && !fields[key]) {
        fields[key] = DOCX_DATE_KEYS.has(key) ? parseDmy(valPart) || valPart : valPart;
        if (!matchedKeys.includes(key)) matchedKeys.push(key);
      }
    }
  }

  // Normalize typed values
  const rawText = rawLines.join('\n');
  let docType: 'shipping_instruction' | 'shipping_declaration' = 'shipping_instruction';
  if (
    String(fields.doc_type || '').toLowerCase().includes('declaration') ||
    rawText.toLowerCase().includes('shipping declaration')
  ) {
    docType = 'shipping_declaration';
  }
  fields.doc_type = docType;

  if (fields.service) {
    fields.service = String(fields.service).toLowerCase().includes('charter') ? 'charter' : 'liner';
  }
  if (fields.freight_terms) {
    fields.freight_terms = String(fields.freight_terms).toLowerCase().includes('collect')
      ? 'collect'
      : 'prepaid';
  }
  if (fields.cargo_mode) {
    fields.cargo_mode = String(fields.cargo_mode).toLowerCase().includes('lcl') ? 'lcl' : 'fcl';
  }
  if (fields.qty !== undefined) {
    fields.qty = Math.max(1, parseInt(String(fields.qty), 10) || 1);
  }
  if (fields.cbm !== undefined) {
    fields.cbm = Math.max(1, parseFloat(String(fields.cbm)) || 1);
  }
  if (fields.imo_haz !== undefined) {
    fields.imo_haz = parseInt(String(fields.imo_haz), 10) || 0;
  }
  if (fields.reefer !== undefined) {
    fields.reefer = parseInt(String(fields.reefer), 10) || 0;
  }
  if (fields.soc !== undefined) {
    fields.soc = parseInt(String(fields.soc), 10) || 0;
  }

  return {
    docType,
    fields: fields as Partial<ShippingInstructionDoc>,
    matchedKeys,
    rawText,
  };
}
