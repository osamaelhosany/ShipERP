/**
 * Single source of truth for the export Shipping Instruction / Shipping Declaration
 * data set: field catalogue (labels EN/AR, section, input kind, mandatory rules),
 * and validation. Used by the SI screen, the fillable PDF form and the PDF import.
 */
import { ShippingInstructionDoc, SiContainerLine } from '../types/erp';
import { IMDG_CLASSES, PORTS_LIST, VESSELS_LIST } from '../services/db';

export type SiDocType = 'shipping_instruction' | 'shipping_declaration';
export type SiData = Partial<ShippingInstructionDoc>;

export type SiSectionId =
  | 'general'
  | 'shipper'
  | 'consignee'
  | 'notify'
  | 'routing'
  | 'freight'
  | 'cargo'
  | 'containers'
  | 'customs'
  | 'special'
  | 'vgm'
  | 'line'
  | 'declaration';

export const SI_SECTIONS: Array<{ id: SiSectionId; title: string; titleAr: string }> = [
  { id: 'general', title: 'Booking Party & References', titleAr: 'العميل والمراجع' },
  { id: 'shipper', title: 'Shipper / Exporter', titleAr: 'الشاحن / المصدّر' },
  { id: 'consignee', title: 'Consignee', titleAr: 'المرسل إليه' },
  { id: 'notify', title: 'Notify Party', titleAr: 'جهة الإخطار' },
  { id: 'routing', title: 'Routing & Vessel', titleAr: 'خط السير والباخرة' },
  { id: 'freight', title: 'Freight & Bill of Lading', titleAr: 'النولون وبوليصة الشحن' },
  { id: 'cargo', title: 'Cargo Particulars', titleAr: 'بيانات البضاعة' },
  { id: 'containers', title: 'Containers, Seals & Weights', titleAr: 'الحاويات والأختام والأوزان' },
  { id: 'customs', title: 'Egyptian Customs & Commercial Documents', titleAr: 'الجمارك المصرية والمستندات التجارية' },
  { id: 'special', title: 'Reefer & Dangerous Goods', titleAr: 'المبردات والبضائع الخطرة' },
  { id: 'vgm', title: 'VGM (SOLAS)', titleAr: 'الوزن الإجمالي المعتمد VGM' },
  { id: 'line', title: 'Line Use Only: Terminal & Cut-offs', titleAr: 'خاص بالخط الملاحي: المحطة ومواعيد القفل' },
  { id: 'declaration', title: 'Shipper Declaration', titleAr: 'إقرار الشاحن' },
];

export type SiFieldKind =
  | 'text'
  | 'textarea'
  | 'number'
  | 'date'
  | 'datetime'
  | 'select'
  | 'port'
  | 'vessel'
  | 'imo'
  | 'checkbox';

export interface SiFieldDef {
  key: keyof ShippingInstructionDoc;
  label: string;
  labelAr: string;
  section: SiSectionId;
  kind: SiFieldKind;
  options?: Array<{ value: string; label: string }>;
  /** true = always mandatory; function = conditionally mandatory */
  required?: boolean | ((d: SiData) => boolean);
  /** Included in the customer's blank PDF form (default true). */
  customer?: boolean;
  placeholder?: string;
  /** Grid columns to span (of 4). */
  span?: 1 | 2 | 4;
}

export const CONTAINER_TYPES = [
  '20GP',
  '40GP',
  '40HC',
  '45HC',
  '20RF',
  '40RH',
  '20OT',
  '40OT',
  '20FR',
  '40FR',
  '20TK',
];

export const REEFER_TYPES = ['20RF', '40RH'];

export const PACKAGE_KINDS = [
  'CARTONS',
  'PALLETS',
  'BAGS',
  'BALES',
  'DRUMS',
  'CASES',
  'CRATES',
  'BOXES',
  'BUNDLES',
  'ROLLS',
  'PIECES',
  'BULK',
];

const opt = (pairs: Array<[string, string]>) => pairs.map(([value, label]) => ({ value, label }));

export const hasDangerousGoods = (d: SiData) => !!(d.imo_class && String(d.imo_class).trim());
export const hasReefer = (d: SiData) =>
  (d.containers || []).some((c) => REEFER_TYPES.includes(c.container_type)) ||
  REEFER_TYPES.includes(String(d.container_type || ''));
