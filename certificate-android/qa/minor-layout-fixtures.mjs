/** Render real app PDFs in Chromium. All in-repo input is fictional QA data. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';

const base = process.env.CERT_BASE_URL || 'http://127.0.0.1:4173/certificates/';
const out = process.env.MINOR_PDF_OUT || 'certificate-android/qa-output/minor-layout';
const settings = {
  companyName: 'Sperin Services',
  reportAccent: '#1365cc',
};
const schema = { standard: 'BS 7671:2018+A4:2026' };
const realistic = {
  certificateNo: 'DEMO-MEIWC-NOT-FOR-ISSUE', clientName: 'Example Workshop Co.', completionDate: '2026-12-01',
  installationAddress: 'Demo Workshop\n42 Sample Lane\nExampletown', installationPostcode: 'ZZ1 1ZZ',
  description: 'Added one socket outlet to the existing workshop circuit. Reused the original protection and verified the altered circuit.',
  standardAmendedTo: '2026-04-15', departures: 'None', permittedExceptions: 'None',
  riskAssessmentAttached: 'No', existingDefects: 'No defects observed in the accessible equipment within scope.',
  earthingArrangement: 'TN-C-S (PME)', zdb: '0.19', earthingConductorAdequate: 'Yes',
  bondingWater: 'Yes', bondingGas: 'No', bondingOil: 'No', bondingSteel: 'Yes', bondingOther: 'No',
  bondingOtherDetail: '',
  dbReference: 'DB-DEMO-A', dbLocationType: 'Workshop entrance cupboard, metal consumer unit',
  circuitNo: '4', circuitDescription: 'Workshop east wall radial socket outlets', referenceMethod: 'C',
  liveCsa: '2.5', cpcCsa: '1.5', ocpdBs: 'BS EN 61009-1', ocpdType: 'B', ocpdRating: '20',
  breakingCapacity: '6', rcdBs: 'BS EN 61009-1', rcdType: 'A', rcdRating: '20', rcdIdn: '30',
  rcdDelay: '0', afddBs: 'N/A', afddRating: 'N/A', spdBs: 'BS EN IEC 61643-11', spdType: '2',
  r1r2: '0.38', r2: 'N/A', ringR1: 'N/A', ringRn: 'N/A', ringR2: 'N/A',
  irVoltage: '500', irLL: '231', irLE: '278', polarity: 'Yes', nominalVoltage: '230', maxZs: '2.19', zs: '0.54',
  rcdTime: '26.2', rcdButton: 'Yes', afddButton: 'N/A', spdFunction: 'Yes',
  engineerName: 'Avery Sample', forOnBehalfOf: 'Fictional Electrical Ltd',
  address: 'Example Office\n14 Test Road\nSampletown\nZZ2 2ZZ',
  signature: 'EXAMPLE TYPED SIGNATURE (NOT SIGNED)', position: 'Example electrician',
  declarationDate: '2026-12-01',
};
const longLines = (prefix, count, message) =>
  Array.from({ length: count }, (_, index) => prefix + String(index + 1).padStart(3, '0') + ' ' + message).join('\n');

function record(number, fields) {
  return { type: 'minor', number, fields, tables: {} };
}

const fixtures = {
  blank: { cert: record('', {}), worksheet: false },
  completed: { cert: record(realistic.certificateNo, realistic) },
  long: {
    cert: record('STRESS-MEIWC-NOT-FOR-ISSUE', {
      ...realistic,
      clientName: 'Westerly Assembly and Educational Workshop Holdings Community Property Services Limited',
      installationAddress: 'ADDRESS-BEGIN\nResearch and Development Annex\nRear workshop behind the large maintenance building\nPortcullis Way\nNorthern district\nADDRESS-END',
      description: longLines('DESCRIPTION', 37, 'Wrap this deliberately lengthy sentence describing the existing altered circuit and the extent carefully so no recorded text is lost.'),
      permittedExceptions: 'A deliberately long text value to exercise simultaneous cell expansion. '.repeat(8) + 'EXCEPTION-END',
      existingDefects: longLines('OBSERVATION', 34, 'Keep all observations and words at continuation boundaries, including this line with several extra words.'),
      circuitDescription: 'CIRCUIT-BEGIN ' + 'UnbrokenIdentifier'.repeat(25) + ' CIRCUIT-END',
      dbLocationType: 'Extended description of the switchgear cupboard and identification notes. '.repeat(4) + 'DB-END',
      engineerName: 'Names can wrap without ever replacing a separately captured signature',
      address: 'DECLARATION-ADDRESS-BEGIN\n' + longLines('OFFICE', 14, 'Complex building and detailed address lines') + '\nDECLARATION-ADDRESS-END',
      position: 'Example position with enough text to wrap as its surrounding rows grow',
      signature: 'TYPED-SIGNATURE-BEGIN Fictional test marker, not a signed certificate TYPED-SIGNATURE-END',
    }),
  },
  'approved-signature': {
    cert: { ...record('SIGNED-STRESS-NOT-FOR-ISSUE', { ...realistic, signature: '' }),
      signatureApprovedAt: '2026-12-02T10:00:00.000Z', signatureApprovedBy: 'Avery Sample' },
  },
  nonnumeric: {
    cert: record('TEXT-MEIWC-NOT-FOR-ISSUE', {
      ...realistic, signature: '', declarationAmendedTo: '2026-10-15',
      zdb: 'LIM', r1r2: 'Continuity checked; see recorded limitation', r2: 'LIM',
      ringR1: 'N/A', ringRn: 'LIM', ringR2: 'None', irVoltage: 'None', irLL: 'LIM',
      irLE: 'N/A', maxZs: 'LIM', zs: 'Not tested - no access', rcdTime: 'None',
      polarity: 'N/A', rcdButton: 'N/A', spdFunction: 'N/A',
    }),
  },
};
if (process.env.MINOR_PDF_INPUT) {
  // Private input and output remain outside a branch/CI artifact. Use the exact
  // source fields, and make a proof rather than infer an unreadable signature.
  const source = JSON.parse(await fs.readFile(process.env.MINOR_PDF_INPUT, 'utf8'));
  assert.equal(source.cert?.type, 'minor');
  fixtures['private-layout-proof'] = source;
}
await fs.mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 412, height: 915 }, serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.SperinIetForms?.build);
  settings.reportLogo = await page.evaluate(async () => {
    const logo = new Image();
    logo.src = new URL('../sperin-logo.png', location.href).href;
    await logo.decode();
    const canvas = document.createElement('canvas');
    const scale = 350 / Math.max(logo.naturalWidth, logo.naturalHeight);
    canvas.width = Math.round(logo.naturalWidth * scale);
    canvas.height = Math.round(logo.naturalHeight * scale);
    canvas.getContext('2d').drawImage(logo, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  });
  settings.reportSignature = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 241; canvas.height = 79;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = '#121f4a'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(12, 30); ctx.bezierCurveTo(48, 73, 111, 4, 161, 68);
    ctx.lineTo(225, 39); ctx.stroke();
    return canvas.toDataURL('image/png');
  });
  for (const [name, fixture] of Object.entries(fixtures)) {
    const result = await page.evaluate((args) => {
      const before = JSON.stringify(args.cert);
      const doc = window.SperinIetForms.build(args);
      return {
        pages: doc.getNumberOfPages(),
        data: Array.from(new Uint8Array(doc.output('arraybuffer'))),
        unchanged: before === JSON.stringify(args.cert),
      };
    }, { schema, settings, ...fixture });
    assert.ok(result.unchanged, name + ': renderer mutated certificate data');
    assert.ok(result.data.length > 10_000, name + ': no meaningful exported PDF');
    await fs.writeFile(path.join(out, name + '.pdf'), Buffer.from(result.data));
    console.log(name + ': ' + result.pages + ' page(s)');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
