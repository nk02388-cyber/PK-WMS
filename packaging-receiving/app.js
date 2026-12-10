import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.0/+esm';

const PK_URL='https://zgsxbuckjrplkpvtlbmn.supabase.co';
const PK_KEY='sb_publishable_kWbTxBFjBm4TrXxH_ReTFw_lZ2NUZQl';
const LOG_URL='https://fmnwdrhnkoucojaxczbk.supabase.co';
const LOG_KEY='sb_publishable_frTE82lJWNG5YUPaKKx25Q_nr7qlKyY';
const pk=createClient(PK_URL,PK_KEY);
const $=id=>document.getElementById(id);
const esc=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const number=value=>Number(value||0).toLocaleString('th-TH',{maximumFractionDigits:3});
const normalize=value=>String(value??'').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('th').replace(/[\u0e48-\u0e4b]/g,'');
const today=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const currentTime=()=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Bangkok',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date());
const showTime=value=>String(value||'').slice(0,8)||'—';
const showDate=value=>{if(!value)return '—';const [y,m,d]=value.split('-');return `${d}/${m}/${Number(y)+543}`;};
let user=null,profile=null,skuList=[],supplierBySku=new Map(),records=[],chosenSku=null,optionRows=[];
const setSync=(message,error=false)=>{ $('syncState').textContent=message;$('syncState').dataset.error=String(error);};

