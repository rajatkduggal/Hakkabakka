const ALLOWED_ORIGINS = new Set(["https://hakkabakka.in", "https://www.hakkabakka.in", "http://hakkabakka.in", "http://www.hakkabakka.in"]);
function cors(request) {
  const origin = request.headers.get("Origin") || "";
  const h = { "Vary": "Origin", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Max-Age": "86400" };
  if (ALLOWED_ORIGINS.has(origin)) h["Access-Control-Allow-Origin"] = origin;
  return h;
}
function reply(request, data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cors(request) } });
}
const digits = value => String(value || "").replace(/\D/g, "");
const validOrderNo = value => typeof value === "string" && (/^\d{2}-\d{2}\/(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\/\d{5}$/.test(value) || /^\d{4}\/(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)\/\d{4,}$/.test(value) || /^HB-\d{8}-[A-Z0-9]{8}$/.test(value) || /^OC\d{1,10}$/.test(value)); // FY/month/5-digit sequence plus legacy IDs
// Server-side price allowlist generated from the website menu at this commit. Keep in sync with index.html.
async function isRateLimited(env, request, bucket, limit, windowSeconds = 600) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) throw new Error("Client IP unavailable for rate limiting");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  const key = bucket + ":" + hash;
  const now = Math.floor(Date.now() / 1000);
  const cutoff = now - windowSeconds;
  const row = await env.DB.prepare("INSERT INTO api_rate_limits (rate_key, window_started_at, request_count) VALUES (?, ?, 1) ON CONFLICT(rate_key) DO UPDATE SET request_count = CASE WHEN window_started_at <= ? THEN 1 ELSE request_count + 1 END, window_started_at = CASE WHEN window_started_at <= ? THEN ? ELSE window_started_at END RETURNING request_count").bind(key, now, cutoff, cutoff, now).first();
  return Number(row?.request_count || 0) > limit;
}

