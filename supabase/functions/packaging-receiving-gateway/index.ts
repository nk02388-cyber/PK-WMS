const PK_URL="https://zgsxbuckjrplkpvtlbmn.supabase.co";
const PK_KEY='sb_publishable_kWbTxBFjBm4TrXxH_ReTFw_lZ2NUZQl';
const LOG_KEY="sb_publishable_frTE82lJWNG5YUPaKKx25Q_nr7qlKyY";
const DB_URL=Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const allowedOrigins=new Set(['https://bcl-wms.vercel.app','https://nk02388-cyber.github.io']);
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async request=>{
  const origin=request.headers.get('origin')||'';
  if(!allowedOrigins.has(origin))return new Response('Forbidden',{status:403});
  const cors={'access-control-allow-origin':origin,'access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'POST, OPTIONS','vary':'Origin'};
  if(request.method==='OPTIONS')return new Response('ok',{headers:cors});
  if(request.method!=='POST')return Response.json({error:'Method not allowed'},{status:405,headers:cors});
  if(!SERVICE_KEY)return Response.json({error:'ระบบรับเข้ายังตั้งค่าไม่ครบ'},{status:503,headers:cors});
  try{
    if(request.headers.get('apikey')!==LOG_KEY)return Response.json({error:'API key ไม่ถูกต้อง'},{status:401,headers:cors});
    const token=request.headers.get('authorization')?.replace(/^Bearer\s+/i,'')||'';
    if(!token)return Response.json({error:'กรุณาเข้าสู่ระบบ PK WMS'},{status:401,headers:cors});
    const verified=await fetch(`${PK_URL}/auth/v1/user`,{headers:{apikey:PK_KEY,authorization:`Bearer ${token}`}});
    if(!verified.ok)return Response.json({error:'เซสชัน PK WMS หมดอายุ กรุณาเข้าสู่ระบบใหม่'},{status:401,headers:cors});
    const user=await verified.json();
    const profileResponse=await fetch(`${PK_URL}/rest/v1/app_users?select=username,role,active,menu_access&id=eq.${encodeURIComponent(user.id)}&limit=1`,{headers:{apikey:PK_KEY,authorization:`Bearer ${token}`}});
    if(!profileResponse.ok)return Response.json({error:'ตรวจสอบสิทธิ์ PK WMS ไม่สำเร็จ'},{status:503,headers:cors});
    const profile=(await profileResponse.json())[0];
    if(!profile?.active||!['admin','user'].includes(profile.role))return Response.json({error:'บัญชี PK WMS นี้ถูกปิดใช้งาน'},{status:403,headers:cors});
    if(profile.role!=='admin'&&!profile.menu_access?.includes('incoming'))return Response.json({error:'บัญชีนี้ไม่มีสิทธิ์เมนูรับเข้า PK WMS'},{status:403,headers:cors});
    const body=await request.json();const action=body?.action;
    if(action==='list_skus'){
      const response=await fetch(`${DB_URL}/rest/v1/packaging_receiving_skus?select=product_code,product_name,unit,updated_at&order=product_code.asc&limit=5000`,{headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`}});
      const rows=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:'โหลด SKU เพิ่มเติมไม่สำเร็จ'},{status:response.status,headers:cors});
      return Response.json({data:rows},{headers:cors});
    }
    if(action==='save_sku'){
      const row=body?.sku;if(!row||typeof row!=='object')return Response.json({error:'ข้อมูล SKU ไม่ถูกต้อง'},{status:400,headers:cors});
      const code=String(row.product_code||'').trim().toUpperCase(),name=String(row.product_name||'').trim(),unit=String(row.unit||'').trim(),originalCode=String(row.original_code||'').trim().toUpperCase();
      if(!code||code.length>100||!name||name.length>500||!unit||unit.length>80)return Response.json({error:'กรอกรหัส SKU ชื่อสินค้า และหน่วยนับให้ถูกต้อง'},{status:400,headers:cors});
      const saved={product_code:code,product_name:name,unit,actor_id:user.id,actor_name:String(profile.username||'').trim().slice(0,100),updated_at:new Date().toISOString()};
      const editing=!!originalCode,method=editing?'PATCH':'POST',url=editing?`${DB_URL}/rest/v1/packaging_receiving_skus?product_code=eq.${encodeURIComponent(originalCode)}`:`${DB_URL}/rest/v1/packaging_receiving_skus`;
      const response=await fetch(url,{method,headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`,'content-type':'application/json',prefer:'return=representation'},body:JSON.stringify(saved)});
      const rows=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:response.status===409?'รหัส SKU ซ้ำอยู่แล้ว': 'บันทึก SKU ไม่สำเร็จ'},{status:response.status,headers:cors});
      if(!rows?.[0])return Response.json({error:'ไม่พบ SKU เดิมที่ต้องการแก้ไข'},{status:404,headers:cors});
      return Response.json({data:rows[0]},{headers:cors});
    }
    if(action==='list_suppliers'){
      const response=await fetch(`${DB_URL}/rest/v1/packaging_receiving_suppliers?select=id,product_code,supplier_name,updated_at&order=product_code.asc,supplier_name.asc&limit=10000`,{headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`}});
      const rows=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:'โหลด Supplier เพิ่มเติมไม่สำเร็จ'},{status:response.status,headers:cors});
      return Response.json({data:rows},{headers:cors});
    }
    if(action==='list_supplier_directory'){
      const response=await fetch(`${DB_URL}/rest/v1/packaging_supplier_directory?select=creditor_code,supplier_name&order=supplier_name.asc,creditor_code.asc&limit=5000`,{headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`}});
      const rows=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:'โหลดรายชื่อ Supplier ไม่สำเร็จ'},{status:response.status,headers:cors});
      return Response.json({data:rows},{headers:cors});
    }
    if(action==='save_supplier'){
      const row=body?.supplier;if(!row||typeof row!=='object')return Response.json({error:'ข้อมูล Supplier ไม่ถูกต้อง'},{status:400,headers:cors});
      const code=String(row.product_code||'').trim().toUpperCase(),name=String(row.supplier_name||'').trim(),id=String(row.id||'');
      if(!code||code.length>100||!name||name.length>200||id&&!uuidPattern.test(id))return Response.json({error:'กรอกรหัส SKU และชื่อ Supplier ให้ถูกต้อง'},{status:400,headers:cors});
      const saved={product_code:code,supplier_name:name,actor_id:user.id,actor_name:String(profile.username||'').trim().slice(0,100),updated_at:new Date().toISOString()};
      const editing=!!id,url=editing?`${DB_URL}/rest/v1/packaging_receiving_suppliers?id=eq.${encodeURIComponent(id)}`:`${DB_URL}/rest/v1/packaging_receiving_suppliers`;
      const response=await fetch(url,{method:editing?'PATCH':'POST',headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`,'content-type':'application/json',prefer:'return=representation'},body:JSON.stringify(saved)});
      const rows=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:response.status===409?'Supplier นี้ถูกเพิ่มไว้แล้วสำหรับ SKU นี้':'บันทึก Supplier ไม่สำเร็จ'},{status:response.status,headers:cors});
      if(!rows?.[0])return Response.json({error:'ไม่พบ Supplier เดิมที่ต้องการแก้ไข'},{status:404,headers:cors});
      return Response.json({data:rows[0]},{headers:cors});
    }
    if(action==='list'){
      const response=await fetch(`${DB_URL}/rest/v1/packaging_receipts?select=*&order=received_date.desc,received_time.desc&limit=5000`,{headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`}});
      const rows=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:'โหลดสมุดรับเข้าไม่สำเร็จ'},{status:response.status,headers:cors});
      return Response.json({data:rows},{headers:cors});
    }
    if(action==='delete'){
      if(!uuidPattern.test(String(body?.id||'')))return Response.json({error:'รหัสรายการไม่ถูกต้อง'},{status:400,headers:cors});
      const response=await fetch(`${DB_URL}/rest/v1/packaging_receipts?id=eq.${body.id}`,{method:'DELETE',headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`,prefer:'return=representation'}});
      if(!response.ok)return Response.json({error:'ลบรายการไม่สำเร็จ'},{status:response.status,headers:cors});
      return Response.json({data:{deleted:true}},{headers:cors});
    }
    if(action==='save'){
      const row=body?.record;
      if(!row||typeof row!=='object'||!uuidPattern.test(String(row.id||'')))return Response.json({error:'ข้อมูลรายการไม่ถูกต้อง'},{status:400,headers:cors});
      const code=String(row.product_code||'').trim().toUpperCase(),name=String(row.product_name||'').trim(),unit=String(row.unit||'').trim();
      const quantity=Number(row.quantity),receivedDate=String(row.received_date||''),receivedTime=String(row.received_time||'');
      if(!/^\d{4}-\d{2}-\d{2}$/.test(receivedDate)||!/^\d{2}:\d{2}(:\d{2})?$/.test(receivedTime)||!Number.isFinite(quantity)||quantity<=0||quantity>999999999999.999||Math.round(quantity*1000)!==quantity*1000||!code||code.length>100||!name||name.length>500||!unit||unit.length>80)
        return Response.json({error:'วันที่ เวลา SKU จำนวน หรือหน่วยไม่ถูกต้อง'},{status:400,headers:cors});
      const text=(value,max)=>String(value||'').trim().slice(0,max);
      const saved={id:row.id,received_date:receivedDate,received_time:receivedTime.length===5?`${receivedTime}:00`:receivedTime,receiving_no:text(row.receiving_no,80),product_code:code,product_name:name,quantity,unit,po_no:text(row.po_no,100),lot_no:text(row.lot_no,120),supplier_name:text(row.supplier_name,200),remarks:text(row.remarks,500),actor_id:user.id,actor_name:text(profile.username,100),updated_at:new Date().toISOString()};
      if(!saved.receiving_no||!saved.supplier_name)return Response.json({error:'กรอก Receiving No. และ Supplier ให้ครบ'},{status:400,headers:cors});
      const response=await fetch(`${DB_URL}/rest/v1/packaging_receipts?on_conflict=id`,{method:'POST',headers:{apikey:SERVICE_KEY,authorization:`Bearer ${SERVICE_KEY}`,'content-type':'application/json',prefer:'resolution=merge-duplicates,return=representation'},body:JSON.stringify(saved)});
      const result=await response.json().catch(()=>null);if(!response.ok)return Response.json({error:'บันทึกลง Supabase ไม่สำเร็จ'},{status:response.status,headers:cors});
      return Response.json({data:result?.[0]||saved},{headers:cors});
    }
    return Response.json({error:'ไม่รู้จักคำสั่ง'},{status:400,headers:cors});
  }catch(_){return Response.json({error:'เชื่อมต่อระบบรับเข้าไม่ได้ กรุณาลองใหม่'},{status:500,headers:cors});}
});