const isFcl = (d: SiData) => (d.cargo_mode || 'fcl') === 'fcl';
const isDeclaration = (d: SiData) => d.doc_type === 'shipping_declaration';

export const SI_FIELDS: SiFieldDef[] = [
  // General
  {
    key: 'service',
    label: 'Service Type',
    labelAr: 'نوع الخدمة',
    section: 'general',
    kind: 'select',
    options: opt([
      ['liner', 'Liner (Containerized)'],
      ['charter', 'Charter Party'],
    ]),
    required: true,
  },
  { key: 'customer', label: 'Booking Party / Client', labelAr: 'العميل (طالب الحجز)', section: 'general', kind: 'text', required: true },
  { key: 'requestor', label: 'Contact Person (name, phone, email)', labelAr: 'مسؤول التواصل', section: 'general', kind: 'text', required: true },
  { key: 'customer_ref', label: 'Shipper Reference', labelAr: 'مرجع الشاحن', section: 'general', kind: 'text' },
  { key: 'po_no', label: 'PO Number', labelAr: 'رقم أمر الشراء', section: 'general', kind: 'text' },
  { key: 'service_contract', label: 'Service Contract / Quotation No.', labelAr: 'رقم العقد / عرض السعر', section: 'general', kind: 'text' },
  { key: 'edi_ref', label: 'Booking / EDI Reference', labelAr: 'مرجع الحجز', section: 'general', kind: 'text', customer: false },

  // Shipper
  { key: 'shipper_name', label: 'Shipper / Exporter Name', labelAr: 'اسم الشاحن / المصدّر', section: 'shipper', kind: 'text', required: true, span: 2 },
  { key: 'shipper_contact', label: 'Shipper Phone / Email', labelAr: 'تليفون / بريد', section: 'shipper', kind: 'text', required: true, span: 2 },
  { key: 'shipper_address', label: 'Shipper Full Address', labelAr: 'العنوان بالكامل', section: 'shipper', kind: 'textarea', required: true, span: 2 },
  { key: 'shipper_tax_id', label: 'Tax Registration No.', labelAr: 'رقم التسجيل الضريبي', section: 'shipper', kind: 'text', required: true },
  { key: 'shipper_exporter_reg', label: 'Exporters Register No.', labelAr: 'رقم سجل المصدرين', section: 'shipper', kind: 'text', required: true },

  // Consignee
  { key: 'consignee', label: 'Consignee Name (or "TO ORDER")', labelAr: 'اسم المرسل إليه', section: 'consignee', kind: 'text', required: true, span: 2 },
  { key: 'consignee_contact', label: 'Consignee Phone / Email', labelAr: 'تليفون / بريد', section: 'consignee', kind: 'text', span: 2 },
  { key: 'consignee_address', label: 'Consignee Full Address', labelAr: 'العنوان بالكامل', section: 'consignee', kind: 'textarea', required: true, span: 2 },
  { key: 'consignee_tax_id', label: 'Tax / VAT / EORI No.', labelAr: 'الرقم الضريبي للمستورد', section: 'consignee', kind: 'text', span: 2 },

  // Notify
  { key: 'notify_party', label: 'Notify Party Name (or "SAME AS CONSIGNEE")', labelAr: 'جهة الإخطار', section: 'notify', kind: 'text', required: true, span: 2 },
  { key: 'notify_contact', label: 'Notify Phone / Email', labelAr: 'تليفون / بريد', section: 'notify', kind: 'text', span: 2 },
  { key: 'notify_address', label: 'Notify Full Address', labelAr: 'العنوان', section: 'notify', kind: 'textarea', span: 4 },

  // Routing
  { key: 'place_origin', label: 'Place of Receipt', labelAr: 'مكان الاستلام', section: 'routing', kind: 'text' },
  { key: 'pol', label: 'Port of Loading (POL)', labelAr: 'ميناء الشحن', section: 'routing', kind: 'port', required: true },
  { key: 'transshipment_port', label: 'Transshipment Port', labelAr: 'ميناء المسافنة', section: 'routing', kind: 'text' },
  { key: 'pod', label: 'Port of Discharge (POD)', labelAr: 'ميناء التفريغ', section: 'routing', kind: 'port', required: true },
  { key: 'final_dest', label: 'Place of Delivery / Final Destination', labelAr: 'الوجهة النهائية', section: 'routing', kind: 'text', required: true },
  { key: 'vessel', label: 'Vessel', labelAr: 'الباخرة', section: 'routing', kind: 'vessel', required: true },
  { key: 'voyage_no', label: 'Voyage No.', labelAr: 'رقم الرحلة', section: 'routing', kind: 'text', required: true },
  { key: 'etd', label: 'ETD (YYYY-MM-DD)', labelAr: 'تاريخ الإبحار المتوقع', section: 'routing', kind: 'date' },
  {
    key: 'haulage_pol',
    label: 'Haulage at POL',
    labelAr: 'النقل الداخلي',
    section: 'routing',
    kind: 'select',
    options: opt([
      ['Merchant Haulage', 'Merchant Haulage'],
      ['Carrier Haulage', 'Carrier Haulage'],
    ]),
  },

  // Freight & B/L
  {
    key: 'freight_terms',
    label: 'Freight Terms',
    labelAr: 'شروط سداد النولون',
    section: 'freight',
    kind: 'select',
    options: opt([
      ['prepaid', 'Prepaid'],
      ['collect', 'Collect'],
    ]),
    required: true,
  },
  { key: 'payable_at', label: 'Freight Payable At', labelAr: 'مكان سداد النولون', section: 'freight', kind: 'text', required: true },
  {
    key: 'incoterms',
    label: 'Incoterms 2020',
    labelAr: 'شروط التسليم',
    section: 'freight',
    kind: 'select',
    options: opt(['EXW', 'FCA', 'FAS', 'FOB', 'CFR', 'CIF', 'CPT', 'CIP', 'DAP', 'DPU', 'DDP'].map((x) => [x, x])),
    required: true,
  },
  {
    key: 'bl_type',
    label: 'B/L Type',
    labelAr: 'نوع البوليصة',
    section: 'freight',
    kind: 'select',
    options: opt([
      ['original', 'Original B/L'],
      ['seaway_bill', 'Sea Waybill'],
      ['telex_release', 'Telex Release'],
    ]),
    required: true,
  },
  { key: 'bl_originals', label: 'No. of Original B/Ls', labelAr: 'عدد الأصول', section: 'freight', kind: 'number', placeholder: '3' },
  { key: 'bl_copies', label: 'No. of Copies', labelAr: 'عدد الصور', section: 'freight', kind: 'number' },
  { key: 'bl_issue_place', label: 'B/L Place of Issue', labelAr: 'مكان إصدار البوليصة', section: 'freight', kind: 'text' },

  // Cargo
  {
    key: 'cargo_mode',
    label: 'Cargo Mode',
    labelAr: 'نوع الشحن',
    section: 'cargo',
    kind: 'select',
    options: opt([
      ['fcl', 'FCL'],
      ['lcl', 'LCL'],
    ]),
    required: true,
  },
  { key: 'hs_code', label: 'HS Code(s), comma separated', labelAr: 'البند الجمركي HS', section: 'cargo', kind: 'text', required: true },
  { key: 'packages', label: 'Total No. of Packages', labelAr: 'إجمالي عدد الطرود', section: 'cargo', kind: 'number', required: true },
  { key: 'package_kind', label: 'Kind of Packages', labelAr: 'نوع الطرود', section: 'cargo', kind: 'select', options: opt(PACKAGE_KINDS.map((x) => [x, x])), required: true },
  { key: 'cargo_desc', label: 'Description of Goods (as on B/L)', labelAr: 'وصف البضاعة', section: 'cargo', kind: 'textarea', required: true, span: 2 },
  { key: 'marks', label: 'Marks & Numbers', labelAr: 'العلامات والأرقام', section: 'cargo', kind: 'textarea', required: true, span: 2 },
  { key: 'gross_weight', label: 'Total Gross Weight (KG)', labelAr: 'الوزن القائم (كجم)', section: 'cargo', kind: 'number', required: true },
  { key: 'net_weight', label: 'Total Net Weight (KG)', labelAr: 'الوزن الصافي (كجم)', section: 'cargo', kind: 'number', required: true },
  { key: 'cbm', label: 'Total Volume (CBM)', labelAr: 'الحجم (م3)', section: 'cargo', kind: 'number', required: true },
  { key: 'cargo_value', label: 'Cargo Value', labelAr: 'قيمة البضاعة', section: 'cargo', kind: 'number' },
  {
    key: 'cargo_currency',
    label: 'Currency',
    labelAr: 'العملة',
    section: 'cargo',
    kind: 'select',
    options: opt(['USD', 'EUR', 'EGP', 'GBP', 'SAR', 'AED', 'CNY'].map((x) => [x, x])),
  },

  // Customs
  { key: 'customs_decl_no', label: 'Export Customs Declaration No.', labelAr: 'رقم البيان الجمركي (صادر)', section: 'customs', kind: 'text', required: true },
  { key: 'customs_decl_date', label: 'Declaration Date (YYYY-MM-DD)', labelAr: 'تاريخ البيان', section: 'customs', kind: 'date' },
  { key: 'customs_broker', label: 'Customs Broker', labelAr: 'المستخلص الجمركي', section: 'customs', kind: 'text' },
  { key: 'invoice_no', label: 'Commercial Invoice No.', labelAr: 'رقم الفاتورة التجارية', section: 'customs', kind: 'text', required: true },
  { key: 'invoice_date', label: 'Invoice Date (YYYY-MM-DD)', labelAr: 'تاريخ الفاتورة', section: 'customs', kind: 'date' },
  { key: 'cert_origin_no', label: 'Certificate of Origin No.', labelAr: 'رقم شهادة المنشأ', section: 'customs', kind: 'text' },
  { key: 'export_license_no', label: 'Export License / Permit No.', labelAr: 'رقم رخصة / موافقة التصدير', section: 'customs', kind: 'text' },
  { key: 'acid_no', label: 'ACID No. (if applicable)', labelAr: 'رقم ACID (إن وجد)', section: 'customs', kind: 'text' },
  { key: 'ucr_no', label: 'UCR No.', labelAr: 'رقم UCR', section: 'customs', kind: 'text' },

  // Special cargo
  { key: 'temperature', label: 'Reefer Set Temp (°C)', labelAr: 'درجة الحرارة', section: 'special', kind: 'number', required: hasReefer },
  { key: 'ventilation', label: 'Ventilation (CBM/h)', labelAr: 'التهوية', section: 'special', kind: 'text' },
  { key: 'humidity', label: 'Humidity (%)', labelAr: 'الرطوبة', section: 'special', kind: 'text' },
  { key: 'soc', label: 'No. of SOC Containers', labelAr: 'حاويات ملك الشاحن', section: 'special', kind: 'number' },
  { key: 'imo_class', label: 'IMDG Class (blank = non-hazardous)', labelAr: 'درجة الخطورة IMDG', section: 'special', kind: 'imo', span: 2 },
  { key: 'un_no', label: 'UN No.', labelAr: 'رقم UN', section: 'special', kind: 'text', required: hasDangerousGoods },
  {
    key: 'packing_group',
    label: 'Packing Group',
    labelAr: 'مجموعة التعبئة',
    section: 'special',
    kind: 'select',
    options: opt([
      ['I', 'I'],
      ['II', 'II'],
      ['III', 'III'],
      ['N/A', 'N/A'],
    ]),
    required: hasDangerousGoods,
  },
  { key: 'proper_shipping_name', label: 'Proper Shipping Name', labelAr: 'الاسم الرسمي للمادة', section: 'special', kind: 'text', required: hasDangerousGoods, span: 2 },
  { key: 'flash_point', label: 'Flash Point (°C)', labelAr: 'نقطة الوميض', section: 'special', kind: 'text' },
  { key: 'ems_no', label: 'EmS No.', labelAr: 'رقم EmS', section: 'special', kind: 'text' },
  {
    key: 'marine_pollutant',
    label: 'Marine Pollutant',
    labelAr: 'ملوث بحري',
    section: 'special',
    kind: 'select',
    options: opt([
      ['no', 'No'],
      ['yes', 'Yes'],
    ]),
  },
  { key: 'dg_emergency_contact', label: '24h Emergency Contact', labelAr: 'رقم الطوارئ 24 ساعة', section: 'special', kind: 'text', required: hasDangerousGoods },

  // VGM
  {
    key: 'vgm_method',
    label: 'VGM Method',
    labelAr: 'طريقة تحديد VGM',
    section: 'vgm',
    kind: 'select',
    options: opt([
      ['method_1', 'Method 1 (weigh packed container)'],
      ['method_2', 'Method 2 (sum of contents + tare)'],
    ]),
    required: isFcl,
  },
  { key: 'vgm_responsible', label: 'VGM Responsible Person', labelAr: 'المسؤول عن VGM', section: 'vgm', kind: 'text', required: isFcl },

  // Line use only
  { key: 'gate_in', label: 'Gate-In Terminal / Depot', labelAr: 'محطة / ساحة الدخول', section: 'line', kind: 'text', customer: false },
  { key: 'gate_contact', label: 'Terminal Contact', labelAr: 'تواصل المحطة', section: 'line', kind: 'text', customer: false },
  { key: 'first_receiving', label: 'First Receiving', labelAr: 'أول استلام', section: 'line', kind: 'datetime', customer: false },
  { key: 'cutoff_dry', label: 'Dry Cut-Off', labelAr: 'قفل الجاف', section: 'line', kind: 'datetime', customer: false },
  { key: 'si_cutoff', label: 'SI Cut-Off', labelAr: 'قفل الـ SI', section: 'line', kind: 'datetime', customer: false },
  { key: 'vgm_cutoff', label: 'VGM Cut-Off', labelAr: 'قفل الـ VGM', section: 'line', kind: 'datetime', customer: false },

  // Declaration
  { key: 'declarant_name', label: 'Declarant Name', labelAr: 'اسم المقر', section: 'declaration', kind: 'text', required: true },
  { key: 'declarant_title', label: 'Title / Capacity', labelAr: 'الصفة', section: 'declaration', kind: 'text', required: isDeclaration },
  { key: 'declaration_place', label: 'Place', labelAr: 'المكان', section: 'declaration', kind: 'text' },
  { key: 'declaration_date', label: 'Date (YYYY-MM-DD)', labelAr: 'التاريخ', section: 'declaration', kind: 'date', required: true },
  { key: 'notes', label: 'Special Instructions / Remarks', labelAr: 'تعليمات خاصة / ملاحظات', section: 'declaration', kind: 'textarea', span: 4 },
  {
    key: 'declaration_confirmed',
    label:
      'I declare that the particulars above are true and correct, that the cargo is properly described, packed, marked and labelled, and that the VGM declared is accurate.',
    labelAr: 'أقر بأن البيانات أعلاه صحيحة وكاملة',
    section: 'declaration',
    kind: 'checkbox',
    required: true,
    span: 4,
  },
];

