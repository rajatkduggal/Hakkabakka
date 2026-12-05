const PAGE_ORIGIN = "https://hakkabakka-cloudflare.pages.dev";
const ALLOWED_ORIGINS = new Set(["https://hakkabakka.in","https://www.hakkabakka.in"]);
const digits = v => String(v || "").replace(/\D/g,"");
const json = (data,status=200) => new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store"}});
function normalizeMobile(value){
 let d=digits(value); if(d.length===10)d="91"+d;
 return /^91[6-9][0-9]{9}$/.test(d)?d:null;
}
async function rateLimited(env,request){
 const ip=request.headers.get("CF-Connecting-IP"); if(!ip)return true;
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip));
 const hash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
 const now=Math.floor(Date.now()/1000);
 const row=await env.DB.prepare("INSERT INTO website_registration_limits(ip_hash,window_started_at,request_count) VALUES(?,?,1) ON CONFLICT(ip_hash) DO UPDATE SET request_count=CASE WHEN window_started_at<=? THEN 1 ELSE request_count+1 END,window_started_at=CASE WHEN window_started_at<=? THEN ? ELSE window_started_at END RETURNING request_count").bind(hash,now,now-600,now-600,now).first();
 return Number(row?.request_count||0)>5;
}
export default { async fetch(request,env){
 const url=new URL(request.url);
 if(request.method==="OPTIONS"){
  const origin=request.headers.get("Origin")||"";
  if(!ALLOWED_ORIGINS.has(origin))return new Response(null,{status:403});
  return new Response(null,{status:204,headers:{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type","Vary":"Origin"}});
 }
 if(request.method==="GET"&&url.pathname==="/"){
  try{
   const upstream=await fetch(PAGE_ORIGIN+"/",{headers:{"Accept":request.headers.get("Accept")||"text/html"}});
   const headers=new Headers(upstream.headers);headers.set("Cache-Control","no-store");
   headers.delete("content-length");
   return new Response(upstream.body,{status:upstream.status,statusText:upstream.statusText,headers});
  }catch{return new Response("HakkaBakka is temporarily unavailable. Please refresh shortly.",{status:503,headers:{"Content-Type":"text/plain; charset=utf-8"}});}
 }
 if(request.method==="POST"&&url.pathname==="/api/register"){
  const origin=request.headers.get("Origin")||"";
  if(!ALLOWED_ORIGINS.has(origin))return json({success:false,message:"Origin not allowed"},403);
  if(await rateLimited(env,request).catch(()=>true))return json({success:false,message:"Too many registration attempts. Please try again in 10 minutes."},429);
  let p;try{p=await request.json()}catch{return json({success:false,message:"Invalid registration details."},400);}
  const name=String(p.name||"").trim().slice(0,100),email=String(p.email||"").trim().toLowerCase(),mobile=normalizeMobile(p.mobile);
  if(name.length<2||!mobile||email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)||p.privacyConsent!==true)return json({success:false,message:"Please enter a valid name, mobile, email and accept the privacy notice."},400);
  const utc=new Date().toISOString(),ist=new Date().toLocaleString("en-IN",{timeZone:"Asia/Kolkata",hour12:true});
  let registrationId;
  try{
   const existing=await env.DB.prepare("SELECT id FROM website_registrations WHERE email=? AND mobile=? ORDER BY id DESC LIMIT 1").bind(email,mobile).first();
   if(existing?.id){
    registrationId=existing.id;
    await env.DB.prepare("UPDATE website_registrations SET name=?,submitted_at_utc=?,submitted_at_ist=?,consent=1,whatsapp_opt_in=0,whatsapp_status='PENDING',whatsapp_error=NULL,email_status='PENDING',email_error=NULL WHERE id=?").bind(name,utc,ist,registrationId).run();
   }else{
    const result=await env.DB.prepare("INSERT INTO website_registrations(name,mobile,email,submitted_at_utc,submitted_at_ist,consent,whatsapp_opt_in,whatsapp_status,email_status) VALUES(?,?,?,?,?,1,0,'PENDING','PENDING')").bind(name,mobile,email,utc,ist).run();
    registrationId=result.meta?.last_row_id;
   }
  }catch{return json({success:false,message:"We could not save your registration. Please try again."},503);}
  const [wa,mail]=await Promise.allSettled([
   env.NEWSLETTER.fetch(new Request("https://hakkabakka-newsletter-api/registration/utility",{method:"POST",headers:{"Content-Type":"application/json","Origin":"https://hakkabakka.in"},body:JSON.stringify({name,mobile})})),
   env.PLATFORM_API.fetch(new Request("https://hakkabakka-platform-api/api/registration/confirmation",{method:"POST",headers:{"Content-Type":"application/json","Authorization":"Bearer "+env.WELCOME_MAIL_TOKEN},body:JSON.stringify({name,email})}))
  ]);
  let whatsappStatus="FAILED",emailStatus="FAILED",whatsappError=null,emailError=null;
  if(wa.status==="fulfilled"){const d=await wa.value.json().catch(()=>({}));whatsappStatus=d.status|| (d.success?"ACCEPTED_BY_BHASH":"FAILED");whatsappError=d.success?null:d.message||"WhatsApp request failed";}
  else whatsappError="WhatsApp service unavailable";
  if(mail.status==="fulfilled"){const d=await mail.value.json().catch(()=>({}));emailStatus=d.sent?"SENT":"FAILED";emailError=d.sent?null:d.message||d.error||"Email delivery failed";}
  else emailError="Email service unavailable";
  await env.DB.prepare("UPDATE website_registrations SET whatsapp_status=?,whatsapp_error=?,email_status=?,email_error=? WHERE id=?").bind(whatsappStatus,whatsappError,emailStatus,emailError,registrationId).run().catch(()=>{});
  return json({success:true,registration_id:registrationId,email_status:emailStatus,whatsapp_status:whatsappStatus,message:"Registration saved. Notification status is recorded."},201);
 }
 if(url.pathname.startsWith("/api/"))return json({success:false,message:"Not found"},404);
 return fetch(request);
}};
