const allowedOrigins = new Set([
  "https://www.hakkabakka.in",
  "https://hakkabakka.in",
  "https://hakkabakka-admin-dashboard.pages.dev",
  "https://2153dc98.hakkabakka-admin-dashboard.pages.dev",
  "https://b062c4b0.hakkabakka-admin-dashboard.pages.dev"
]);
function isAllowedOrigin(origin) {
  if (!origin) return false;
  if (allowedOrigins.has(origin)) return true;
  // Cloudflare Pages preview deployment IDs change on each deployment.
  // Allow only HTTPS previews belonging to this exact Pages project.
  return /^https:\/\/[a-z0-9-]+\.hakkabakka-admin-dashboard\.pages\.dev$/.test(origin);
}
function corsHeaders(req) {
  const origin = req.headers.get("Origin");
  const h = new Headers({
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  });
  if (isAllowedOrigin(origin)) h.set("Access-Control-Allow-Origin", origin);
  return h;
}
const json = (req, data, status=200) => {
  const headers = corsHeaders(req);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), {status, headers});
};
const cookieName = "hb_admin_session";
function b64(bytes){return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");}
async function sha(text){const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text));return [...new Uint8Array(d)].map(b=>b.toString(16).padStart(2,"0")).join("");}
function parseCookie(req,name){const s=req.headers.get("Cookie")||"";const m=s.split(";").map(x=>x.trim()).find(x=>x.startsWith(name+"="));return m?decodeURIComponent(m.slice(name.length+1)):"";}
function setCookie(token,maxAge){return cookieName+"="+encodeURIComponent(token)+"; Path=/api; HttpOnly; Secure; SameSite=None; Max-Age="+maxAge;}
async function session(req,env){const token=parseCookie(req,cookieName);if(!token)return false;const h=await sha(token);const row=await env.DB.prepare("SELECT token_hash, expires_at FROM admin_sessions WHERE token_hash=?").bind(h).first();if(!row||row.expires_at<Date.now())return false;return true;}
function validOrigin(req){const origin=req.headers.get("Origin");return !origin||isAllowedOrigin(origin);}
async function handle(req,env){
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:corsHeaders(req)});
 if(!validOrigin(req))return json(req,{error:"Origin not allowed"},403);
 const url=new URL(req.url), p=url.pathname;
 if(p==="/api/health"&&req.method==="GET")return json(req,{ok:true,app:"HakkaBakka Admin API",mode:"protected"});
 if(p==="/api/public/banner"&&req.method==="GET"){
   const row=await env.DB.prepare("SELECT value,updated_at FROM app_content WHERE key='homepage'").first();
   let content={};try{content=row?JSON.parse(row.value):{}}catch{}
   const banner=content&&content.banner&&content.banner.published===true?content.banner:null;
   return json(req,{banner,updatedAt:row?.updated_at||null});
 }
 if(p==="/api/banner"&&req.method==="PUT"){
   const b=await req.json().catch(()=>null);
   if(!b||typeof b.title!=="string"||!b.title.trim()||b.title.length>160||typeof b.image!=="string"||!/^https:\/\//i.test(b.image)||b.image.length>2000||typeof b.caption!=="string"||b.caption.length>500||typeof b.published!=="boolean")return json(req,{error:"Enter a headline, HTTPS image URL, caption and publish status."},400);
   const old=await env.DB.prepare("SELECT value FROM app_content WHERE key='homepage'").first();
   let content={};try{content=old?JSON.parse(old.value):{}}catch{}
   content.banner={title:b.title.trim(),image:b.image.trim(),caption:b.caption.trim(),published:b.published,updatedAt:Date.now()};
   const now=Date.now();
   await env.DB.prepare("INSERT INTO app_content(key,value,updated_at) VALUES('homepage',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(JSON.stringify(content),now).run();
   return json(req,{ok:true,published:b.published,updatedAt:now});
 }
 if(p==="/api/public/menu"&&req.method==="GET"){
   const {results=[]}=await env.DB.prepare("SELECT name,category,price,image_url FROM menu_items WHERE is_published=1 AND available=1 ORDER BY sort_order,category,name").all();
   return json(req,{items:results,source:"admin-published-menu"});
 }
 if(p==="/api/login"&&req.method==="POST"){
   const body=await req.json().catch(()=>null);if(!body||typeof body.password!=="string"||body.password.length>200)return json(req,{error:"Invalid request"},400);
   if(!env.ADMIN_PASSWORD)return json(req,{error:"Admin password secret is not configured"},503);
   const expected=await sha(env.ADMIN_PASSWORD), supplied=await sha(body.password);
   if(expected!==supplied){await new Promise(r=>setTimeout(r,500));return json(req,{error:"Invalid credentials"},401);}
   const token=b64(crypto.getRandomValues(new Uint8Array(32)));
   const expires=Date.now()+8*60*60*1000;
   await env.DB.prepare("INSERT INTO admin_sessions(token_hash,expires_at,created_at) VALUES(?,?,?)").bind(await sha(token),expires,Date.now()).run();
   return new Response(JSON.stringify({ok:true,expiresAt:expires}),{status:200,headers:{"Content-Type":"application/json","Cache-Control":"no-store",...Object.fromEntries(corsHeaders(req)),"Set-Cookie":setCookie(token,28800)}});
 }
 if(p==="/api/logout"&&req.method==="POST"){const token=parseCookie(req,cookieName);if(token)await env.DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(await sha(token)).run();return new Response(JSON.stringify({ok:true}),{status:200,headers:{"Content-Type":"application/json","Cache-Control":"no-store",...Object.fromEntries(corsHeaders(req)),"Set-Cookie":setCookie("",0)}});}
 if(!await session(req,env))return json(req,{error:"Authentication required"},401);
 if(p==="/api/delivery"&&req.method==="GET"){
   if(!env.ORDERS_DB)return json(req,{error:"Online orders database is not connected"},503);
   const {results:drivers=[]}=await env.ORDERS_DB.prepare("SELECT d.id,d.name,d.mobile,d.driver_type,d.active,d.availability,d.updated_at,l.latitude,l.longitude,l.accuracy,l.updated_at AS location_updated,(SELECT COUNT(*) FROM hb_delivery_assignments a WHERE a.driver_id=d.id AND a.status IN ('assigned','accepted','picked_up','on_the_way','reached')) AS active_jobs FROM hb_drivers d LEFT JOIN hb_driver_locations l ON l.driver_id=d.id ORDER BY d.active DESC,d.availability DESC,d.name").all();
   const {results:orders=[]}=await env.ORDERS_DB.prepare("SELECT o.order_number,o.customer_name,o.mobile,o.items_json,o.total_amount,o.order_status,o.payment_status,o.created_at FROM orders o LEFT JOIN hb_delivery_assignments a ON a.order_number=o.order_number AND a.status NOT IN ('rejected','cancelled') WHERE UPPER(COALESCE(o.order_status,'')) IN ('NEW','ACCEPTED','PREPARING','READY','COMPLETED') AND UPPER(COALESCE(o.payment_status,''))='PAID' AND json_extract(o.items_json,'$.order_type')='Home Delivery' AND a.id IS NULL ORDER BY o.created_at DESC LIMIT 60").all();
   const {results:assignments=[]}=await env.ORDERS_DB.prepare("SELECT a.id,a.order_number,a.status,a.delivery_fee,a.assigned_at,d.name AS driver_name,d.mobile AS driver_mobile,l.latitude,l.longitude,l.updated_at AS location_updated FROM hb_delivery_assignments a JOIN hb_drivers d ON d.id=a.driver_id LEFT JOIN hb_driver_locations l ON l.driver_id=d.id WHERE a.status NOT IN ('delivered','cancelled','rejected') ORDER BY a.assigned_at DESC LIMIT 60").all();
   return json(req,{drivers,orders,assignments});
 }
 if(p==="/api/delivery/drivers"&&req.method==="POST"){
   const b=await req.json().catch(()=>null);const mobile=String(b?.mobile||"").replace(/\\D/g,"").slice(-10);const pin=String(b?.pin||"");
   if(!b||typeof b.name!=="string"||b.name.trim().length<2||!/^[0-9]{10}$/.test(mobile)||!/^[0-9]{4,8}$/.test(pin)||!["own","external"].includes(b.driver_type))return json(req,{error:"Enter name, 10-digit mobile, 4–8 digit PIN and driver type"},400);
   const id=crypto.randomUUID(),now=new Date().toISOString();
   try{await env.ORDERS_DB.prepare("INSERT INTO hb_drivers(id,name,mobile,driver_type,pin_hash,active,availability,created_at,updated_at) VALUES(?,?,?,?,?,1,'offline',?,?)").bind(id,b.name.trim().slice(0,80),mobile,b.driver_type,await sha(pin),now,now).run()}catch(e){return json(req,{error:"Mobile number already registered or driver could not be saved"},409)}
   return json(req,{ok:true,id,name:b.name.trim(),mobile,driver_type:b.driver_type},201);
 }
 if(p==="/api/delivery/broadcast"&&req.method==="POST"){
   const b=await req.json().catch(()=>null),orderNo=String(b?.order_number||"").trim();
   if(!orderNo)return json(req,{error:"Select an online order"} ,400);
   const order=await env.ORDERS_DB.prepare("SELECT order_number,mobile,items_json,payment_status,order_status FROM orders WHERE order_number=?").bind(orderNo).first();
   if(!order)return json(req,{error:"Online order not found"},404);
   if(String(order.payment_status||"").toUpperCase()!=="PAID")return json(req,{error:"Only Cashfree-paid orders can be broadcast"},409);
   let details={};try{details=JSON.parse(order.items_json||"{}")}catch{}
   if(!["Home Delivery","Home delivery"].includes(String(details.order_type||"")))return json(req,{error:"Broadcast is only for Home Delivery orders"},409);
   const existing=await env.ORDERS_DB.prepare("SELECT id,status FROM hb_delivery_assignments WHERE order_number=?").bind(orderNo).first();
   if(existing&& !["rejected","cancelled","expired"].includes(existing.status))return json(req,{error:"This order is already assigned"},409);
   await env.ORDERS_DB.prepare("UPDATE hb_delivery_offers SET status='expired' WHERE order_number=? AND status='pending'").bind(orderNo).run();
   const {results:drivers=[]}=await env.ORDERS_DB.prepare("SELECT id FROM hb_drivers WHERE active=1 AND availability='online'").all();
   if(!drivers.length)return json(req,{error:"No active online riders are available"},409);
   const fee=Number(details.delivery_charges||0);if(!Number.isFinite(fee)||fee<0||fee>5000)return json(req,{error:"Invalid delivery fee"},422);
   const otp=()=>String(crypto.getRandomValues(new Uint32Array(1))[0]%900000+100000);
   const pickupOtp=otp(),deliveryOtp=otp(),pickupHash=await sha(pickupOtp),deliveryHash=await sha(deliveryOtp),now=new Date().toISOString(),expires=new Date(Date.now()+30000).toISOString();
   for(const d of drivers){await env.ORDERS_DB.prepare("INSERT INTO hb_delivery_offers(id,order_number,driver_id,delivery_fee,status,expires_at,created_at,pickup_otp_hash,delivery_otp_hash) VALUES(?,?,?,?,'pending',?,?,?,?) ON CONFLICT(order_number,driver_id) DO UPDATE SET delivery_fee=excluded.delivery_fee,status='pending',expires_at=excluded.expires_at,created_at=excluded.created_at,pickup_otp_hash=excluded.pickup_otp_hash,delivery_otp_hash=excluded.delivery_otp_hash").bind(crypto.randomUUID(),orderNo,d.id,fee,expires,now,pickupHash,deliveryHash).run();}
   await env.ORDERS_DB.prepare("INSERT INTO hb_delivery_events(id,assignment_id,status,note,created_at) VALUES(?,?,'broadcast',?,?)").bind(crypto.randomUUID(),"BROADCAST:"+orderNo,"Broadcast to "+drivers.length+" online riders; expires in 30 seconds.",now).run().catch(()=>{});
   return json(req,{ok:true,order_number:orderNo,delivery_fee:fee,notified_riders:drivers.length,expires_at:expires,pickup_otp:pickupOtp,channel:"driver_app"},201);
 }
 if(p==="/api/delivery/assign"&&req.method==="POST"){
 const b=await req.json().catch(()=>null),orderNo=String(b?.order_number||"").trim();
 if(!b||!orderNo||orderNo.length>80)return json(req,{error:"Select a valid online order"},400);
 const order=await env.ORDERS_DB.prepare("SELECT order_number,items_json FROM orders WHERE order_number=?").bind(orderNo).first();
 if(!order)return json(req,{error:"Online order not found"},404);
 let details={};try{details=JSON.parse(order.items_json||"{}")}catch{}
 const fee=Number(details.delivery_charges||0),address=String(details.address||"").trim();
 if(!Number.isFinite(fee)||fee<0||fee>5000)return json(req,{error:"Order delivery charge is invalid"},422);
 if(!address)return json(req,{error:"Customer delivery address is missing; nearest driver cannot be calculated."},422);
 const old=await env.ORDERS_DB.prepare("SELECT id,status FROM hb_delivery_assignments WHERE order_number=?").bind(orderNo).first();
 if(old&&![ "rejected","cancelled" ].includes(old.status))return json(req,{error:"Order already has an active driver assignment"},409);
 let point=null;
 try{const g=await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q="+encodeURIComponent(address+", Jalandhar, Punjab, India"),{headers:{"User-Agent":"HakkaBakkaDelivery/1.0","Accept":"application/json"}});if(g.ok){const a=await g.json();if(a?.[0])point={lat:Number(a[0].lat),lon:Number(a[0].lon)};}}catch{}
 if(!point)return json(req,{error:"Customer address location could not be verified. Please check the address."},422);
 const {results:ds=[]}=await env.ORDERS_DB.prepare("SELECT d.id,d.name,d.availability,d.active,l.latitude,l.longitude,l.updated_at,(SELECT COUNT(*) FROM hb_delivery_assignments a WHERE a.driver_id=d.id AND a.status IN ('assigned','accepted','picked_up','on_the_way','reached')) AS active_jobs FROM hb_drivers d JOIN hb_driver_locations l ON l.driver_id=d.id WHERE d.active=1 AND d.availability='online'").all();
 const now=Date.now(),fresh=ds.filter(x=>x.latitude!=null&&x.longitude!=null&&now-Date.parse(x.updated_at)<300000);
 if(!fresh.length)return json(req,{error:"No online driver has fresh GPS. Ask drivers to open Driver App, allow location and stay Online."},409);
 const rad=x=>x*Math.PI/180,dist=x=>{const a=rad(Number(x.latitude)-point.lat),b=rad(Number(x.longitude)-point.lon),z=Math.sin(a/2)**2+Math.cos(rad(point.lat))*Math.cos(rad(Number(x.latitude)))*Math.sin(b/2)**2;return 6371*2*Math.atan2(Math.sqrt(z),Math.sqrt(1-z));};
 fresh.sort((a,b)=>dist(a)-dist(b)||Number(a.active_jobs)-Number(b.active_jobs));
 const driver=fresh[0],km=Number(dist(driver).toFixed(2)),id=old?.id||crypto.randomUUID();
 const pickupOtp=String(crypto.getRandomValues(new Uint32Array(1))[0]%900000+100000),deliveryOtp=String(crypto.getRandomValues(new Uint32Array(1))[0]%900000+100000),nowIso=new Date().toISOString();
 if(old)await env.ORDERS_DB.prepare("UPDATE hb_delivery_assignments SET driver_id=?,status='assigned',delivery_fee=?,assigned_at=?,updated_at=?,pickup_otp_hash=?,delivery_otp_hash=?,pickup_verified_at=NULL,delivered_at=NULL WHERE id=?").bind(driver.id,fee,nowIso,nowIso,await sha(pickupOtp),await sha(deliveryOtp),id).run();
 else await env.ORDERS_DB.prepare("INSERT INTO hb_delivery_assignments(id,order_number,driver_id,status,delivery_fee,assigned_at,updated_at,pickup_otp_hash,delivery_otp_hash) VALUES(?,?,?,'assigned',?,?,?,?,?)").bind(id,orderNo,driver.id,fee,nowIso,nowIso,await sha(pickupOtp),await sha(deliveryOtp)).run();
 await env.ORDERS_DB.prepare("INSERT INTO hb_delivery_events(id,assignment_id,status,note,created_at) VALUES(?,?, 'assigned',?,?)").bind(crypto.randomUUID(),id,"Auto-assigned to nearest driver "+driver.name+" ("+km+" km)",nowIso).run();
 return json(req,{ok:true,assignment_id:id,order_number:orderNo,driver_name:driver.name,distance_km:km,pickup_otp:pickupOtp,delivery_otp:deliveryOtp,delivery_fee:fee},201);
}
if(p==="/api/delivery/driver-active"&&req.method==="PUT"){
   const b=await req.json().catch(()=>null);if(!b||typeof b.id!=="string"||typeof b.active!=="boolean")return json(req,{error:"Invalid driver update"},400);
   await env.ORDERS_DB.prepare("UPDATE hb_drivers SET active=?,availability=CASE WHEN ?=0 THEN 'offline' ELSE availability END,updated_at=? WHERE id=?").bind(b.active?1:0,b.active?1:0,new Date().toISOString(),b.id).run();return json(req,{ok:true});
 }
 if(p==="/api/menu"&&req.method==="GET"){const {results=[]}=await env.DB.prepare("SELECT id,name,category,price,available,updated_at,image_url,is_published FROM menu_items ORDER BY category,name").all();return json(req,{items:results});}
 if(p==="/api/menu"&&req.method==="POST"){
   const b=await req.json().catch(()=>null);if(!b||typeof b.name!=="string"||!b.name.trim()||b.name.length>120||!Number.isFinite(Number(b.price))||Number(b.price)<0||typeof b.category!=="string"||b.category.length>60)return json(req,{error:"Invalid menu item"},400);
   const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO menu_items(id,name,category,price,available,updated_at,image_url,is_published) VALUES(?,?,?,?,1,?,?,0)").bind(id,b.name.trim(),b.category,Number(b.price),Date.now(),String(b.image_url||"").slice(0,1000)).run();return json(req,{ok:true,id,is_published:0},201);
 }
 const menuMatch=p.match(/^\/api\/menu\/([a-f0-9-]+)$/i);
 if(menuMatch&&req.method==="PUT"){const b=await req.json().catch(()=>null);if(!b||typeof b.name!=="string"||!b.name.trim()||!Number.isFinite(Number(b.price))||Number(b.price)<0)return json(req,{error:"Invalid menu item"},400);await env.DB.prepare("UPDATE menu_items SET name=?,category=?,price=?,available=?,updated_at=?,image_url=COALESCE(?,image_url),is_published=COALESCE(?,is_published) WHERE id=?").bind(b.name.trim(),String(b.category||"General"),Number(b.price),b.available===false?0:1,Date.now(),typeof b.image_url==="string"?b.image_url.slice(0,1000):null,(b.is_published===true||b.is_published===1)?1:(b.is_published===false||b.is_published===0)?0:null,menuMatch[1]).run();return json(req,{ok:true});}
 if(menuMatch&&req.method==="DELETE"){await env.DB.prepare("DELETE FROM menu_items WHERE id=?").bind(menuMatch[1]).run();return json(req,{ok:true});}
 if(p==="/api/offers"&&req.method==="GET"){const {results=[]}=await env.DB.prepare("SELECT id,title,details,active,updated_at FROM offers ORDER BY updated_at DESC").all();return json(req,{items:results});}
 if(p==="/api/offers"&&req.method==="POST"){const b=await req.json().catch(()=>null);if(!b||typeof b.title!=="string"||!b.title.trim()||b.title.length>120)return json(req,{error:"Invalid offer"},400);const id=crypto.randomUUID();await env.DB.prepare("INSERT INTO offers(id,title,details,active,updated_at) VALUES(?,?,?,1,?)").bind(id,b.title.trim(),String(b.details||"").slice(0,1000),Date.now()).run();return json(req,{ok:true,id},201);}
 if(p==="/api/content"&&req.method==="GET"){const row=await env.DB.prepare("SELECT value,updated_at FROM app_content WHERE key='homepage'").first();return json(req,{content:row?JSON.parse(row.value):{latestPosts:[],announcements:[]},updatedAt:row?.updated_at||null});}
 if(p==="/api/content"&&req.method==="PUT"){const b=await req.json().catch(()=>null);if(!b||typeof b!=="object"||JSON.stringify(b).length>100000)return json(req,{error:"Invalid or oversized content"},400);const now=Date.now();await env.DB.prepare("INSERT INTO app_content(key,value,updated_at) VALUES('homepage',?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=excluded.updated_at").bind(JSON.stringify(b),now).run();return json(req,{ok:true,updatedAt:now});}
 if(p==="/api/orders"&&req.method==="POST"){
   const b=await req.json().catch(()=>null);
   if(!b||!Array.isArray(b.items)||b.items.length<1||b.items.length>100||!Number.isFinite(Number(b.total))||Number(b.total)<0||typeof b.orderType!=="string")return json(req,{error:"Invalid POS order"},400);
   const id=crypto.randomUUID(), orderRef="HB-"+Date.now().toString(36).toUpperCase();
   const now=Date.now(), payload=JSON.stringify({source:"admin-pos",orderType:b.orderType,notes:String(b.notes||"").slice(0,1000),items:b.items.map(x=>({name:String(x.name||"").slice(0,120),price:Number(x.price),qty:Math.max(1,Math.min(99,Number(x.qty)||1))}))});
   await env.DB.prepare("INSERT INTO orders(id,order_ref,status,total,payment_status,payload,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?)").bind(id,orderRef,"open",""+Number(b.total),"unpaid",payload,now,now).run();
   return json(req,{ok:true,id,orderRef,status:"open",payment_status:"unpaid",total:Number(b.total),created_at:now},201);
 }
 const orderMatch=p.match(/^\/api\/orders\/([a-f0-9-]+)$/i);
 if(orderMatch&&req.method==="PUT"){
   const b=await req.json().catch(()=>null);
   if(!b||(!["open","completed","cancelled"].includes(b.status)&&!["unpaid","paid","refunded"].includes(b.payment_status)))return json(req,{error:"Invalid order update"},400);
   const row=await env.DB.prepare("SELECT id FROM orders WHERE id=?").bind(orderMatch[1]).first();
   if(!row)return json(req,{error:"Order not found"},404);
   if(["open","completed","cancelled"].includes(b.status))await env.DB.prepare("UPDATE orders SET status=?,updated_at=? WHERE id=?").bind(b.status,Date.now(),orderMatch[1]).run();
   if(["unpaid","paid","refunded"].includes(b.payment_status))await env.DB.prepare("UPDATE orders SET payment_status=?,updated_at=? WHERE id=?").bind(b.payment_status,Date.now(),orderMatch[1]).run();
   return json(req,{ok:true});
 }
 if(p==="/api/orders"&&req.method==="GET"){
   const {results=[]}=await env.DB.prepare("SELECT id,order_ref,status,total,payment_status,payload,created_at,updated_at FROM orders ORDER BY created_at DESC LIMIT 100").all();
   let customerOrders=[];
   const customerOrdersConfigured=!!env.ORDERS_DB;
   if(env.ORDERS_DB){
     const {results:rows=[]}=await env.ORDERS_DB.prepare("SELECT order_number,customer_name,mobile,items_json,total_amount,payment_status,order_status,created_at,cancellation_reason,customer_email FROM orders ORDER BY created_at DESC LIMIT 100").all();
     customerOrders=rows.map(x=>{
       let details={};try{details=JSON.parse(x.items_json||"{}")}catch{}
       const orderType=details.order_type||"Online";
       return {id:"online:"+String(x.order_number),order_ref:String(x.order_number),status:String(x.order_status||"NEW"),total:Number(x.total_amount||0),payment_status:String(x.payment_status||"PENDING"),payload:JSON.stringify({source:"customer-website",orderType,customer_name:x.customer_name||"",phone:x.mobile||"",email:x.customer_email||"",address:details.address||"",items:Array.isArray(details.items)?details.items:[],special_instructions:details.special_instructions||"",cancellation_reason:x.cancellation_reason||""}),created_at:x.created_at?new Date(x.created_at).getTime():0,source:"customer-website",read_only:false};
     });
   }
   return json(req,{items:[...customerOrders,...results].sort((a,b)=>Number(b.created_at||0)-Number(a.created_at||0)).slice(0,100),customerOrdersConfigured,customerOrdersCount:customerOrders.length,onlineOrdersConfigured:customerOrdersConfigured});
 }
 const onlineOrderMatch=p.startsWith("/api/orders/online/")?p.slice("/api/orders/online/".length):null;
 if(onlineOrderMatch!==null&&req.method==="PUT"){
   if(!env.ORDERS_DB)return json(req,{error:"Online orders database is not connected"},503);
   let orderNo;try{orderNo=decodeURIComponent(onlineOrderMatch)}catch{return json(req,{error:"Invalid order number"},400)}
   if(!orderNo||orderNo.length>80)return json(req,{error:"Invalid order number"},400);
   const b=await req.json().catch(()=>null);
   if(!b)return json(req,{error:"Invalid order update"},400);
   const row=await env.ORDERS_DB.prepare("SELECT order_number FROM orders WHERE order_number=?").bind(orderNo).first();
   if(!row)return json(req,{error:"Online order not found"},404);
   const now=new Date().toISOString();
   if(["completed","cancelled"].includes(b.status)){
     const next=b.status==="completed"?"COMPLETED":"CANCELLED";
     await env.ORDERS_DB.prepare("UPDATE orders SET order_status=?,cancellation_reason=CASE WHEN ?='CANCELLED' THEN COALESCE(cancellation_reason,'Cancelled by admin') ELSE cancellation_reason END,cancelled_at=CASE WHEN ?='CANCELLED' THEN COALESCE(cancelled_at,?) ELSE cancelled_at END WHERE order_number=?").bind(next,next,next,now,orderNo).run();
     await env.ORDERS_DB.prepare("INSERT INTO order_status_history(order_number,status,note,created_at) VALUES(?,?,?,?)").bind(orderNo,next,"Updated from HakkaBakka Admin",now).run();
   }else if(["paid","unpaid"].includes(b.payment_status)){
     const next=b.payment_status==="paid"?"PAID":"PENDING";
     await env.ORDERS_DB.prepare("UPDATE orders SET payment_status=? WHERE order_number=?").bind(next,orderNo).run();
   }else{return json(req,{error:"Invalid order update"},400)}
   return json(req,{ok:true,order_number:orderNo});
 }
 return json(req,{error:"Not found"},404);
}
export default {async fetch(req,env){try{return await handle(req,env)}catch(e){return json(req,{error:"Server error"},500)}}};