export const SI_FIELD_MAP: Record<string, SiFieldDef> = Object.fromEntries(
  SI_FIELDS.map((f) => [f.key as string, f])
);

export const isFieldRequired = (f: SiFieldDef, d: SiData): boolean =>
  typeof f.required === 'function' ? f.required(d) : !!f.required;

export const CONTAINER_COLUMNS: Array<{ key: keyof SiContainerLine; label: string; width: number }> = [
  { key: 'container_no', label: 'Container No.', width: 92 },
  { key: 'container_type', label: 'Type', width: 44 },
  { key: 'seal_no', label: 'Seal No.', width: 74 },
  { key: 'packages', label: 'Pkgs', width: 46 },
  { key: 'package_kind', label: 'Kind', width: 62 },
  { key: 'cargo_weight_kg', label: 'Cargo Gross KG', width: 72 },
  { key: 'tare_weight_kg', label: 'Tare KG', width: 56 },
  { key: 'cbm', label: 'CBM', width: 46 },
];

export const emptyContainer = (id: string, type = '40HC'): SiContainerLine => ({
  id,
  container_no: '',
  container_type: type,
  seal_no: '',
  packages: '',
  package_kind: '',
  cargo_weight_kg: '',
  tare_weight_kg: '',
  cbm: '',
});

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

