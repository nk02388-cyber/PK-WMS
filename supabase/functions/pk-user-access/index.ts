// Deploy with JWT verification OFF: login is public, while every management action
// verifies the caller's bearer token and admin profile inside this function.
const url = Deno.env.get('SUPABASE_URL');
const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const allowedOrigins = new Set([
  'https://nk02388-cyber.github.io',
  'https://bcl-wms.vercel.app',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
]);


function response(origin, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'access-control-allow-origin': allowedOrigins.has(origin) ? origin : 'https://nk02388-cyber.github.io',
      'access-control-allow-headers': 'authorization, apikey, content-type',
      'access-control-allow-methods': 'POST, OPTIONS',
      vary: 'Origin',
    },
  });
}


async function backend(path, key, init = {}) {
  return fetch(`${url}${path}`, {
    ...init,
    headers: {
      apikey: key,
      authorization: `Bearer ${key}`,
      'content-type': 'application/json',
      ...init.headers,
    },
  });
}


const validUsername = (name) => typeof name === 'string' && /^[a-z][a-z0-9._-]{2,31}$/i.test(name);
const validPassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 128;
const validPin = (pin) => typeof pin === 'string' && /^[0-9]{6}$/.test(pin);
const menus = new Set(['stock','incoming','floorplan','product-history','reorder','bompk','bom-plan','reconcile','cycle-counts','scrap','print-labels','daily-receive','daily-issue','receipt-plan','warehouse-operations','audit']);
const validMenus = (value) => Array.isArray(value) && value.length > 0 && value.length <= menus.size
  && value.every(menu => typeof menu === 'string' && menus.has(menu))
  && new Set(value).size === value.length;

async function pinPassword(username, pin) {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(serviceKey),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key,
    encoder.encode(`bcl-wms-pin-v1:${username}:${pin}`));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('');
  return `Bcl!${hex}9`;
}


