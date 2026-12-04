import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { checkContainerNo, validateSi } from './siFields';
import { generateSiPdf, parseSiPdf } from './siPdf';

describe('checkContainerNo (ISO 6346)', () => {
  it('accepts a valid number and rejects bad format / check digit', () => {
    assert.equal(checkContainerNo('CSQU3054383'), 'ok');
    assert.equal(checkContainerNo('csqu 305438-3'), 'ok');
    assert.equal(checkContainerNo('CSQU3054384'), 'check_digit');
    assert.equal(checkContainerNo('CSQ3054383'), 'format');
  });
});

describe('validateSi', () => {
  it('flags missing mandatory fields and conditional DG fields', () => {
    const r = validateSi({ doc_type: 'shipping_instruction', imo_class: '3 Flammable liquids' });
    assert.ok(r.errors.shipper_name);
    assert.ok(r.errors.un_no);
    assert.ok(r.errors.containers);
    assert.ok(r.requiredFilled < r.requiredTotal);
  });

  it('validates formats and weights', () => {
    const r = validateSi({
      hs_code: '0805.10, 12',
      gross_weight: '100',
      net_weight: '200',
      booking_no: 'BKG-X',
      containers: [
        { id: '1', container_no: 'CSQU3054384', container_type: '40HC', seal_no: '', packages: '', package_kind: '', cargo_weight_kg: '', tare_weight_kg: '', cbm: '' },
      ],
    });
    assert.ok(String(r.errors.hs_code).includes('12'));
    assert.ok(r.errors.net_weight);
    assert.ok(String(r.errors.booking_no).includes('not found'));
    assert.ok(String(r.errors['ctr.0.container_no']).includes('check digit'));
    assert.ok(r.errors['ctr.0.seal_no']);
  });
});

describe('PDF form round trip', () => {
  it('reads back what the customer typed into the blank form', async () => {
    const blank = await generateSiPdf({ docType: 'shipping_declaration' });
    const doc = await PDFDocument.load(blank);
    const form = doc.getForm();
    form.getTextField('si.shipper_name').setText('Nile Agro Exports');
    form.getTextField('si.booking_no').setText('BKG-ALY-2026-00001');
    form.getDropdown('si.bl_type').select('Sea Waybill');
    form.getTextField('ctr.0.container_no').setText('csqu3054383');
    form.getTextField('ctr.0.cargo_weight_kg').setText('24,500');
    form.getCheckBox('si.declaration_confirmed').check();
    const parsed = await parseSiPdf(await doc.save());

    assert.equal(parsed.docType, 'shipping_declaration');
    assert.equal(parsed.fields.shipper_name, 'Nile Agro Exports');
    assert.equal(parsed.fields.booking_no, 'BKG-ALY-2026-00001');
    assert.equal(parsed.fields.bl_type, 'seaway_bill');
    assert.equal(parsed.fields.declaration_confirmed, true);
    assert.equal(parsed.fields.containers?.[0].container_no, 'CSQU3054383');
    assert.equal(parsed.fields.containers?.[0].cargo_weight_kg, '24500');
  });

  it('rejects a PDF without form fields', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    await assert.rejects(parseSiPdf(await doc.save()), /No ShipERP form fields/);
  });
});