const ISO_LETTER_VALUES: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  let v = 10;
  for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ') {
    if (v % 11 === 0) v++;
    map[ch] = v++;
  }
  return map;
})();

/** ISO 6346 container number check (format + check digit). */
export function checkContainerNo(raw: string): 'ok' | 'format' | 'check_digit' {
  const s = raw.replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z]{3}[UJZR]\d{7}$/.test(s)) return 'format';
  let sum = 0;
  for (let i = 0; i < 10; i++) {
    const ch = s[i];
    const val = i < 4 ? ISO_LETTER_VALUES[ch] : Number(ch);
    sum += val * Math.pow(2, i);
  }
  const check = (sum % 11) % 10;
  return check === Number(s[10]) ? 'ok' : 'check_digit';
}

export const num = (v: unknown): number => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : NaN;
};

const isBlank = (v: unknown) => v === undefined || v === null || String(v).trim() === '' || v === false;

const isIsoDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v));

export interface SiValidationResult {
  /** Blocking errors keyed by field key, or `ctr.<index>.<col>` / `containers`. */
  errors: Record<string, string>;
  /** Non-blocking warnings. */
  warnings: string[];
  requiredTotal: number;
  requiredFilled: number;
}

export function validateSi(d: SiData): SiValidationResult {
  const errors: Record<string, string> = {};
  const warnings: string[] = [];
  let requiredTotal = 0;
  let requiredFilled = 0;

  for (const f of SI_FIELDS) {
    if (!isFieldRequired(f, d)) continue;
    requiredTotal++;
    const v = d[f.key];
    if (isBlank(v)) {
      errors[f.key as string] =
        f.kind === 'checkbox' ? 'Declaration must be confirmed / يجب تأكيد الإقرار' : 'Required / إجباري';
    } else {
      requiredFilled++;
    }
  }

  const setErr = (k: string, msg: string) => {
    if (!errors[k]) errors[k] = msg;
  };

  // Format checks
  if (d.hs_code && String(d.hs_code).trim()) {
    const bad = String(d.hs_code)
      .split(/[,;/\n]+/)
      .map((x) => x.replace(/[.\s]/g, ''))
      .filter(Boolean)
      .filter((x) => !/^\d{6,10}$/.test(x));
    if (bad.length) setErr('hs_code', `HS code must be 6–10 digits (${bad.join(', ')})`);
  }
  for (const k of ['gross_weight', 'net_weight', 'cbm', 'packages'] as const) {
    if (!isBlank(d[k]) && !(num(d[k]) > 0)) setErr(k, 'Must be a number greater than 0');
  }
  if (num(d.net_weight) > num(d.gross_weight)) {
    setErr('net_weight', 'Net weight cannot exceed gross weight');
  }
  if (d.pol && d.pod && d.pol === d.pod) setErr('pod', 'POD must differ from POL');
  for (const k of ['etd', 'customs_decl_date', 'invoice_date', 'declaration_date'] as const) {
    const v = String(d[k] || '').trim();
    if (v && !isIsoDate(v)) setErr(k, 'Use date format YYYY-MM-DD');
  }
  if (d.un_no && !/^(UN)?\s?\d{4}$/i.test(String(d.un_no).trim())) setErr('un_no', 'UN No. must be 4 digits');
  if (hasReefer(d) && !isBlank(d.temperature) && isNaN(num(d.temperature))) {
    setErr('temperature', 'Temperature must be a number');
  }

  // Containers
  const lines = (d.containers || []).filter(
    (c) => c.container_no || c.seal_no || c.cargo_weight_kg || c.packages || c.tare_weight_kg
  );
  if ((d.cargo_mode || 'fcl') === 'fcl' && d.service !== 'charter') {
    requiredTotal++;
    if (lines.length === 0) {
      errors.containers = 'Add at least one container with number, seal and weight / أضف حاوية واحدة على الأقل';
    } else {
      requiredFilled++;
    }
  }
  const seen = new Set<string>();
  (d.containers || []).forEach((c, i) => {
    const empty = !(c.container_no || c.seal_no || c.cargo_weight_kg || c.packages || c.tare_weight_kg);
    if (empty) return;
    const p = `ctr.${i}.`;
    if (!c.container_type) setErr(p + 'container_type', 'Required');
    if (!c.container_no) setErr(p + 'container_no', 'Required');
    else {
      const res = checkContainerNo(c.container_no);
      if (res === 'format') setErr(p + 'container_no', 'Format: 4 letters + 7 digits (e.g. MSCU1234565)');
      else if (res === 'check_digit') setErr(p + 'container_no', 'Invalid ISO 6346 check digit');
      const norm = c.container_no.replace(/[\s-]/g, '').toUpperCase();
      if (seen.has(norm)) setErr(p + 'container_no', 'Duplicate container number');
      seen.add(norm);
    }
    if (!c.seal_no) setErr(p + 'seal_no', 'Required');
    if (!(num(c.cargo_weight_kg) > 0)) setErr(p + 'cargo_weight_kg', 'Required (> 0)');
    if (!isBlank(c.tare_weight_kg) && !(num(c.tare_weight_kg) > 0)) setErr(p + 'tare_weight_kg', 'Must be > 0');
    if (!isBlank(c.packages) && !(num(c.packages) > 0)) setErr(p + 'packages', 'Must be > 0');
    if ((d.vgm_method || '') !== '' && isBlank(c.tare_weight_kg)) {
      setErr(p + 'tare_weight_kg', 'Tare required for VGM');
    }
  });

  // Cross-checks (warnings only)
  if (lines.length) {
    const sumW = lines.reduce((s, c) => s + (num(c.cargo_weight_kg) || 0), 0);
    const gw = num(d.gross_weight);
    if (gw > 0 && Math.abs(sumW - gw) / gw > 0.01) {
      warnings.push(
        `Container cargo weights total ${sumW.toLocaleString()} KG but declared gross weight is ${gw.toLocaleString()} KG.`
      );
    }
    const sumP = lines.reduce((s, c) => s + (num(c.packages) || 0), 0);
    const pk = num(d.packages);
    if (sumP > 0 && pk > 0 && sumP !== pk) {
      warnings.push(`Container packages total ${sumP} but declared total packages is ${pk}.`);
    }
  }
  if (d.freight_terms === 'prepaid' && d.incoterms && ['EXW', 'FCA', 'FAS', 'FOB'].includes(String(d.incoterms))) {
    warnings.push(`Freight is Prepaid but Incoterm ${d.incoterms} usually means freight Collect.`);
  }

  return { errors, warnings, requiredTotal, requiredFilled };
}

