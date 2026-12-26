(() => {
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const qty=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value);
 const dialog=document.createElement('dialog');dialog.id='incomingDispatchDialog';
 dialog.setAttribute('aria-label','บันทึกจ่ายแล้ว');dialog.className='incoming-dispatch-dialog';
 document.body.append(dialog);
 let tag=null,candidates=[],generation=0,busy=false,requestId=null,directDraft=null,lastMode='direct';
 const $=id=>dialog.querySelector('#'+id);
 function close(){if(busy)return;++generation;dialog.close();tag=null;requestId=null;}
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 window.addEventListener('wms:account-changed',()=>{++generation;dialog.close();tag=null;requestId=null;});
 function syncMode(){
  const linked=$('dispatchMode').value==='link',candidate=candidates.find(c=>c.key===$('dispatchLink').value);
  if(linked&&lastMode==='direct')directDraft=Object.fromEntries(['dispatchDate','dispatchDepartment','dispatchReference'].map(id=>[id,$(id).value]));
  if(!linked&&lastMode==='link'&&directDraft)for(const [id,value] of Object.entries(directDraft))$(id).value=value;
  lastMode=linked?'link':'direct';
  $('dispatchLinkWrap').hidden=!linked;
  for(const id of ['dispatchDate','dispatchDepartment','dispatchReference'])$(id).readOnly=linked;
  $('dispatchQuantity').max=String(Math.min(Number(tag.quantity)-Number(tag.issued_quantity||0),linked?Number(candidate?.available||0):Infinity));
  if(linked){$('dispatchDate').value=candidate?.date||'';$('dispatchDepartment').value=candidate?.department||'';$('dispatchReference').value=candidate?.reference||'';}
  $('dispatchModeHelp').textContent=linked?'เคยบันทึกเบิกในระบบแล้ว: เลือกหลักฐานเดิมเพื่อปิดยอดรอจัดเก็บ โดยไม่จ่ายซ้ำ':'ยังไม่เคยบันทึกเบิก: บันทึกจำนวนที่จ่ายออกจากสินค้านอกโลเคชั่น จ่ายบางส่วนได้';
  $('dispatchQuantityLabel').textContent=linked?'จำนวนที่เชื่อมกับรายการเดิม':'จำนวนที่จ่ายครั้งนี้';
  $('dispatchSave').textContent=linked?'ยืนยันเชื่อมรายการเดิม':'ยืนยันจ่ายตรง';
  $('dispatchEmptyLinks').hidden=!linked||candidates.length>0;
  $('dispatchMax').textContent=`ไม่เกิน ${qty(Number($('dispatchQuantity').max))} ${tag.unit}`;
  $('dispatchSave').disabled=busy||(linked&&!candidate)||tag.status!=='pending';requestId=null;
  updatePreview();
 }
 function updatePreview(){
  const amount=Number($('dispatchQuantity').value),balance=Number(tag.quantity)-Number(tag.issued_quantity||0),linked=$('dispatchMode').value==='link';
  $('dispatchPreview').textContent=$('dispatchQuantity').value&&amount>0&&amount<=Number($('dispatchQuantity').max)?`หลัง${linked?'เชื่อมรายการ':'จ่ายครั้งนี้'} เหลือรอจัดเก็บ ${qty(balance-amount)} ${tag.unit}`:'ระบุจำนวนที่ต้องการบันทึก';
 }
 async function open(id){
  const current=++generation;busy=false;tag=null;requestId=null;directDraft=null;lastMode='direct';
  dialog.innerHTML='<h3>บันทึกจ่ายแล้ว</h3><p role="status">กำลังโหลดข้อมูล…</p><button type="button" data-dispatch-close>ปิด</button>';
  dialog.showModal();
  try{
   if(!window.getWmsUsername?.())throw new Error('กรุณาเข้าสู่ระบบใหม่');
   const [result,links,history]=await Promise.all([
    supabaseClient.from('incoming_pallets').select('*').eq('id',id).single(),
    supabaseClient.rpc('incoming_issue_candidates',{p_tag_id:id}),
    supabaseClient.from('incoming_dispatches').select('*').eq('tag_id',id).order('recorded_at',{ascending:false})]);
   if(current!==generation)return;
   for(const r of [result,links,history])if(r.error)throw new Error(r.error.message);
   tag=result.data;candidates=links.data||[];
   if(!tag)throw new Error('ไม่พบป้ายรับเข้า');
   const remaining=Number(tag.quantity)-Number(tag.issued_quantity||0);
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   dialog.innerHTML=`<header class="dispatch-header"><div><p class="dispatch-eyebrow">สินค้ารับเข้านอกโลเคชั่น</p><h2>บันทึกจ่ายแล้ว</h2><p class="dispatch-receipt">${esc(tag.receiving_no)} · ป้าย ${esc(tag.batch_index||tag.running_no||1)}/${esc(tag.batch_total||1)}</p></div><button type="button" class="dispatch-close" data-dispatch-close aria-label="ปิดหน้าต่าง">×</button></header>
   <div class="dispatch-product"><strong>${esc(tag.product_code)}</strong><p>${esc(tag.product_name)}</p></div>
   <dl class="dispatch-balances"><div><dt>รับเข้าทั้งหมด</dt><dd>${qty(tag.quantity)} <small>${esc(tag.unit)}</small></dd></div><div><dt>จ่าย / เชื่อมแล้ว</dt><dd>${qty(tag.issued_quantity||0)} <small>${esc(tag.unit)}</small></dd></div><div class="dispatch-balance-remaining"><dt>${tag.status==='stored'?'จัดเก็บแล้ว':'เหลือรอจัดเก็บ'}</dt><dd>${qty(remaining)} <small>${esc(tag.unit)}</small></dd></div></dl>
   ${tag.status==='pending'?`<form id="dispatchForm" class="dispatch-form">
   <div class="dispatch-field dispatch-wide"><label for="dispatchMode">1. เลือกวิธีบันทึก</label><select id="dispatchMode" aria-describedby="dispatchModeHelp"><option value="direct">จ่ายตรง — ยังไม่เคยบันทึกเบิก</option><option value="link">เชื่อมรายการเดิม — เคยบันทึกเบิกแล้ว</option></select><p id="dispatchModeHelp" class="dispatch-help"></p></div>
   <div id="dispatchLinkWrap" class="dispatch-field dispatch-wide" hidden><label for="dispatchLink">หลักฐานเบิกเดิม</label><select id="dispatchLink"><option value="">เลือกรายการเบิกที่ต้องการเชื่อม</option>${candidates.map(c=>`<option value="${esc(c.key)}">${esc(c.date)} · ${esc(c.zone)}/${esc(c.slot)} · ${esc(c.reference)} · ${esc(c.department)} · เชื่อมได้ ${qty(c.available)} ${esc(tag.unit)}</option>`).join('')}</select><p id="dispatchEmptyLinks" class="dispatch-empty" hidden>ไม่พบหลักฐานเบิกเดิมที่ตรงกันและยังเชื่อมได้ กรุณาตรวจเลขรับเข้า / PO และรายการเบิกก่อน</p></div>
   <h3 class="dispatch-wide">2. รายละเอียดการบันทึก</h3>
   <div class="dispatch-field"><label for="dispatchDate">วันที่จ่าย <span aria-hidden="true">*</span></label><input id="dispatchDate" type="date" value="${esc(today)}" min="${esc(tag.received_on)}" max="${esc(today)}" required></div>
   <div class="dispatch-field"><label for="dispatchQuantity"><span id="dispatchQuantityLabel">จำนวนที่จ่ายครั้งนี้</span> (${esc(tag.unit)}) <span aria-hidden="true">*</span></label><input id="dispatchQuantity" type="number" inputmode="decimal" step="0.001" min="0.001" max="${remaining}" placeholder="ระบุจำนวน" aria-describedby="dispatchMax dispatchPreview" required><small id="dispatchMax"></small></div>
   <div class="dispatch-field"><label for="dispatchDepartment">หน่วยงานที่เบิก <span aria-hidden="true">*</span></label><input id="dispatchDepartment" maxlength="100" placeholder="เช่น L1, L3 หรือ FILL" required></div>
   <div class="dispatch-field"><label for="dispatchReference">เลขเอกสารเบิก/เลขที่ใบสั่งผลิต <span aria-hidden="true">*</span></label><input id="dispatchReference" maxlength="120" placeholder="ระบุเลขเอกสาร" required></div>
   <p id="dispatchPreview" class="dispatch-preview dispatch-wide"></p>
   <div class="dispatch-recorder dispatch-wide">ผู้บันทึก: <strong>${esc(window.getWmsUsername())}</strong><span>กำหนดตามบัญชีที่เข้าสู่ระบบ</span></div>
   <p id="dispatchStatus" class="dispatch-wide" role="status" aria-live="polite"></p>
   <footer class="dispatch-actions dispatch-wide"><button type="button" data-dispatch-close>ยกเลิก</button><button id="dispatchSave" type="submit" class="dispatch-primary">ยืนยันจ่ายตรง</button></footer></form>`:'<button type="button" data-dispatch-close>ปิด</button>'}
   <details class="dispatch-history"><summary>ประวัติการจ่ายจากรับเข้า (${qty((history.data||[]).length)} รายการ)</summary>${(history.data||[]).map(h=>`<article><strong>${h.kind==='link'?'เชื่อมเบิกเดิม':'จ่ายตรง'} · ${qty(h.quantity)} ${esc(tag.unit)}</strong><p>${esc(h.issued_on)} · ${esc(h.department)} · ${esc(h.document_no)}</p><small>บันทึกโดย ${esc(h.actor_name)}</small></article>`).join('')||'<p>ยังไม่มีประวัติ</p>'}</details>`;
   if(tag.status==='pending'){
    $('dispatchMode').addEventListener('change',syncMode);$('dispatchLink').addEventListener('change',syncMode);
    $('dispatchForm').addEventListener('input',()=>{requestId=null;updatePreview();});
    $('dispatchForm').addEventListener('submit',async event=>{
     event.preventDefault();if(busy)return;
     const owner=window.getWmsUsername?.(),active=generation;
     if(!owner){$('dispatchStatus').textContent='กรุณาเข้าสู่ระบบใหม่';return;}
     requestId ||= crypto.randomUUID();busy=true;$('dispatchSave').disabled=true;$('dispatchStatus').textContent='กำลังตรวจยอดและบันทึก…';
     const fields=[...$('dispatchForm').querySelectorAll('input,select')];fields.forEach(field=>field.disabled=true);
     try{
      const {error}=await supabaseClient.rpc('record_incoming_dispatch',{p_tag_id:tag.id,p_kind:$('dispatchMode').value,p_quantity:Number($('dispatchQuantity').value),p_issued_on:$('dispatchDate').value,p_department:$('dispatchDepartment').value,p_document_no:$('dispatchReference').value,p_link_key:$('dispatchMode').value==='link'?$('dispatchLink').value:null,p_request_id:requestId});
      if(error)throw new Error(error.message);
      if(active!==generation||owner!==window.getWmsUsername?.())return;
      busy=false;close();window.dispatchEvent(new Event('wms:incoming-dispatched'));
     }catch(error){if(active===generation)$('dispatchStatus').textContent='บันทึกไม่ได้: '+error.message;}
     finally{busy=false;if(active===generation&&$('dispatchSave')){fields.forEach(field=>field.disabled=false);$('dispatchSave').disabled=false;}}
    });syncMode();
   }
  }catch(error){if(current===generation)dialog.querySelector('[role="status"]').textContent='โหลดไม่ได้: '+error.message;}
 }
 dialog.addEventListener('click',event=>{if(event.target.closest('[data-dispatch-close]'))close();});
 for(const id of ['incomingList','incomingLedgerRows'])document.getElementById(id).addEventListener('click',event=>{const b=event.target.closest('[data-dispatch-tag]');if(b)open(b.dataset.dispatchTag);});
})();
