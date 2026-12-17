import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { webcrypto } from 'node:crypto';

// Execute the real app's calculation, migration and input handlers without starting the UI.
const callbacks = {};
const store = new Map();
const ctx = {
  console, crypto: webcrypto, setTimeout:()=>0, clearTimeout:()=>{}, setInterval:()=>0,
  navigator:{}, location:{protocol:'http:',hash:''}, requestAnimationFrame:()=>{},
  localStorage:{getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,v)},
  document:{addEventListener:(k,fn)=>(callbacks[k]??=[]).push(fn),querySelector:()=>null,querySelectorAll:()=>[]},
  addEventListener:()=>{}, TextEncoder, TextDecoder, Date, URL, Blob, atob, btoa
};
ctx.window=ctx;ctx.self=ctx;
vm.createContext(ctx);
const load=path=>fs.readFileSync('public/certificates/'+path,'utf8');
vm.runInContext(load('app.js').replace(/  render\(\);\n\}\)\(\);\s*$/, `
  window.qa={SCHEMAS,makeCertificate,migrateCertificate,updateZsField,calculateMaxZs,validationWarnings,certificateReview,zsComparison,rapidSetValue,buildSiteDescriptors,renderField,editorInput,settings};
})();`),ctx);
const q=ctx.qa;
assert(q,'App test harness failed');
const title=(cert)=>q.validationWarnings(cert).map(w=>w.title).join(';');
const set=(cert,key,value)=>{const before=cert.fields[key];cert.fields[key]=value;q.updateZsField(cert,key,before)};
const minor=q.makeCertificate('minor');
assert.equal(minor.fields.maxZs,'');
set(minor,'zs','0.22');
assert.match(title(minor),/No maximum Zs/);
assert(q.certificateReview(minor).some(w=>w.key==='field:maxZs'&&w.title.includes('No maximum Zs')));
set(minor,'earthingArrangement','TN-S');
set(minor,'nominalVoltage','230');
set(minor,'ocpdBs','BS EN 61009-1');
set(minor,'ocpdType','B');
set(minor,'ocpdRating','32');
assert.equal(minor.fields.maxZs,'1.37');
assert.equal(title(minor),'');
assert(!q.certificateReview(minor).some(w=>w.title.includes('Zs comparison')||w.title.includes('No maximum Zs')));
set(minor,'zs','1.20');
assert.match(title(minor),/temperature-correction/);
set(minor,'zs','1.40');
assert.match(title(minor),/exceeds configured maximum/);
assert.equal(minor.fields.zs,'1.40');
set(minor,'ocpdBs','BS88-3');
assert.equal(minor.fields.maxZs,'');
assert.match(title(minor),/No maximum Zs/);
set(minor,'maxZs','2.00');
assert.equal(title(minor),'');
assert.equal(minor.fields.maxZsManual,true);
set(minor,'maxZs','1.5 invalid');
assert.match(title(minor),/No maximum Zs/);
set(minor,'maxZs','N/A');
assert.match(title(minor),/No maximum Zs/);
set(minor,'maxZs','1,20');
assert.match(title(minor),/exceeds configured maximum/);
set(minor,'ocpdBs','BS EN 61009-1');
set(minor,'earthingArrangement','TT');
assert.equal(minor.fields.maxZs,'');
set(minor,'earthingArrangement','TN-S');
assert.equal(minor.fields.maxZs,'1.37');
assert.match(q.renderField({key:'zs',label:'Measured Zs'},minor.fields.zs,minor),/Zs exceeds configured maximum/);
const saved=JSON.parse(JSON.stringify(minor));
q.migrateCertificate(saved);
assert.equal(saved.fields.maxZs,'1.37');
assert.equal(saved.fields.zs,'1.40');
const old={type:'minor',number:'OLD',fields:{zs:'0.43',description:'Existing certificate'},tables:{}};
q.migrateCertificate(old);
assert.equal(old.fields.zs,'0.43');
assert.equal(old.fields.description,'Existing certificate');
assert.equal(old.fields.maxZs,'');
assert.match(title(old),/No maximum Zs/);
q.rapidSetValue(minor,{kind:'field',key:'maxZs'},'1.50');
assert.equal(minor.fields.maxZs,'1.50');
assert.equal(minor.fields.maxZsManual,true);
assert(q.buildSiteDescriptors({type:'minor'},minor).some(d=>d.key==='maxZs'));
for(const type of ['eic','eicr']){
  const cert=q.makeCertificate(type);
  Object.assign(cert.fields,{nominalVoltage:'230',earthingArrangement:'TN-S'});
  cert.tables.circuits=[{boardRef:'DB1',circuitNo:'1',ocpdBs:'BS EN 60898-1',ocpdType:'B',ocpdRating:'32'}];
  cert.tables.tests=[{boardRef:'DB1',circuitNo:'1',zs:'0.20'}];
  assert.match(title(cert),/No maximum Zs/);
  q.rapidSetValue(cert,{kind:'table',table:'circuits',row:0,key:'maxZs'},'1.37');
  assert.equal(cert.tables.circuits[0].maxZsManual,true);
  assert.equal(title(cert),'');
  cert.tables.tests[0].zs='1.60';
  assert.match(title(cert),/exceeds configured maximum/);
  assert.equal(cert.tables.tests[0].zs,'1.60');
  assert(q.buildSiteDescriptors({type,boards:[{ref:'DB1',circuits:1}]},cert).some(d=>d.code==='B01C01-MAXZS'));
}
for(const type of ['ev','solar']){
  const cert=q.makeCertificate(type);
  cert.fields[type==='solar'?'acZs':'zs']='0.43';
  assert.match(title(cert),/No maximum Zs/);
  cert.fields.maxZs='0.40';
  assert.match(title(cert),/exceeds configured maximum/);
  cert.fields.maxZs='1.00';
  assert.equal(title(cert),'');
}
for(const type of ['emergency','smoke','pat','commercialFire']){
  const cert=q.makeCertificate(type);
  assert(!q.SCHEMAS[type].sections.some(p=>p.fields?.some(f=>f.key==='maxZs')));
  assert.equal(title(cert),'');
}
console.log('ZS_LOGIC_MIGRATION_AND_ENTRY_PASS');