const PROMO_PICKUP_PRICES = {
  "Tandoori Chicken - Half": 200, "Tandoori Chicken - Full": 400,
  "Afghani Chicken - Half": 250, "Afghani Chicken - Full": 450,
  "Irani Chicken - Half": 250, "Irani Chicken - Full": 450,
  "Chicken Fry KFC - Half": 200, "Chicken Fry KFC - Full": 400,
  "KFC Chicken - Half": 250, "KFC Chicken - Full": 450
};
async function getCanonicalMenuPrice(env, itemName) {
  if (!env.MENU_DB) throw new Error("Menu database binding MENU_DB is missing");
  const row = await env.MENU_DB.prepare("SELECT price FROM menu_items WHERE name = ? AND is_published = 1 AND available = 1 LIMIT 1").bind(itemName).first();
  if (!row) return null;
  const price = Number(row.price);
  return Number.isFinite(price) && price > 0 ? price : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url), origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") {
      if (origin && !ALLOWED_ORIGINS.has(origin)) return new Response("Origin not allowed", { status: 403 });
      return new Response(null, { status: 204, headers: cors(request) });
    }
    if (origin && !ALLOWED_ORIGINS.has(origin)) return reply(request, { success: false, message: "Origin not allowed" }, 403);
    if (!env.DB) return reply(request, { success: false, message: "Database binding DB is missing" }, 503);
    if (request.method === "POST" && (url.pathname === "/orders/next-number" || url.pathname === "/orders/online")) {
      try {
        const bucket = url.pathname === "/orders/next-number" ? "number" : "order";
        const limit = bucket === "number" ? 30 : 10;
        if (await isRateLimited(env, request, bucket, limit, 600)) return reply(request, { success: false, message: "Too many requests. Please wait a few minutes and try again." }, 429);
      } catch {
        return reply(request, { success: false, message: "Order protection is temporarily unavailable. Please try again shortly." }, 503);
      }
    }
    if (request.method === "GET" && url.pathname === "/health") {
      try {
        const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM orders").first();
        if (!env.MENU_DB) return reply(request, { success: false, message: "Menu database binding MENU_DB is missing" }, 503);
        const menu = await env.MENU_DB.prepare("SELECT COUNT(*) AS count FROM menu_items WHERE is_published = 1 AND available = 1").first();
        return reply(request, { success: true, service: "hb-orders-api", database: "connected", menu_database: "connected", count: Number(row?.count || 0), published_menu_count: Number(menu?.count || 0) });
      } catch { return reply(request, { success: false, message: "Database check failed" }, 500); }
    }
    // Cashfree production hosted checkout: create the gateway order and archive a pending HakkaBakka order.
    if (request.method === "POST" && url.pathname === "/cashfree/create-order") {
      if (!env.CASHFREE_CLIENT_ID || !env.CASHFREE_CLIENT_SECRET) return reply(request,{success:false,message:"Cashfree production credentials are not configured"},503);
      let p; try { p=await request.json(); } catch { return reply(request,{success:false,message:"Invalid JSON"},400); }
      const orderNo=String(p?.order_no||"").trim(), name=String(p?.customer_name||"").trim().slice(0,120), phone=digits(p?.customer_phone), email=String(p?.customer_email||"").trim().toLowerCase();
      const type=p?.order_type==="Pickup"||p?.order_type==="Home Delivery"?p.order_type:"", items=p?.items;
      const food=Number(p?.food_total), discount=Number(p?.discount_amount||0), delivery=Number(p?.delivery_charges||0), total=Number(p?.total_amount);
      if(!validOrderNo(orderNo)||!name||!/^\d{10}$/.test(phone)||!/^\S+@\S+\.\S+$/.test(email)||!type||!Array.isArray(items)||!items.length||items.length>100) return reply(request,{success:false,message:"Customer or order details are incomplete"},400);
      const safeItems=[];
      for(const item of items){
        const itemName=String(item?.name||"").trim().slice(0,160), qty=Number(item?.qty??1);
        if(!itemName||!Number.isInteger(qty)||qty<1||qty>99)return reply(request,{success:false,message:"Invalid item details"},400);
        const promo=type==="Pickup"?PROMO_PICKUP_PRICES[itemName]:undefined;
        const price=promo===undefined?await getCanonicalMenuPrice(env,itemName):promo;
        if(price===null||price===undefined)return reply(request,{success:false,message:"Item is not currently available: "+itemName},400);
        if(type==="Home Delivery"&&PROMO_PICKUP_PRICES[itemName]!==undefined)return reply(request,{success:false,message:"Pickup-only item price cannot be used for delivery"},400);
        safeItems.push({name:itemName,price,qty});
      }
      const calcFood=safeItems.reduce((s,x)=>s+x.price*x.qty,0);
      const rate=calcFood>2500?.20:calcFood>2000?.17:calcFood>1500?.15:calcFood>1100?.10:calcFood>900?.09:calcFood>700?.07:calcFood>500?.05:0;
      const eligible=type==="Pickup"?safeItems.reduce((s,x)=>s+(PROMO_PICKUP_PRICES[x.name]?0:x.price*x.qty),0):0;
      const allowedDiscount=type==="Pickup"?Math.round(eligible*rate*100)/100:0;
      if(![food,discount,delivery,total].every(Number.isFinite)||Math.abs(calcFood-food)>.01||Math.abs(discount-allowedDiscount)>.01||Math.abs(food-discount+delivery-total)>.01||total<=0)return reply(request,{success:false,message:"Order amount does not match the published menu"},400);
      let pinCode="";
      if(type==="Pickup"&&delivery!==0)return reply(request,{success:false,message:"Pickup cannot include delivery charges"},400);
      if(type==="Home Delivery"){
        pinCode=String(p?.pincode||"");
        if(!String(p?.address||"").trim()||!/^1440(0[1-9]|1[0-9]|2[0-9]|30)$/.test(pinCode))return reply(request,{success:false,message:"Valid delivery address and serviceable pincode are required"},400);
        const expected=Number(pinCode)<=144015?100:200;
        if(Math.abs(delivery-expected)>.01||discount!==0)return reply(request,{success:false,message:"Delivery charges or discount do not match"},400);
      }
      try {
        const existing=await env.DB.prepare("SELECT order_number,payment_status FROM orders WHERE order_number=? LIMIT 1").bind(orderNo).first();
        if(existing)return reply(request,{success:false,message:"This order number is already in use. Refresh checkout for a new order number."},409);
        const cfOrderId="HB"+Date.now().toString(36).toUpperCase()+crypto.randomUUID().replace(/-/g,"").slice(0,10).toUpperCase();
        const origin="https://www.hakkabakka.in";
        const body={order_id:cfOrderId,order_amount:Number(total.toFixed(2)),order_currency:"INR",customer_details:{customer_id:("hb"+phone).slice(0,50),customer_name:name,customer_email:email,customer_phone:phone},order_meta:{return_url:origin+"/?cashfree_return=1&order_id={order_id}&hb_order_no="+encodeURIComponent(orderNo),notify_url:"https://hakkabakka-cashfree-webhook.mail-marvelgroup.workers.dev/cashfree/webhook"}};
        const cf=await fetch("https://api.cashfree.com/pg/orders",{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json","x-api-version":"2025-01-01","x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET},body:JSON.stringify(body)});
        const cfData=await cf.json().catch(()=>null);
        if(!cf.ok||!cfData?.payment_session_id) { console.error("Cashfree create order failed",cf.status); return reply(request,{success:false,message:cfData?.message||"Cashfree could not create the payment session"},502); }
        const details={items:safeItems,source:"ONLINE",order_type:type,address:type==="Home Delivery"?String(p.address).trim().slice(0,500):null,pincode:type==="Home Delivery"?pinCode:null,food_total:food,discount_amount:discount,delivery_charges:delivery,special_instructions:String(p?.special_instructions||"").slice(0,500),cashfree_order_id:cfOrderId};
        await env.DB.prepare("INSERT INTO orders (order_number,customer_name,mobile,items_json,total_amount,payment_method,upi_reference,payment_status,order_status,customer_email) VALUES (?,?,?,?,?,'CASHFREE',NULL,'PENDING','NEW',?)").bind(orderNo,name,phone,JSON.stringify(details),total,email).run();
        await env.DB.prepare("INSERT INTO cashfree_order_map (cashfree_order_id,order_number) VALUES (?,?)").bind(cfOrderId,orderNo).run();
        return reply(request,{success:true,order_no:orderNo,cashfree_order_id:cfOrderId,payment_session_id:cfData.payment_session_id,environment:"PRODUCTION"},200);
      } catch(error){console.error("Cashfree checkout create failed",String(error?.message||error));return reply(request,{success:false,message:"Could not start Cashfree payment. Please retry or choose UPI."},500);}
    }
    if (request.method === "GET" && url.pathname === "/cashfree/verify") {
      if(!env.CASHFREE_CLIENT_ID||!env.CASHFREE_CLIENT_SECRET)return reply(request,{success:false,message:"Cashfree credentials unavailable"},503);
      const cfOrderId=String(url.searchParams.get("order_id")||"");
      if(!/^HB[A-Z0-9]{10,40}$/.test(cfOrderId))return reply(request,{success:false,message:"Invalid Cashfree order reference"},400);
      try{
        const map=await env.DB.prepare("SELECT order_number FROM cashfree_order_map WHERE cashfree_order_id=? LIMIT 1").bind(cfOrderId).first();
        if(!map)return reply(request,{success:false,message:"Order reference not found"},404);
        const cf=await fetch("https://api.cashfree.com/pg/orders/"+encodeURIComponent(cfOrderId),{headers:{"Accept":"application/json","x-api-version":"2025-01-01","x-client-id":env.CASHFREE_CLIENT_ID,"x-client-secret":env.CASHFREE_CLIENT_SECRET}});
        const data=await cf.json().catch(()=>null);
        if(!cf.ok)return reply(request,{success:false,message:"Cashfree payment status could not be verified"},502);
        if(String(data?.order_status||"").toUpperCase()==="PAID"){
          await env.DB.prepare("UPDATE orders SET payment_status='PAID',payment_method='CASHFREE' WHERE order_number=?").bind(map.order_number).run();
          return reply(request,{success:true,paid:true,order_no:map.order_number,payment_status:"PAID"});
        }
        return reply(request,{success:true,paid:false,order_no:map.order_number,payment_status:String(data?.order_status||"PENDING")});
      }catch(error){console.error("Cashfree verify failed",String(error?.message||error));return reply(request,{success:false,message:"Could not verify Cashfree payment"},500);}
    }
    if (request.method === "POST" && url.pathname === "/orders/next-number") {
      try {
        let p = {};
        try { p = await request.json(); } catch {}
        const checkoutKey = String(p?.checkout_key || "").trim();
        if (checkoutKey && !/^[A-Za-z0-9_-]{20,100}$/.test(checkoutKey)) return reply(request, { success: false, message: "Invalid checkout session. Refresh checkout and try again." }, 400);
        if (checkoutKey) {
          const existing = await env.DB.prepare("SELECT order_number FROM checkout_sessions WHERE checkout_key = ? LIMIT 1").bind(checkoutKey).first();
          if (existing?.order_number) return reply(request, { success: true, order_no: existing.order_number, reused: true });
        }
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit" }).formatToParts(new Date());
        const year = parts.find(part => part.type === "year").value;
        const monthNumber = Number(parts.find(part => part.type === "month").value);
        const yearMonth = year + "-" + String(monthNumber).padStart(2, "0");
        const row = await env.DB.prepare("INSERT INTO order_counters (year_month, last_number) VALUES (?, 1) ON CONFLICT(year_month) DO UPDATE SET last_number = last_number + 1 RETURNING last_number").bind(yearMonth).first();
        if (!row || !Number.isInteger(Number(row.last_number))) throw new Error("Counter increment failed");
        const financialYearStart = monthNumber >= 4 ? Number(year) : Number(year) - 1;
        const financialYear = String(financialYearStart).slice(-2) + "-" + String(financialYearStart + 1).slice(-2);
        const month = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][monthNumber - 1];
        const orderNo = financialYear + "/" + month + "/" + String(row.last_number).padStart(5, "0");
        if (!checkoutKey) return reply(request, { success: true, order_no: orderNo, reused: false, legacy_client: true });
        try {
          await env.DB.prepare("INSERT INTO checkout_sessions (checkout_key, order_number) VALUES (?, ?)").bind(checkoutKey, orderNo).run();
          return reply(request, { success: true, order_no: orderNo, reused: false });
        } catch (error) {
          const same = await env.DB.prepare("SELECT order_number FROM checkout_sessions WHERE checkout_key = ? LIMIT 1").bind(checkoutKey).first().catch(() => null);
          if (same?.order_number) return reply(request, { success: true, order_no: same.order_number, reused: true });
          throw error;
        }
      } catch (error) { console.error("Order number allocation failed"); return reply(request, { success: false, message: "Could not allocate order number" }, 500); }
    }
    const match = url.pathname.match(/^\/orders\/payment-reference\/([^/]+)\/?$/);
    if (request.method === "GET" && match) {
      const ref = digits(decodeURIComponent(match[1]));
      if (ref.length < 8 || ref.length > 30) return reply(request, { success: false, message: "Invalid payment reference" }, 400);
      try {
        const row = await env.DB.prepare("SELECT order_number FROM orders WHERE upi_reference = ? LIMIT 1").bind(ref).first();
        return reply(request, { success: true, used: !!row, order_no: row?.order_number || null });
      } catch { return reply(request, { success: false, message: "Reference lookup failed" }, 500); }
    }
    if (request.method === "POST" && url.pathname === "/orders/online") {
      if (Number(request.headers.get("Content-Length") || 0) > 65536) return reply(request, { success: false, message: "Order payload too large" }, 413);
      let p;
      try { p = await request.json(); } catch { return reply(request, { success: false, message: "Invalid JSON" }, 400); }
      const orderNo = String(p?.order_no || "").trim();
      const name = String(p?.customer_name || "").trim().slice(0, 120);
      const phone = digits(p?.customer_phone);
      const type = p?.order_type === "Pickup" || p?.order_type === "Home Delivery" ? p.order_type : "";
      const ref = digits(p?.payment_reference), items = p?.items;
      const food = Number(p?.food_total), discount = Number(p?.discount_amount || 0), delivery = Number(p?.delivery_charges || 0), total = Number(p?.total_amount);
      if (!validOrderNo(orderNo)) return reply(request, { success: false, message: "Invalid order number" }, 400);
      if (!name) return reply(request, { success: false, message: "Customer name is required" }, 400);
      if (!/^\d{10}$/.test(phone)) return reply(request, { success: false, message: "Valid 10-digit mobile number required" }, 400);
      if (!type) return reply(request, { success: false, message: "Invalid order type" }, 400);
      if (!Array.isArray(items) || !items.length || items.length > 100) return reply(request, { success: false, message: "Invalid order items" }, 400);
      const safeItems = [];
      for (const item of items) {
        const itemName = String(item?.name || "").trim().slice(0, 160), price = Number(item?.price), qty = Number(item?.qty ?? 1);
        if (!itemName || !Number.isFinite(price) || price <= 0 || price > 100000 || !Number.isInteger(qty) || qty < 1 || qty > 99) return reply(request, { success: false, message: "Invalid item details" }, 400);
        const promoPrice = type === "Pickup" ? PROMO_PICKUP_PRICES[itemName] : undefined;
        const canonicalPrice = promoPrice === undefined ? await getCanonicalMenuPrice(env, itemName) : promoPrice;
        if (canonicalPrice === null || canonicalPrice === undefined || Math.abs(price - canonicalPrice) > 0.001) return reply(request, { success: false, message: "Item or price does not match the current menu: " + itemName }, 400);
        if (type === "Home Delivery" && PROMO_PICKUP_PRICES[itemName] !== undefined) return reply(request, { success: false, message: "Pickup poster prices are not available for Home Delivery" }, 400);
        safeItems.push({ name: itemName, price: canonicalPrice, qty });
      }
      const calculatedFood = safeItems.reduce((sum, item) => sum + item.price * item.qty, 0);
      if (!Number.isFinite(food) || !Number.isFinite(discount) || !Number.isFinite(delivery) || !Number.isFinite(total) || food <= 0 || discount < 0 || discount > food || delivery < 0 || total <= 0 || Math.abs(calculatedFood - food) > .01 || Math.abs(food - discount + delivery - total) > .01) return reply(request, { success: false, message: "Order total does not match item totals" }, 400);
      if (type === "Pickup" && delivery !== 0) return reply(request, { success: false, message: "Pickup cannot include delivery charges" }, 400);
      if (type !== "Pickup" && discount !== 0) return reply(request, { success: false, message: "Discount is only available for pickup orders" }, 400);
      const discountRate = food > 2500 ? .20 : food > 2000 ? .17 : food > 1500 ? .15 : food > 1100 ? .10 : food > 900 ? .09 : food > 700 ? .07 : food > 500 ? .05 : 0;
      const eligibleFood = type === "Pickup" ? safeItems.reduce((sum, item) => sum + (PROMO_PICKUP_PRICES[item.name] ? 0 : item.price * item.qty), 0) : 0;
      const allowedDiscount = type === "Pickup" ? Math.round(eligibleFood * discountRate * 100) / 100 : 0;
      if (Math.abs(discount - allowedDiscount) > .01) return reply(request, { success: false, message: "Pickup discount does not match the current offer" }, 400);
      if (type === "Home Delivery") {
        const deliveryPin = Number(String(p?.pincode || ""));
        if (!String(p?.address || "").trim() || !/^\d{6}$/.test(String(p?.pincode || "")) || deliveryPin < 144001 || deliveryPin > 144030) return reply(request, { success: false, message: "Delivery is available only with an address and pincode 144001–144030" }, 400);
        const expectedDelivery = deliveryPin <= 144015 ? 100 : 200;
        if (Math.abs(delivery - expectedDelivery) > 0.01) return reply(request, { success: false, message: "Delivery charge does not match the serviceable pincode" }, 400);
      }
      if (ref.length < 8 || ref.length > 30) return reply(request, { success: false, message: "Payment reference required" }, 400);
      try {
        const oldOrder = await env.DB.prepare("SELECT order_number, upi_reference FROM orders WHERE order_number = ? LIMIT 1").bind(orderNo).first();
        if (oldOrder) {
          if (oldOrder.upi_reference === ref) return reply(request, { success: true, already_saved: true, order_no: orderNo, message: "Order already archived" });
          return reply(request, { success: false, message: "Order number already exists" }, 409);
        }
        const used = await env.DB.prepare("SELECT order_number FROM orders WHERE upi_reference = ? LIMIT 1").bind(ref).first();
        if (used) return reply(request, { success: false, used: true, order_no: used.order_number, message: "Payment reference already used" }, 409);
        const details = {
          items: safeItems, source: String(p?.source || "ONLINE").slice(0, 30), order_type: type,
          address: type === "Home Delivery" ? String(p?.address || "").trim().slice(0, 500) : null,
          pincode: type === "Home Delivery" ? String(p?.pincode || "") : null,
          food_total: food, discount_amount: discount, delivery_charges: delivery,
          special_instructions: String(p?.special_instructions || "").slice(0, 500),
          screenshot_received: false
        };
        await env.DB.prepare("INSERT INTO orders (order_number, customer_name, mobile, items_json, total_amount, payment_method, upi_reference, payment_status, order_status, payment_screenshot_url) VALUES (?, ?, ?, ?, ?, 'UPI', ?, 'SCREENSHOT_REVIEW_REQUIRED', 'NEW', NULL)").bind(orderNo, name, phone, JSON.stringify(details), total, ref).run();
        return reply(request, { success: true, order_no: orderNo, payment_status: "SCREENSHOT_REVIEW_REQUIRED", message: "Order archived; screenshot is not bank confirmation." }, 201);
      } catch (error) {
        if (/unique constraint failed.*(upi_reference|order_number)/i.test(String(error?.message || ""))) {
          const used = await env.DB.prepare("SELECT order_number FROM orders WHERE upi_reference = ? LIMIT 1").bind(ref).first().catch(() => null);
          return reply(request, { success: false, used: true, order_no: used?.order_number || null, message: "Payment reference already used" }, 409);
        }
        console.error("Order archive failed");
        return reply(request, { success: false, message: "Order could not be archived" }, 500);
      }
    }
    return reply(request, { success: false, message: "Not found" }, 404);
  }
};
