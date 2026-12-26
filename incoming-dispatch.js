(() => {
 const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const qty=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(value);
 const dialog=document.createElement('dialog');dialog.id='incomingDispatchDialog';
 dialog.setAttribute('aria-label','บันทึกจ่ายแล้ว');dialog.style.cssText='width:min(720px,92vw);max-height:90vh;overflow:auto;border:1px solid var(--border);border-radius:12px;background:var(--surface-1);color:var(--text-primary);padding:20px';
 document.body.append(dialog);
 let tag=null,candidates=[],generation=0,busy=false,requestId=null;
 const $=id=>dialog.querySelector('#'+id);
 function close(){if(busy)return;++generation;dialog.close();tag=null;requestId=null;}
 dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
 window.addEventListener('wms:account-changed',()=>{++generation;dialog.close();tag=null;requestId=null;});
 function syncMode(){
  const linked=$('dispatchMode').value==='link',candidate=candidates.find(c=>c.key===$('dispatchLink').value);
  $('dispatchLinkWrap').hidden=!linked;
  for(const id of ['dispatchDate','dispatchDepartment','dispatchReference'])$(id).readOnly=linked;
  $('dispatchQuantity').max=String(Math.min(Number(tag.quantity)-Number(tag.issued_quantity||0),linked?Number(candidate?.available||0):Infinity));
  if(linked){$('dispatchDate').value=candidate?.date||'';$('dispatchDepartment').value=candidate?.department||'';$('dispatchReference').value=candidate?.reference||'';}
  $('dispatchSave').disabled=busy||(linked&&!candidate)||tag.status!=='pending';requestId=null;
 }
 async function open(id){
  const current=++generation;busy=false;tag=null;requestId=null;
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
   dialog.innerHTML=`<h3>บันทึกจ่ายแล้ว · ${esc(tag.receiving_no)}</h3><p>${esc(tag.product_code)} · ${esc(tag.product_name)}</p><p>รับ ${qty(tag.quantity)} · จ่าย/เชื่อมแล้ว ${qty(tag.issued_quantity||0)} · ${tag.status==='stored'?'จัดเก็บแล้ว':'รอจัดเก็บ'} ${qty(remaining)} ${esc(tag.unit)}</p>
   ${tag.status==='pending'?`<form id="dispatchForm" class="incoming-fields">
   <label>วิธีบันทึก<select id="dispatchMode"><option value="direct">จ่ายตรงจากรับเข้า · ยังไม่เคยบันทึกเบิก</option><option value="link">เชื่อมรายการเบิกเดิม · ไม่ตัดยอดซ้ำ</option></select></label>
   <label id="dispatchLinkWrap" hidden>หลักฐานเบิกเดิม<select id="dispatchLink"><option value="">เลือกรายการเบิก</option>${candidates.map(c=>`<option value="${esc(c.key)}">${esc(c.date)} · ${esc(c.zone)}/${esc(c.slot)} · ${esc(c.reference)} · ${esc(c.department)} · เชื่อมได้ ${qty(c.available)} ${esc(tag.unit)}</option>`).join('')}</select><small>ค้นจากสินค้า หน่วย และเลขรับเข้าหรือ PO ที่ตรงกัน${candidates.length?'':' · ไม่พบหลักฐานที่ยังเชื่อมได้'}</small></label>
   <label>วันที่จ่าย<input id="dispatchDate" type="date" value="${esc(today)}" min="${esc(tag.received_on)}" max="${esc(today)}" required></label>
   <label>จำนวนจ่าย/เชื่อม (${esc(tag.unit)})<input id="dispatchQuantity" type="number" step="0.001" min="0.001" max="${remaining}" value="${remaining}" required></label>
   <label>หน่วยงานที่เบิก<input id="dispatchDepartment" maxlength="100" required></label>
   <label>เลขเอกสารเบิก/เลขที่ใบสั่งผลิต<input id="dispatchReference" maxlength="120" required></label>
   <p>ผู้บันทึก ${esc(window.getWmsUsername())} · จ่ายตรงลดเฉพาะยอดรอจัดเก็บ ส่วนเชื่อมรายการเดิมใช้หลักฐานเบิกโดยไม่จ่ายซ้ำ</p>
   <button id="dispatchSave" type="submit">ยืนยันบันทึกจ่ายแล้ว</button></form>`:''}
   <p id="dispatchStatus" role="status" aria-live="polite"></p><button type="button" data-dispatch-close>ปิด</button>
   <h4>ประวัติการจ่ายจากรับเข้า</h4>${(history.data||[]).map(h=>`<p>${esc(h.issued_on)} · ${h.kind==='link'?'เชื่อมเบิกเดิม':'จ่ายตรง'} ${qty(h.quantity)} ${esc(tag.unit)} · ${esc(h.department)} · ${esc(h.document_no)} · บันทึกโดย ${esc(h.actor_name)}</p>`).join('')||'<p>ยังไม่มีประวัติ</p>'}`;
   if(tag.status==='pending'){
    $('dispatchMode').addEventListener('change',syncMode);$('dispatchLink').addEventListener('change',syncMode);
    $('dispatchForm').addEventListener('input',()=>{requestId=null;});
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