Deno.serve(async (request) => {
  const origin = request.headers.get('origin') || '';
  if (request.method === 'OPTIONS') return response(origin, 200, {});
  if (request.method !== 'POST') return response(origin, 405, { error: 'Method not allowed' });
  if (!allowedOrigins.has(origin)) return response(origin, 403, { error: 'Origin not allowed' });
  let input;
  try {
    if (Number(request.headers.get('content-length') || 0) > 140000) throw new Error('Too large');
    const body = await request.text();
    if (new TextEncoder().encode(body).length > 140000) throw new Error('Too large');
    input = JSON.parse(body);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid body');
  } catch {
    return response(origin, 400, { error: 'Invalid request' });
  }
  const action = input.action;
  if (action !== 'set_avatar' && new TextEncoder().encode(JSON.stringify(input)).length > 8192) return response(origin, 400, { error: 'Invalid request' });


  if (action === 'login') {
    if (!validUsername(input.username) || typeof input.password !== 'string')
      return response(origin, 401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    const username = input.username.toLowerCase() === 'admin' ? 'Admin' : input.username.toLowerCase();
    const profileResponse = await backend(`/rest/v1/app_users?select=email,active&username=eq.${encodeURIComponent(username)}&limit=1`, serviceKey);
    if (!profileResponse.ok) return response(origin, 503, { error: 'ระบบเข้าสู่ระบบไม่พร้อม' });
    const [profile] = await profileResponse.json();
    if (!profile?.active) return response(origin, 401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    const usesPin = profile.email.endsWith('@pin.bcl-wms.local');
    if (usesPin && !validPin(input.password))
      return response(origin, 401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    const password = usesPin ? await pinPassword(profile.email.split('@')[0], input.password) : input.password;
    const signIn = await backend('/auth/v1/token?grant_type=password', anonKey, {
      method: 'POST', body: JSON.stringify({ email: profile.email, password }),
    });
    if (!signIn.ok) return response(origin, 401, { error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    const session = await signIn.json();
    return response(origin, 200, { access_token: session.access_token, refresh_token: session.refresh_token });
  }


  const jwt = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  if (!jwt) return response(origin, 401, { error: 'กรุณาเข้าสู่ระบบ' });
  const verified = await backend('/auth/v1/user', anonKey, {
    headers: { authorization: `Bearer ${jwt}` },
  });
  if (!verified.ok) return response(origin, 401, { error: 'เซสชันหมดอายุ' });
  const caller = await verified.json();
  const roleResponse = await backend(`/rest/v1/app_users?select=role,active&id=eq.${encodeURIComponent(caller.id)}&limit=1`, serviceKey);
  const adminProfile = roleResponse.ok ? (await roleResponse.json())[0] : null;
  if (action === 'set_avatar') {
    if (!adminProfile?.active) return response(origin, 403, {error:'บัญชีไม่ได้รับสิทธิ์'});
    const id = input.id === undefined ? caller.id : input.id;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id)) return response(origin,400,{error:'ผู้ใช้ไม่ถูกต้อง'});
    if (id !== caller.id && adminProfile.role !== 'admin') return response(origin,403,{error:'เปลี่ยนได้เฉพาะรูปของตัวเอง'});
    const target = await backend('/rest/v1/app_users?select=active&id=eq.'+encodeURIComponent(id)+'&limit=1',serviceKey);
    if (!target.ok || !(await target.json())[0]?.active) return response(origin,404,{error:'ไม่พบผู้ใช้'});
    let bytes;
    try {
      if (typeof input.image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(input.image)) throw new Error();
      const raw = atob(input.image.split(',')[1]); bytes = Uint8Array.from(raw, c=>c.charCodeAt(0));
      if (bytes.length > 98304 || bytes.length < 4 || bytes[0] !== 255 || bytes[1] !== 216 || bytes[2] !== 255 || bytes.at(-2) !== 255 || bytes.at(-1) !== 217) throw new Error();
    } catch { return response(origin,400,{error:'รูปไม่ถูกต้องหรือมีขนาดใหญ่เกินไป'}); }
    const upload = await backend('/storage/v1/object/profile-avatars/'+id+'/avatar.jpg',serviceKey,{method:'POST',headers:{'content-type':'image/jpeg','x-upsert':'true','cache-control':'max-age=0'},body:bytes});
    if (!upload.ok) return response(origin,503,{error:'อัปโหลดรูปไม่สำเร็จ กรุณาลองใหม่'});
    const avatar_url = url+'/storage/v1/object/public/profile-avatars/'+id+'/avatar.jpg?v='+Date.now();
    const saved = await backend('/rest/v1/app_users?id=eq.'+encodeURIComponent(id),serviceKey,{method:'PATCH',body:JSON.stringify({avatar_url})});
    return response(origin,saved.ok?200:503,saved.ok?{avatar_url}:{error:'บันทึกรูปไม่สำเร็จ กรุณาลองใหม่'});
  }
  if (!adminProfile?.active || adminProfile.role !== 'admin')
    return response(origin, 403, { error: 'เฉพาะผู้ดูแลระบบ' });


  if (action === 'list') {
    const result = await backend('/rest/v1/app_users?select=id,username,email,role,menu_access,created_at,avatar_url&active=eq.true&order=created_at.asc', serviceKey);
    return response(origin, result.ok ? 200 : 503, result.ok ? { users: (await result.json()).map(({email, ...user}) => ({...user, login_kind: email.endsWith('@pin.bcl-wms.local') ? 'pin' : 'password'})) } : { error: 'โหลดรายชื่อไม่สำเร็จ' });
  }


  if (action === 'create') {
    const username = typeof input.username === 'string' ? input.username.trim().toLowerCase() : '';
    // Supabase Auth needs an email identifier internally; staff sign in by username.
    const role = input.role === undefined ? 'user' : input.role;
    const kind = input.login_kind === undefined ? 'pin' : input.login_kind;
    const email = `${username}@${kind === 'pin' ? 'pin.' : ''}bcl-wms.local`;
    const pin = input.pin;
    const menuAccess = role === 'admin' ? [...menus] : (input.menu_access === undefined ? ['stock'] : input.menu_access);
    if (!['user','admin'].includes(role) || !['pin','password'].includes(kind))
      return response(origin, 400, { error: 'ประเภทบัญชีหรือการเข้าสู่ระบบไม่ถูกต้อง' });
    if (!validUsername(username) || username === 'admin' || (kind === 'pin' ? !validPin(pin) : !validPassword(input.password)))
      return response(origin, 400, { error: 'กรุณาระบุชื่อผู้ใช้และ PIN 6 หลัก หรือรหัสผ่าน 8–128 ตัวอักษร' });
    if (!validMenus(menuAccess))
      return response(origin, 400, { error: 'กรุณาเลือกอย่างน้อย 1 เมนู' });
    const exists = await backend(`/rest/v1/app_users?select=id&or=(username.eq.${encodeURIComponent(username)},email.eq.${encodeURIComponent(email)})&limit=1`, serviceKey);
    if (!exists.ok) return response(origin, 503, { error: 'ตรวจสอบผู้ใช้ไม่สำเร็จ' });
    if ((await exists.json()).length) return response(origin, 409, { error: 'ชื่อผู้ใช้นี้มีอยู่แล้ว' });
    const password = kind === 'pin' ? await pinPassword(username, pin) : input.password;
    const createdResponse = await backend('/auth/v1/admin/users', serviceKey, {
      method: 'POST', body: JSON.stringify({ email, password, email_confirm: true, user_metadata: { username, login_kind: kind === 'pin' ? 'pin-v1' : 'password' } }),
    });
    if (!createdResponse.ok) return response(origin, 400, { error: 'สร้างบัญชีไม่สำเร็จ กรุณาลองชื่อผู้ใช้อื่น' });
    const created = await createdResponse.json();
    const id = created.id || created.user?.id;
    if (!id) return response(origin, 503, { error: 'สร้างบัญชีไม่ครบ กรุณาตรวจสอบใน Supabase' });
    const profile = await backend('/rest/v1/app_users', serviceKey, {
      method: 'POST', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ id, username, email, role, menu_access: menuAccess }),
    });
    if (!profile.ok) {
      await backend(`/auth/v1/admin/users/${encodeURIComponent(id)}`, serviceKey, { method: 'DELETE' });
      return response(origin, 503, { error: 'สร้างโปรไฟล์ไม่สำเร็จและย้อนบัญชีแล้ว' });
    }
    return response(origin, 201, { id, username, role });
  }

  if (action === 'set_username') {
    const id = typeof input.id === 'string' ? input.id : '';
    const raw = typeof input.username === 'string' ? input.username.trim() : '';
    const username = raw.toLowerCase() === 'admin' ? 'Admin' : raw.toLowerCase();
    if (!/^[0-9a-f-]{36}$/i.test(id) || !validUsername(username))
      return response(origin,400,{error:'ชื่อผู้ใช้ต้องมี 3–32 ตัวอักษร เริ่มด้วยภาษาอังกฤษ และใช้ตัวเลข . _ - ได้'});
    const targetResponse = await backend('/rest/v1/app_users?select=username,email,role,active&id=eq.'+encodeURIComponent(id)+'&limit=1',serviceKey);
    if (!targetResponse.ok) return response(origin,503,{error:'โหลดบัญชีไม่สำเร็จ กรุณาลองใหม่'});
    const target = (await targetResponse.json())[0];
    if (!target?.active || !['admin','user'].includes(target.role)) return response(origin,404,{error:'ไม่พบบัญชีที่ใช้งานอยู่'});
    if (target.username === username) return response(origin,200,{id,username});
    const exists = await backend('/rest/v1/app_users?select=id&username=eq.'+encodeURIComponent(username)+'&id=neq.'+encodeURIComponent(id)+'&limit=1',serviceKey);
    if (!exists.ok) return response(origin,503,{error:'ตรวจสอบชื่อไม่สำเร็จ กรุณาลองใหม่'});
    if ((await exists.json()).length) return response(origin,409,{error:'ชื่อผู้ใช้นี้มีอยู่แล้ว'});
    // Keep the Auth identity and internal email stable: existing PIN hashes depend on it.
    const saved = await backend('/rest/v1/app_users?id=eq.'+encodeURIComponent(id)+'&active=eq.true',serviceKey,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({username})});
    if (!saved.ok) { const error = await saved.json().catch(()=>({})); return response(origin,error.code === '23505'?409:503,{error:error.code === '23505'?'ชื่อผู้ใช้นี้มีอยู่แล้ว':'เปลี่ยนชื่อไม่สำเร็จ กรุณาลองใหม่'}); }
    const rows = await saved.json();
    return response(origin,rows.length?200:404,rows.length?{id,username}:{error:'ไม่พบบัญชีที่ใช้งานอยู่'});
  }

  if (action === 'set_credential') {
    const id = typeof input.id === 'string' ? input.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(id)) return response(origin, 400, { error: 'บัญชีไม่ถูกต้อง' });
    const targetResponse = await backend(`/rest/v1/app_users?select=username,email,role,active&id=eq.${encodeURIComponent(id)}&limit=1`, serviceKey);
    const target = targetResponse.ok ? (await targetResponse.json())[0] : null;
    if (!target?.active || !['admin','user'].includes(target.role))
      return response(origin, 400, { error: 'ไม่พบบัญชีที่ใช้งานอยู่' });
    const usesPin = target.email.endsWith('@pin.bcl-wms.local');
    if (usesPin ? !validPin(input.credential) : !validPassword(input.credential))
      return response(origin, 400, { error: usesPin ? 'กรอก PIN ตัวเลข 6 หลัก' : 'กรอกรหัสผ่าน 8–128 ตัวอักษร' });
    const password = usesPin ? await pinPassword(target.email.split('@')[0], input.credential) : input.credential;
    const updated = await backend(`/auth/v1/admin/users/${encodeURIComponent(id)}`, serviceKey, {
      method: 'PUT', body: JSON.stringify({ password }),
    });
    return response(origin, updated.ok ? 200 : 503, updated.ok ? { updated: true } : { error: 'เปลี่ยนรหัสไม่สำเร็จ กรุณาลองใหม่' });
  }

  if (action === 'set_menu_access') {
    const id = typeof input.id === 'string' ? input.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(id) || !validMenus(input.menu_access))
      return response(origin, 400, { error: 'รายการสิทธิ์ไม่ถูกต้อง' });
    const targetResponse = await backend(`/rest/v1/app_users?select=role,active&id=eq.${encodeURIComponent(id)}&limit=1`, serviceKey);
    const target = targetResponse.ok ? (await targetResponse.json())[0] : null;
    if (!target?.active || target.role !== 'user')
      return response(origin, 400, { error: 'กำหนดสิทธิ์ได้เฉพาะผู้ใช้ย่อยที่ใช้งานอยู่' });
    const updated = await backend(`/rest/v1/app_users?id=eq.${encodeURIComponent(id)}`, serviceKey, {
      method: 'PATCH', headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({ menu_access: input.menu_access }),
    });
    return response(origin, updated.ok ? 200 : 503, updated.ok
      ? { id, menu_access: input.menu_access } : { error: 'บันทึกสิทธิ์ไม่สำเร็จ' });
  }


  if (action === 'delete') {
    const id = typeof input.id === 'string' ? input.id : '';
    if (!/^[0-9a-f-]{36}$/i.test(id) || id === caller.id)
      return response(origin, 400, { error: 'ไม่สามารถลบบัญชีนี้ได้' });
    const targetResponse = await backend(`/rest/v1/app_users?select=role&id=eq.${encodeURIComponent(id)}&limit=1`, serviceKey);
    if (!targetResponse.ok || (await targetResponse.json())[0]?.role !== 'user')
      return response(origin, 400, { error: 'ลบได้เฉพาะผู้ใช้ย่อย' });
    const disabled = await backend(`/rest/v1/app_users?id=eq.${encodeURIComponent(id)}`, serviceKey, {
      method: 'PATCH', body: JSON.stringify({ active: false }),
    });
    if (!disabled.ok) return response(origin, 503, { error: 'ปิดสิทธิ์ผู้ใช้ไม่สำเร็จ' });
    const removed = await backend(`/auth/v1/admin/users/${encodeURIComponent(id)}`, serviceKey, { method: 'DELETE' });
    if (!removed.ok) return response(origin, 503, { error: 'ปิดสิทธิ์แล้ว แต่ลบบัญชีไม่สำเร็จ กรุณาตรวจสอบใน Supabase' });
    await backend(`/rest/v1/app_users?id=eq.${encodeURIComponent(id)}`, serviceKey, { method: 'DELETE' });
    return response(origin, 200, { deleted: true });
  }


  return response(origin, 400, { error: 'Unknown action' });
});
