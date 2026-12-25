const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'../incoming-ui.js'),'utf8');
const code=source.slice(source.indexOf('  function summarizeIncomingLedger('),source.indexOf('  function renderIncomingLedger('));
const context=vm.createContext({});vm.runInContext(code,context);
const base={receiving_no:'PK2612-0235',product_code:'316-4-2801-51',lot_no:'PO2612-0012',unit:'ขวด',received_on:'2026-12-23',received_time:'16:27:00',supplier_name:'Supplier',received_by:'User',status:'pending',batch_total_quantity:15820};
const rows=[1420,3600,3600,3600,3600].map((quantity,i)=>({...base,id:String(i),quantity}));
rows[0]={...rows[0],status:'stored',zone:'U-1',slot_code:'U1-01'};
const before=JSON.stringify(rows),summary=context.summarizeIncomingLedger(rows);
assert.equal(summary.length,1);assert.equal(summary[0].quantity,15820);assert.equal(summary[0].palletCount,5);assert.equal(summary[0].storedCount,1);assert.equal(summary[0].locations[0],'U-1/U1-01');
assert.equal(JSON.stringify(rows),before,'summaries preserve original receipts');
for(const field of ['receiving_no','product_code','lot_no','unit','received_on','received_time','supplier_name','received_by']){
 assert.equal(context.summarizeIncomingLedger([rows[0],{...rows[1],[field]:'different'}]).length,2,field+' must not merge across receipts');
}
assert.equal(context.summarizeIncomingLedger([{...base,quantity:.1},{...base,quantity:.2}])[0].quantity,.3);
assert.equal(context.summarizeIncomingLedger([]).length,0);
console.log('PASS receipt SKU totals, separate POs/units/documents, pallet status counts, decimal sums and immutable source');