// Generate genuine jsPDF output for the matching blank and fictional completed forms.
vm.runInContext(load('vendor/jspdf.umd.min.js'),ctx);
vm.runInContext(load('vendor/jspdf.plugin.autotable.min.js'),ctx);
vm.runInContext(load('pdf-edit-map.js'),ctx);
vm.runInContext(load('vendor/minor-pdf-font.js'),ctx);
vm.runInContext(load('iet-forms.js'),ctx);
vm.runInContext(load('certificate-view.js'),ctx);
const cv=ctx.SperinCertificateView;
let editableKeys=new Set();
for(let i=0;i<12;i++){
  cv.state.page=i;
  const html=cv.render(minor,q.SCHEMAS.minor,q.settings);
  for(const m of html.matchAll(/data-cv-key="([^"]+)"/g))editableKeys.add(m[1]);
}
assert(editableKeys.has('maxZs')&&editableKeys.has('zs')&&editableKeys.has('nominalVoltage'));
const output='certificate-android/qa-output';
fs.mkdirSync(output,{recursive:true});
set(minor,'maxZs','1.37');
set(minor,'zs','0.22');
// Fictional example only — never supply an actual declaration or signature.
Object.assign(minor.fields,{
  clientName:'FICTIONAL WORKED EXAMPLE - NOT A VALID CERTIFICATE',installationAddress:'1 Example Road, Example Town',
  description:'Illustrative socket replacement on an existing radial circuit only',departures:'None (example)',
  permittedExceptions:'None (example)',existingDefects:'None recorded (example)',riskAssessmentAttached:'N/A',zdb:'0.19',
  earthingConductorAdequate:'Yes',bondingWater:'Yes',bondingGas:'Yes',bondingOil:'N/A',bondingSteel:'N/A',bondingOther:'N/A',standardAmendedTo:'2026-04-15',dbReference:'DB1',dbLocationType:'Example consumer unit',
  circuitNo:'2',circuitDescription:'Socket radial',referenceMethod:'C',liveCsa:'4',cpcCsa:'1.5',breakingCapacity:'6',
  rcdBs:'BS EN 61009-1',rcdType:'A',rcdRating:'32',rcdIdn:'30',rcdDelay:'N/A',afddBs:'N/A',afddRating:'N/A',
  spdBs:'N/A',spdType:'N/A',r1r2:'0.03',r2:'N/A',ringR1:'N/A',ringRn:'N/A',ringR2:'N/A',
  irVoltage:'500',irLL:'200',irLE:'200',polarity:'Yes',rcdTime:'24',rcdButton:'Yes',afddButton:'N/A',spdFunction:'N/A',
  engineerName:'Fictional Example',forOnBehalfOf:'Training example only',address:'N/A',position:'Illustrative only',signature:'NOT SIGNED'
});
for(const worksheet of [true,false]){
  const doc=ctx.SperinIetForms.build({cert:minor,schema:q.SCHEMAS.minor,settings:q.settings,worksheet});
  assert.equal(doc.getNumberOfPages(),2);
  const path=output+'/minor-zs-'+(worksheet?'blank':'example')+'.pdf';
  fs.writeFileSync(path,Buffer.from(doc.output('arraybuffer')));
}
console.log('ZS_PDF_PAIR_GENERATED');