// ---------------------------------------------------------------------------
// Value normalisation for imported data (PDF / DOCX)
// ---------------------------------------------------------------------------

function fuzzyPick(value: string, list: string[]): string | null {
  const v = value.trim().toLowerCase();
  if (!v) return null;
  return (
    list.find((x) => x.toLowerCase() === v) ||
    list.find((x) => x.toLowerCase().includes(v) || v.includes(x.toLowerCase())) ||
    list.find((x) => x.toLowerCase().split(/\s+/).some((t) => t.length > 3 && v.includes(t))) ||
    null
  );
}

/** Normalises raw imported strings into the typed values the form expects. */
export function normalizeImported(raw: Record<string, string | boolean>): SiData {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw)) {
    const f = SI_FIELD_MAP[k];
    if (typeof v === 'boolean') {
      out[k] = v;
      continue;
    }
    const s = String(v ?? '').trim();
    if (!s) continue;
    if (!f) {
      out[k] = s;
      continue;
    }
    switch (f.kind) {
      case 'port':
        out[k] = fuzzyPick(s, PORTS_LIST) || s;
        break;
      case 'vessel':
        out[k] = fuzzyPick(s, VESSELS_LIST) || s;
        break;
      case 'imo':
        out[k] = fuzzyPick(s, IMDG_CLASSES) || s;
        break;
      case 'select': {
        const o = f.options || [];
        const hit =
          o.find((x) => x.value.toLowerCase() === s.toLowerCase()) ||
          o.find((x) => x.label.toLowerCase() === s.toLowerCase()) ||
          o.find((x) => s.toLowerCase().includes(x.value.toLowerCase().replace('_', ' ')));
        out[k] = hit ? hit.value : s;
        break;
      }
      case 'number':
        out[k] = s.replace(/,/g, '');
        break;
      default:
        out[k] = s;
    }
  }
  return out as SiData;
}