async function checkAccess(){
  const {data:{user:current},error}=await pk.auth.getUser();
  if(error||!current){$('accessMessage').hidden=false;$('accessMessage').innerHTML='กรุณาเข้าสู่ระบบ PK WMS ก่อนใช้งานสมุดบันทึกนี้ <a href="../">ไปหน้าเข้าสู่ระบบ</a>';return false;}
  const {data,error:profileError}=await pk.from('app_users').select('username,role,active,menu_access').eq('id',current.id).single();
  if(profileError||!data?.active||!(data.role==='admin'||data.menu_access?.includes('incoming'))){$('accessMessage').hidden=false;$('accessMessage').textContent='บัญชีนี้ไม่มีสิทธิ์เมนูรับเข้าใน PK WMS';return false;}
  user=current;profile=data;$('workspace').hidden=false;$('accessMessage').hidden=true;return true;
}
async function gateway(action,payload={}){
  const {data:{session},error}=await pk.auth.getSession();if(error||!session?.access_token)throw new Error('เซสชัน PK WMS หมดอายุ กรุณาเข้าสู่ระบบใหม่');
  const response=await fetch(`${LOG_URL}/functions/v1/packaging-receiving-gateway`,{method:'POST',headers:{'content-type':'application/json',apikey:LOG_KEY,authorization:`Bearer ${session.access_token}`},body:JSON.stringify({action,...payload})});
  const body=await response.json().catch(()=>({}));if(!response.ok)throw new Error(body.error||'ซิงค์ Supabase ไม่สำเร็จ');return body.data;
}
async function loadSuppliers(){
  const {data,error}=await pk.from('incoming_pallets').select('product_code,supplier_name').order('received_at',{ascending:false}).limit(2000);
  if(error)throw new Error(`โหลดรายชื่อ Supplier จาก PK WMS ไม่สำเร็จ: ${error.message}`);
  supplierBySku=new Map();
  for(const row of data||[]){const code=String(row.product_code||'').trim().toUpperCase(),name=String(row.supplier_name||'').trim();if(!code||!name)continue;const set=supplierBySku.get(code)||new Set();set.add(name);supplierBySku.set(code,set);}
}
function showSkuSuggestions(){
  const query=normalize($('skuSearch').value);const box=$('skuOptions');
  if(!query){box.hidden=true;return;}
  optionRows=skuList.map(item=>{const code=normalize(item.code),name=normalize(item.name),parts=query.split(' ');let rank=code===query?0:code.startsWith(query)?1:name.startsWith(query)?2:code.includes(query)?3:name.includes(query)?4:parts.every(part=>(code+' '+name).includes(part))?5:Infinity;return{...item,rank};}).filter(item=>Number.isFinite(item.rank)).sort((a,b)=>a.rank-b.rank||a.code.localeCompare(b.code,'th',{numeric:true,sensitivity:'base'})).slice(0,12);
  box.innerHTML=optionRows.map((item,index)=>`<button type="button" role="option" aria-selected="false" data-index="${index}"><strong>${esc(item.code)}</strong><span>${esc(item.name)}</span><small>${esc(item.unit)}</small></button>`).join('');box.hidden=!optionRows.length;$('skuSearch').setAttribute('aria-expanded',String(!box.hidden));
}
function selectSku(item){chosenSku=item;$('skuSearch').value=`${item.code} · ${item.name}`;$('productCode').value=item.code;$('productName').value=item.name;$('unit').value=item.unit;$('skuOptions').hidden=true;$('skuSearch').setAttribute('aria-expanded','false');
  const suppliers=[...(supplierBySku.get(item.code.toUpperCase())||[])],list=$('supplierChoices');list.replaceChildren(...suppliers.map(name=>new Option(name,name)));const hint=$('supplierHint');
  if(suppliers.length===1){$('supplier').value=suppliers[0];hint.textContent='แนะนำจากรายการ Supplier ใน PK WMS สำหรับ SKU นี้';}
  else if(suppliers.length>1){$('supplier').value='';hint.textContent=`พบ Supplier ใน PK WMS ${suppliers.length} ราย: ${suppliers.join(' · ')} · เลือกหรือพิมพ์เอง`;}
  else{$('supplier').value='';hint.textContent='ยังไม่พบ Supplier ของ SKU นี้ในรายการ PK WMS · พิมพ์ชื่อผู้ขายเอง';}
}
function visibleRows(){const query=normalize($('filterQuery').value),from=$('filterFrom').value,to=$('filterTo').value;return records.filter(row=>{const haystack=normalize([row.product_code,row.product_name,row.supplier_name,row.receiving_no,row.po_no].join(' '));return(!query||query.split(' ').every(term=>haystack.includes(term)))&&(!from||row.received_date>=from)&&(!to||row.received_date<=to);});}
function render(){const rows=visibleRows(),labels=['วันที่รับเข้า','เวลา','Receiving No.','ชื่อวัตถุดิบ','Code','จำนวนรับเข้า','หน่วย','PO / ใบส่งสินค้า','ผู้ขาย Supplier','หมายเหตุ','จัดการรายการ'];$('receiptRows').innerHTML=rows.map(row=>{const values=[showDate(row.received_date),showTime(row.received_time),row.receiving_no,row.product_name,row.product_code,number(row.quantity),row.unit,row.po_no||'—',row.supplier_name,row.remarks||'—',`<button type="button" data-edit="${esc(row.id)}">แก้ไข</button> <button type="button" data-delete="${esc(row.id)}">ลบ</button>`];return `<tr>${values.map((value,index)=>`<td data-label="${labels[index]}" class="${index===5?'num ':''}${index===10?'row-action no-print':''}">${index===10?value:esc(value)}</td>`).join('')}</tr>`;}).join('');$('recordCount').textContent=`แสดง ${number(rows.length)} จาก ${number(records.length)} รายการ`;$('resultStatus').textContent=records.length?'รายการที่บันทึกแล้วซิงค์จาก Supabase':'ยังไม่มีรายการรับเข้า';$('totalStat').textContent=number(records.length);$('todayStat').textContent=number(records.filter(row=>row.received_date===today()).length);$('shownStat').textContent=number(rows.length);}
async function refresh(){setSync('กำลังซิงค์ Supabase…');try{records=await gateway('list');records=(Array.isArray(records)?records:[]).sort((a,b)=>String(a.received_date||'').localeCompare(String(b.received_date||''))||String(a.received_time||'').localeCompare(String(b.received_time||''))||String(a.created_at||'').localeCompare(String(b.created_at||'')));render();setSync(`ซิงค์แล้ว · ${number(records.length)} รายการ`);}catch(error){setSync(error.message,true);$('resultStatus').textContent=error.message;}}
function resetForm(){ $('receiptForm').reset();$('recordId').value='';$('receivedDate').value=today();$('receivedTime').value=currentTime();chosenSku=null;$('productCode').value='';$('productName').value='';$('unit').value='';$('supplierChoices').replaceChildren();$('supplierHint').textContent='เลือก SKU เพื่อค้นหาผู้ขายที่เคยบันทึกใน PK WMS';$('formTitle').textContent='บันทึกรายการรับเข้า';$('saveButton').textContent='บันทึกรายการ';$('cancelEdit').hidden=true;}
function startEdit(row){$('recordId').value=row.id;$('receivedDate').value=row.received_date;$('receivedTime').value=showTime(row.received_time);$('receivingNo').value=row.receiving_no;$('skuSearch').value=`${row.product_code} · ${row.product_name}`;$('productCode').value=row.product_code;$('productName').value=row.product_name;$('quantity').value=row.quantity;$('unit').value=row.unit;$('poNo').value=row.po_no||'';$('supplier').value=row.supplier_name;$('remarks').value=row.remarks||'';$('formTitle').textContent='แก้ไขรายการรับเข้า';$('saveButton').textContent='บันทึกการแก้ไข';$('cancelEdit').hidden=false;window.scrollTo({top:0,behavior:'smooth'});}
function csvCell(value){return `"${String(value??'').replace(/"/g,'""')}"`;}
function exportCsv(){const headers=['วันที่รับเข้า','เวลา','Receiving No.','ชื่อวัตถุดิบ','Code','จำนวนรับเข้า','หน่วย','PO / เลขที่ใบส่งสินค้า','Supplier','หมายเหตุ'];const rows=visibleRows().map(row=>[showDate(row.received_date),showTime(row.received_time),row.receiving_no,row.product_name,row.product_code,row.quantity,row.unit,row.po_no,row.supplier_name,row.remarks]);const csv='\ufeff'+[headers,...rows].map(row=>row.map(csvCell).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=`packaging-receiving-${today()}.csv`;a.click();URL.revokeObjectURL(url);}

$('receivedDate').value=today();$('receivedTime').value=currentTime();
$('skuSearch').addEventListener('input',()=>{chosenSku=null;$('productCode').value='';$('productName').value='';$('unit').value='';$('supplier').value='';showSkuSuggestions();});
$('skuSearch').addEventListener('keydown',event=>{if(event.key==='Escape')$('skuOptions').hidden=true;if(event.key==='Enter'&&!$('skuOptions').hidden&&optionRows.length){event.preventDefault();selectSku(optionRows[0]);}});
$('skuOptions').addEventListener('click',event=>{const button=event.target.closest('[data-index]');if(button)selectSku(optionRows[Number(button.dataset.index)]);});
document.addEventListener('click',event=>{if(!$('skuOptions').contains(event.target)&&event.target!==$('skuSearch'))$('skuOptions').hidden=true;});
for(const id of ['filterQuery','filterFrom','filterTo'])$(id).addEventListener('input',render);
$('refreshButton').addEventListener('click',refresh);$('cancelEdit').addEventListener('click',resetForm);$('exportButton').addEventListener('click',exportCsv);$('printButton').addEventListener('click',()=>window.print());
$('receiptRows').addEventListener('click',async event=>{const edit=event.target.closest('[data-edit]'),remove=event.target.closest('[data-delete]');if(edit){const row=records.find(item=>item.id===edit.dataset.edit);if(row)startEdit(row);}if(remove&&confirm('ลบรายการรับเข้านี้หรือไม่?')){try{setSync('กำลังลบรายการ…');await gateway('delete',{id:remove.dataset.delete});records=records.filter(item=>item.id!==remove.dataset.delete);render();setSync('ลบและซิงค์ Supabase แล้ว');}catch(error){setSync(error.message,true);}}});
$('receiptForm').addEventListener('submit',async event=>{event.preventDefault();if(!chosenSku&&!$('recordId').value){$('formStatus').textContent='กรุณาเลือก SKU จากรายการค้นหา';$('skuSearch').focus();return;}$('saveButton').disabled=true;$('formStatus').textContent='กำลังบันทึกและซิงค์…';
  const existing=records.find(row=>row.id===$('recordId').value);const record={id:existing?.id||crypto.randomUUID(),received_date:$('receivedDate').value,received_time:$('receivedTime').value,receiving_no:$('receivingNo').value.trim(),product_code:$('productCode').value.trim(),product_name:$('productName').value.trim(),quantity:Number($('quantity').value),unit:$('unit').value.trim(),po_no:$('poNo').value.trim(),supplier_name:$('supplier').value.trim(),remarks:$('remarks').value.trim(),actor_id:user.id,actor_name:profile.username};
  try{await gateway('save',{record});await refresh();resetForm();$('formStatus').textContent='บันทึกรายการและซิงค์ Supabase แล้ว';}catch(error){$('formStatus').textContent=error.message;setSync(error.message,true);}finally{$('saveButton').disabled=false;}
});

async function boot(){try{const [catalogResponse]=await Promise.all([fetch('../packaging-sku-catalog.json')]);if(!catalogResponse.ok)throw new Error('โหลดข้อมูล SKU ไม่สำเร็จ');skuList=await catalogResponse.json();
  if(!(await checkAccess()))return;
  setSync(`PK WMS · ${profile.username}`);await Promise.allSettled([loadSuppliers()]).then(results=>{const failed=results.find(result=>result.status==='rejected');if(failed){$('supplierHint').textContent=failed.reason.message;}});await refresh();
}catch(error){$('accessMessage').hidden=false;$('accessMessage').textContent=error.message;setSync(error.message,true);}}
pk.auth.onAuthStateChange(event=>{if(event==='SIGNED_OUT')location.reload();});
boot();
