// URSA MABATI CRM — single-user Cloudflare Worker
// Required Worker secrets: APP_PASSWORD and SESSION_SECRET
// Optional variable: APP_EMAIL (defaults to ursaeldoret@gmail.com)
// D1 binding: DB -> your existing ursa-mabati-crm database

const EMAIL_DEFAULT = "ursaeldoret@gmail.com";
const COOKIE = "ursa_session";
const DAY = 60 * 60 * 24;

const SCHEMA = [
`CREATE TABLE IF NOT EXISTS customers (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, location TEXT,
 lead_source TEXT, status TEXT DEFAULT 'New', interest TEXT, next_follow_up TEXT,
 notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
)`,
`CREATE TABLE IF NOT EXISTS site_visits (
 id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, visit_date TEXT,
 location TEXT, purpose TEXT, outcome TEXT, next_follow_up TEXT, notes TEXT
)`,
`CREATE TABLE IF NOT EXISTS fundis (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, location TEXT,
 specialty TEXT, referrals TEXT, status TEXT, notes TEXT
)`,
`CREATE TABLE IF NOT EXISTS boda_leads (
 id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT, location TEXT,
 referral_source TEXT, status TEXT, notes TEXT
)`,
`CREATE TABLE IF NOT EXISTS daily_performance (
 id INTEGER PRIMARY KEY AUTOINCREMENT, entry_date TEXT NOT NULL, calls INTEGER DEFAULT 0,
 new_leads INTEGER DEFAULT 0, quotations_submitted INTEGER DEFAULT 0,
 deals_closed INTEGER DEFAULT 0, notes TEXT
)`,
`CREATE TABLE IF NOT EXISTS sales (
 id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER, sale_date TEXT,
 product TEXT, gauge TEXT, colour TEXT, metres REAL DEFAULT 0,
 price_per_metre REAL DEFAULT 0, total REAL DEFAULT 0, amount_paid REAL DEFAULT 0,
 payment_method TEXT, notes TEXT
)`,
`CREATE TABLE IF NOT EXISTS tasks (
 id INTEGER PRIMARY KEY AUTOINCREMENT, task_date TEXT, title TEXT NOT NULL,
 description TEXT, status TEXT DEFAULT 'Pending', priority TEXT DEFAULT 'Normal'
)`,
`CREATE TABLE IF NOT EXISTS quotations (
 id INTEGER PRIMARY KEY AUTOINCREMENT, quotation_no TEXT UNIQUE NOT NULL,
 customer_id INTEGER, quotation_date TEXT, grand_total REAL DEFAULT 0,
 notes TEXT, status TEXT DEFAULT 'Prepared'
)`,
`CREATE TABLE IF NOT EXISTS quotation_items (
 id INTEGER PRIMARY KEY AUTOINCREMENT, quotation_id INTEGER NOT NULL,
 description TEXT, gauge TEXT, colour TEXT, length_metres REAL DEFAULT 0,
 pieces INTEGER DEFAULT 1, total_metres REAL DEFAULT 0,
 price_per_metre REAL DEFAULT 0, total REAL DEFAULT 0
)`
];

const FIELDS = {
 customers:["name","phone","location","lead_source","status","interest","next_follow_up","notes"],
 site_visits:["customer_id","visit_date","location","purpose","outcome","next_follow_up","notes"],
 fundis:["name","phone","location","specialty","referrals","status","notes"],
 boda_leads:["name","phone","location","referral_source","status","notes"],
 daily_performance:["entry_date","calls","new_leads","quotations_submitted","deals_closed","notes"],
 sales:["customer_id","sale_date","product","gauge","colour","metres","price_per_metre","total","amount_paid","payment_method","notes"],
 tasks:["task_date","title","description","status","priority"],
 quotations:["quotation_no","customer_id","quotation_date","grand_total","notes","status"],
 quotation_items:["quotation_id","description","gauge","colour","length_metres","pieces","total_metres","price_per_metre","total"]
};

const LABELS = {
 dashboard:"Dashboard", customers:"Customers", site_visits:"Site visits",
 fundis:"Fundi management", boda_leads:"Boda leads", daily_performance:"Daily planner",
 sales:"Sales & payments", quotations:"Quotations", tasks:"Tasks & reminders",
 reports:"Reports", target:"10X sales dashboard"
};

function json(data, status=200) {
 return new Response(JSON.stringify(data), {status, headers:{
  "Content-Type":"application/json; charset=utf-8",
  "Cache-Control":"no-store"
 }});
}
function b64(bytes) {
 return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function sign(value, secret) {
 const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret),
  {name:"HMAC",hash:"SHA-256"}, false, ["sign"]);
 return b64(await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(value)));
}
async function makeSession(env) {
 const payload = btoa(JSON.stringify({e:Date.now()+DAY*1000, n:crypto.randomUUID()}));
 return payload+"."+await sign(payload,env.SESSION_SECRET || env.APP_PASSWORD);
}
async function validSession(request, env) {
 const raw = (request.headers.get("Cookie") || "").split(";").map(x=>x.trim())
  .find(x=>x.startsWith(COOKIE+"="))?.slice(COOKIE.length+1);
 if (!raw) return false;
 const [payload, sig] = raw.split(".");
 if (!payload || !sig) return false;
 const expected = await sign(payload,env.SESSION_SECRET || env.APP_PASSWORD);
 if (sig.length !== expected.length) return false;
 let same = true;
 for (let i=0;i<sig.length;i++) if (sig[i]!==expected[i]) same=false;
 if (!same) return false;
 try { return JSON.parse(atob(payload)).e > Date.now(); } catch { return false; }
}
function cookie(value, maxAge=DAY) {
 return `${COOKIE}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;
}
async function setup(db) {
 for (const sql of SCHEMA) await db.prepare(sql).run();
}
const PAGE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#153b32"><title>URSA Mabati CRM</title>
<style>
:root{--green:#153b32;--green2:#23624f;--gold:#d6ad55;--bg:#f3f6f4;--ink:#17231f;--muted:#68766f;--line:#e0e7e2}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px system-ui,-apple-system,Segoe UI,sans-serif}
button,input,select,textarea{font:inherit}button{cursor:pointer}.hidden{display:none!important}
.login{min-height:100vh;display:grid;place-items:center;padding:20px;background:linear-gradient(145deg,#102e27,#28614d)}
.loginbox{background:white;border-radius:20px;padding:28px;width:min(420px,100%);box-shadow:0 20px 60px #0003}
.brand{display:flex;align-items:center;gap:12px}.logo{width:48px;height:48px;border-radius:14px;background:var(--green);color:white;display:grid;place-items:center;font-weight:900;font-size:22px}
h1{font-size:22px;margin:0} .sub{color:var(--muted);font-size:13px;margin-top:3px}
label{display:block;font-size:13px;font-weight:650;margin:12px 0 5px}
input,select,textarea{width:100%;padding:11px 12px;border:1px solid var(--line);border-radius:10px;background:white;color:var(--ink)}
textarea{min-height:76px;resize:vertical}.btn{border:0;border-radius:10px;padding:11px 15px;background:var(--green);color:white;font-weight:700}
.btn.secondary{background:#e9f0eb;color:var(--green)}.btn.gold{background:var(--gold);color:#2d2617}.btn.danger{background:#a83d35}
.login .btn{width:100%;margin-top:18px}.error{color:#a32929;font-size:13px;margin-top:10px}
.app{min-height:100vh}.top{height:64px;background:var(--green);color:white;display:flex;align-items:center;justify-content:space-between;padding:0 18px;position:sticky;top:0;z-index:5}
.top .sub{color:#d3e2d9}.shell{display:flex;max-width:1500px;margin:auto}.side{width:230px;padding:18px 12px;flex-shrink:0}
.nav{display:flex;flex-direction:column;gap:5px}.nav button{text-align:left;border:0;background:transparent;padding:11px 12px;border-radius:10px;color:#405149}
.nav button.active,.nav button:hover{background:#e1ebe4;color:var(--green);font-weight:750}
main{padding:22px;width:100%;min-width:0}.heading{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:18px}
.heading h2{margin:0;font-size:24px}.muted{color:var(--muted);font-size:13px}
.cards{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:18px}
.card,.panel{background:white;border:1px solid var(--line);border-radius:14px;padding:16px}
.metric{font-size:28px;font-weight:800;margin-top:6px}.metriclabel{font-size:13px;color:var(--muted)}
.panel{margin-bottom:16px}.panel h3{margin:0 0 12px;font-size:17px}
.actions{display:flex;gap:8px;flex-wrap:wrap}.tablewrap{overflow:auto}table{width:100%;border-collapse:collapse;min-width:620px}
th,td{text-align:left;padding:11px 9px;border-bottom:1px solid var(--line);font-size:13px}th{color:var(--muted);font-weight:700}
.formgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 12px}.full{grid-column:1/-1}
.modal{position:fixed;inset:0;background:#101b18a8;display:grid;place-items:center;padding:12px;z-index:10}
.modalbox{background:white;border-radius:16px;width:min(720px,100%);max-height:92vh;overflow:auto;padding:20px}
.modalhead{display:flex;justify-content:space-between;align-items:center;gap:10px}.modalhead h3{margin:0}
.small{font-size:12px;color:var(--muted)}.status{padding:4px 8px;border-radius:20px;background:#edf3ee;display:inline-block}
.itemrow{display:grid;grid-template-columns:2fr .7fr .8fr .8fr .8fr;gap:6px;margin:8px 0}
.itemrow input{min-width:0;padding:8px}.total{text-align:right;font-weight:800;font-size:20px}
@media(max-width:850px){.shell{display:block}.side{width:100%;padding:8px 10px;overflow:auto}.nav{flex-direction:row;min-width:max-content}.nav button{padding:9px}.cards{grid-template-columns:repeat(2,minmax(0,1fr))}main{padding:14px}.top{padding:0 12px}}
@media(max-width:480px){.formgrid{grid-template-columns:1fr}.full{grid-column:auto}.heading h2{font-size:20px}.itemrow{grid-template-columns:1.5fr .7fr .7fr .7fr}.itemrow .colour{display:none}}
@media print{.top,.side,.no-print,.modalhead button{display:none!important}body{background:white}.shell,main{display:block;padding:0}.panel{border:0}}
</style></head><body>
<section id="login" class="login"><div class="loginbox">
<div class="brand"><div class="logo">U</div><div><h1>URSA MABATI CRM</h1><div class="sub">Strong roofs. Beautiful homes. Reliable service.</div></div></div>
<p class="muted" style="margin-top:22px">Private sign-in · Single user</p>
<form id="loginForm"><label>Email</label><input id="email" type="email" autocomplete="username" required>
<label>Password</label><input id="password" type="password" autocomplete="current-password" required>
<button class="btn">Sign in</button><div id="loginError" class="error"></div></form></div></section>
<section id="app" class="app hidden"><header class="top"><div class="brand"><div class="logo" style="width:38px;height:38px;background:#fff;color:#153b32">U</div><div><b>URSA MABATI</b><div class="sub">Sales CRM · Eldoret</div></div></div><button id="logout" class="btn secondary">Log out</button></header>
<div class="shell"><aside class="side"><nav id="nav" class="nav"></nav></aside><main><div id="view"></div></main></div></section>
<div id="modal" class="modal hidden"><div class="modalbox"><div class="modalhead"><h3 id="modalTitle">Add record</h3><button class="btn secondary" id="closeModal">Close</button></div><div id="modalBody"></div></div></div>
<script>
const $=s=>document.querySelector(s), esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const names={dashboard:"Dashboard",customers:"Customers",site_visits:"Site visits",fundis:"Fundi management",boda_leads:"Boda leads",daily_performance:"Daily planner",sales:"Sales & payments",quotations:"Quotations",tasks:"Tasks & reminders",reports:"Reports",target:"10X sales dashboard"};
const fields={
customers:[["name","Customer name"],["phone","Phone"],["location","Location"],["lead_source","Lead source"],["status","Status"],["interest","Product interest"],["next_follow_up","Next follow-up","date"],["notes","Notes","textarea"]],
site_visits:[["customer_id","Customer ID","number"],["visit_date","Visit date","date"],["location","Location"],["purpose","Purpose"],["outcome","Outcome"],["next_follow_up","Next follow-up","date"],["notes","Notes","textarea"]],
fundis:[["name","Fundi name"],["phone","Phone"],["location","Location"],["specialty","Specialty"],["referrals","Referrals"],["status","Status"],["notes","Notes","textarea"]],
boda_leads:[["name","Boda lead name"],["phone","Phone"],["location","Location"],["referral_source","Referral source"],["status","Status"],["notes","Notes","textarea"]],
daily_performance:[["entry_date","Date","date"],["calls","Calls","number"],["new_leads","New leads","number"],["quotations_submitted","Quotations submitted","number"],["deals_closed","Deals closed","number"],["notes","Notes","textarea"]],
sales:[["customer_id","Customer ID","number"],["sale_date","Sale date","date"],["product","Product"],["gauge","Gauge"],["colour","Colour"],["metres","Metres","number"],["price_per_metre","Price per metre (KES)","number"],["amount_paid","Amount paid (KES)","number"],["payment_method","Payment method"],["notes","Notes","textarea"]],
tasks:[["task_date","Task date","date"],["title","Task title"],["description","Description","textarea"],["status","Status"],["priority","Priority"]],
};
let current="dashboard", cache={};
async function api(path,opts={}){const r=await fetch("/api/"+path,{...opts,headers:{"Content-Type":"application/json",...(opts.headers||{})}});const d=await r.json().catch(()=>({}));if(r.status===401){showLogin();throw Error("Please sign in again")}if(!r.ok)throw Error(d.error||"Request failed");return d}
function showLogin(){$("#app").classList.add("hidden");$("#login").classList.remove("hidden")}
function showApp(){$("#login").classList.add("hidden");$("#app").classList.remove("hidden")}
async function boot(){try{await api("auth");showApp();buildNav();await render()}catch{showLogin()}}
$("#loginForm").onsubmit=async e=>{e.preventDefault();$("#loginError").textContent="";try{await api("login",{method:"POST",body:JSON.stringify({email:$("#email").value,password:$("#password").value})});$("#password").value="";showApp();buildNav();render()}catch(err){$("#loginError").textContent=err.message}};
$("#logout").onclick=async()=>{await api("logout",{method:"POST"}).catch(()=>{});showLogin()};
function buildNav(){$("#nav").innerHTML=Object.entries(names).map(([k,v])=>'<button class="'+(k===current?'active':'')+'" data-page="'+k+'">'+v+'</button>').join("");$("#nav").querySelectorAll("button").forEach(b=>b.onclick=()=>go(b.dataset.page))}
async function go(k){current=k;buildNav();await render()}
function heading(title,sub,action=""){return '<div class="heading"><div><h2>'+title+'</h2><div class="muted">'+sub+'</div></div>'+action+'</div>'}
function addBtn(label,fn){return '<button class="btn" id="addBtn">'+label+'</button>'}
async function render(){try{
 if(current==="dashboard"){const d=await api("dashboard");$("#view").innerHTML=heading("Good day 👋","Your URSA Mabati sales overview")+\`<div class="cards"><div class="card"><div class="metriclabel">Total prospects</div><div class="metric">\${d.prospects}</div></div><div class="card"><div class="metriclabel">Hot leads</div><div class="metric">\${d.hot}</div></div><div class="card"><div class="metriclabel">Follow-ups due</div><div class="metric">\${d.followups}</div></div><div class="card"><div class="metriclabel">Sales value</div><div class="metric">KES \${Number(d.sales||0).toLocaleString()}</div></div></div><div class="panel"><h3>Quick actions</h3><div class="actions"><button class="btn" onclick="go('customers')">＋ Add customer</button><button class="btn secondary" onclick="go('site_visits')">＋ Log site visit</button><button class="btn secondary" onclick="go('quotations')">＋ Create quotation</button><button class="btn secondary" onclick="go('daily_performance')">＋ Record daily performance</button></div></div><div class="panel"><h3>Follow-ups due</h3><div id="followups" class="muted">Loading…</div></div>\`;const f=await api("followups");$("#followups").innerHTML=f.length?f.map(x=>'<p><b>'+esc(x.name)+'</b> · '+esc(x.phone)+' · '+esc(x.next_follow_up||"")+'</p>').join(""):"No follow-ups due. Well done!";return}
 if(current==="quotations"){await renderQuotes();return}
 if(current==="reports"||current==="target"){const d=await api("reports");$("#view").innerHTML=heading(current==="reports"?"Reports":"10X Sales Dashboard","Your sales activity and performance")+\`<div class="cards"><div class="card"><div class="metriclabel">Sales total</div><div class="metric">KES \${Number(d.sales||0).toLocaleString()}</div></div><div class="card"><div class="metriclabel">Collected</div><div class="metric">KES \${Number(d.paid||0).toLocaleString()}</div></div><div class="card"><div class="metriclabel">Outstanding</div><div class="metric">KES \${Number(d.balance||0).toLocaleString()}</div></div><div class="card"><div class="metriclabel">Deals closed</div><div class="metric">\${d.deals||0}</div></div></div><div class="panel"><h3>Daily performance</h3><p>Calls: <b>\${d.calls||0}</b> &nbsp; New leads: <b>\${d.leads||0}</b> &nbsp; Quotations: <b>\${d.quotes||0}</b></p><p class="muted">Daily targets: 20 calls · 3 site visits. Record your activity in Daily planner.</p><button class="btn secondary" onclick="go('daily_performance')">Record performance</button></div>\`;return}
 const title=names[current], data=await api(current);cache[current]=data;const cols=fields[current]||[];const add=addBtn("＋ Add "+title.slice(0,-1),()=>openForm(current));$("#view").innerHTML=heading(title,"Manage your "+title.toLowerCase(),add)+\`<div class="panel"><div class="tablewrap"><table><thead><tr><th>ID</th>\${cols.slice(0,7).map(f=>'<th>'+f[1]+'</th>').join("")}<th></th></tr></thead><tbody>\${data.map(row=>'<tr><td>'+row.id+'</td>'+cols.slice(0,7).map(f=>'<td>'+esc(row[f[0]])+'</td>').join("")+'<td><button class="btn secondary" data-del="'+row.id+'">Delete</button></td></tr>').join("")||'<tr><td colspan="9">No records yet.</td></tr>'}</tbody></table></div></div>\`;
 $("#addBtn").onclick=()=>openForm(current);$("#view").querySelectorAll("[data-del]").forEach(b=>b.onclick=()=>removeRow(current,b.dataset.del));
 }catch(e){$("#view").innerHTML='<div class="panel">Could not load this section: '+esc(e.message)+'</div>'}}
function openForm(table){const fs=fields[table]||[];$("#modalTitle").textContent="Add "+names[table];$("#modalBody").innerHTML='<form id="recordForm" class="formgrid">'+fs.map(f=>'<div class="'+(f[2]==="textarea"?'full':'')+'"><label>'+f[1]+'</label>'+(f[2]==="textarea"?'<textarea name="'+f[0]+'"></textarea>':'<input name="'+f[0]+'" type="'+(f[2]||"text")+'" '+(["calls","new_leads","quotations_submitted","deals_closed","metres","price_per_metre","amount_paid","customer_id"].includes(f[0])?'step="any"':'')+'>')+'</div>').join("")+'<div class="full actions" style="margin-top:16px"><button class="btn">Save record</button></div></form>';$("#modal").classList.remove("hidden");$("#recordForm").onsubmit=async e=>{e.preventDefault();const obj=Object.fromEntries(new FormData(e.target));for(const k of Object.keys(obj))if(obj[k]==="")delete obj[k];try{await api(table,{method:"POST",body:JSON.stringify(obj)});closeModal();render()}catch(err){alert(err.message)}}}
async function removeRow(t,id){if(!confirm("Delete this record?"))return;try{await api(t+"/"+id,{method:"DELETE"});render()}catch(e){alert(e.message)}}
function closeModal(){$("#modal").classList.add("hidden")}$("#closeModal").onclick=closeModal;
async function renderQuotes(){const list=await api("quotations");$("#view").innerHTML=heading("Quotations","Prepare, save and print customer quotations",'<button class="btn" id="newQuote">＋ New quotation</button>')+'<div class="panel"><div class="tablewrap"><table><thead><tr><th>Quotation</th><th>Date</th><th>Customer</th><th>Total (KES)</th><th>Status</th><th></th></tr></thead><tbody>'+list.map(q=>'<tr><td>'+esc(q.quotation_no)+'</td><td>'+esc(q.quotation_date)+'</td><td>'+esc(q.customer_name||"")+'</td><td>'+Number(q.grand_total).toLocaleString()+'</td><td>'+esc(q.status)+'</td><td><button class="btn secondary" data-print="'+q.id+'">View / Print</button></td></tr>').join("")+'</tbody></table></div></div>';
 $("#newQuote").onclick=newQuote;$("#view").querySelectorAll("[data-print]").forEach(b=>b.onclick=()=>printQuote(b.dataset.print))}
async function newQuote(){const customers=await api("customers");$("#modalTitle").textContent="Create quotation";$("#modalBody").innerHTML='<form id="quoteForm"><div class="formgrid"><div><label>Customer</label><select id="qcustomer" required><option value="">Choose customer</option>'+customers.map(c=>'<option value="'+c.id+'">'+esc(c.name)+' · '+esc(c.phone)+'</option>').join("")+'</select></div><div><label>Quotation date</label><input id="qdate" type="date" value="'+new Date().toISOString().slice(0,10)+'"></div><div class="full"><label>Notes</label><textarea id="qnotes"></textarea></div></div><h3>Items</h3><div id="items"></div><button type="button" class="btn secondary" id="addItem">＋ Add item</button><p class="total">Total: KES <span id="qtotal">0.00</span></p><button class="btn">Save quotation</button></form>';$("#modal").classList.remove("hidden");addQuoteItem();$("#addItem").onclick=addQuoteItem;$("#quoteForm").onsubmit=async e=>{e.preventDefault();const items=[...$("#items").children].map(r=>({description:r.querySelector(".desc").value,gauge:r.querySelector(".gauge").value,colour:r.querySelector(".colour").value,length_metres:+r.querySelector(".length").value,pieces:+r.querySelector(".pieces").value,total_metres:+r.querySelector(".length").value*+r.querySelector(".pieces").value,price_per_metre:+r.querySelector(".price").value,total:+r.querySelector(".length").value*+r.querySelector(".pieces").value*+r.querySelector(".price").value}));try{await api("quotations",{method:"POST",body:JSON.stringify({customer_id:+$("#qcustomer").value,quotation_date:$("#qdate").value,notes:$("#qnotes").value,items})});closeModal();renderQuotes()}catch(err){alert(err.message)}}}
function addQuoteItem(){const r=document.createElement("div");r.className="itemrow";r.innerHTML='<input class="desc" placeholder="Description e.g. Versatile" required><input class="gauge" placeholder="Gauge"><input class="colour" placeholder="Colour"><input class="length" type="number" min="0" step=".01" placeholder="Metres" value="1"><input class="pieces" type="number" min="1" step="1" placeholder="Pieces" value="1"><input class="price" type="number" min="0" step=".01" placeholder="KES/metre" value="0"><button type="button" class="btn danger">×</button>';r.querySelector("button").onclick=()=>{r.remove();calcQuote()};r.querySelectorAll("input").forEach(i=>i.oninput=calcQuote);$("#items").appendChild(r);calcQuote()}
function calcQuote(){let t=0;$("#items").querySelectorAll(".itemrow").forEach(r=>t+=(+r.querySelector(".length").value||0)*(+r.querySelector(".pieces").value||0)*(+r.querySelector(".price").value||0));$("#qtotal").textContent=t.toLocaleString("en-KE",{minimumFractionDigits:2,maximumFractionDigits:2})}
async function printQuote(id){const q=await api("quotations/"+id);const w=window.open("","_blank");if(!w){alert("Allow pop-ups to print the quotation.");return}w.document.write('<html><head><title>'+esc(q.quotation_no)+'</title><style>body{font:14px Arial;padding:35px;color:#222}h1{color:#153b32}.right{text-align:right}table{width:100%;border-collapse:collapse;margin-top:25px}td,th{padding:10px;border-bottom:1px solid #ddd;text-align:left}.total{text-align:right;font-size:20px;font-weight:bold;margin-top:25px}@media print{button{display:none}}</style></head><body><h1>URSA MABATI</h1><p>Strong roofs. Beautiful homes. Reliable service.</p><h2>QUOTATION</h2><p><b>Quote:</b> '+esc(q.quotation_no)+'<br><b>Date:</b> '+esc(q.quotation_date)+'<br><b>Customer:</b> '+esc(q.customer_name)+'<br><b>Phone:</b> '+esc(q.phone||"")+'</p><table><tr><th>Description</th><th>Gauge</th><th>Colour</th><th>Metres</th><th>Pieces</th><th>Rate</th><th>Total</th></tr>'+q.items.map(i=>'<tr><td>'+esc(i.description)+'</td><td>'+esc(i.gauge)+'</td><td>'+esc(i.colour)+'</td><td>'+i.length_metres+'</td><td>'+i.pieces+'</td><td>'+Number(i.price_per_metre).toLocaleString()+'</td><td>'+Number(i.total).toLocaleString()+'</td></tr>').join("")+'</table><div class="total">Grand total: KES '+Number(q.grand_total).toLocaleString()+'</div><p>'+esc(q.notes||"")+'</p><p>Thank you for choosing URSA Mabati.</p><button onclick="window.print()">Print / Save PDF</button></body></html>');w.document.close()}
boot();
</script></body></html>`;

export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (!env.DB) return new Response("D1 binding DB is missing. Bind your ursa-mabati-crm database as DB.",{status:500});
  try { await setup(env.DB); } catch(e) { return new Response("Database setup failed: "+e.message,{status:500}); }

  if (url.pathname === "/health") return new Response("URSA Mabati CRM is ready.");
  if (url.pathname === "/api/login" && request.method === "POST") {
   if (!env.APP_PASSWORD) return json({error:"Set the APP_PASSWORD secret in Worker settings."},500);
   const body = await request.json();
   const email = (env.APP_EMAIL || EMAIL_DEFAULT).toLowerCase();
   if ((body.email||"").toLowerCase() !== email || body.password !== env.APP_PASSWORD) return json({error:"Incorrect email or password."},401);
   const token = await makeSession(env);
   return new Response(JSON.stringify({ok:true}),{headers:{"Content-Type":"application/json","Set-Cookie":cookie(token),"Cache-Control":"no-store"}});
  }
  if (url.pathname === "/api/logout") return new Response("{}",{headers:{"Content-Type":"application/json","Set-Cookie":cookie("",0)}});
  if (url.pathname.startsWith("/api/")) {
   if (!await validSession(request,env)) return json({error:"Please sign in."},401);
   const p=url.pathname.split("/").filter(Boolean), key=p[1], id=p[2];
   if (key==="auth") return json({ok:true,email:env.APP_EMAIL||EMAIL_DEFAULT});
   if (key==="dashboard") {
    const [c,h,f,s]=await Promise.all([
     env.DB.prepare("SELECT COUNT(*) n FROM customers").first(),
     env.DB.prepare("SELECT COUNT(*) n FROM customers WHERE lower(status)='hot'").first(),
     env.DB.prepare("SELECT COUNT(*) n FROM customers WHERE next_follow_up IS NOT NULL AND date(next_follow_up)<=date('now') AND lower(status) NOT IN ('won','lost')").first(),
     env.DB.prepare("SELECT COALESCE(SUM(total),0) n FROM sales").first()
    ]);
    return json({prospects:c.n,hot:h.n,followups:f.n,sales:s.n});
   }
   if (key==="followups") return json((await env.DB.prepare("SELECT name,phone,next_follow_up FROM customers WHERE next_follow_up IS NOT NULL AND date(next_follow_up)<=date('now') AND lower(status) NOT IN ('won','lost') ORDER BY next_follow_up LIMIT 30").all()).results);
   if (key==="reports") {
    const [s,p,d]=await Promise.all([
     env.DB.prepare("SELECT COALESCE(SUM(total),0) sales,COALESCE(SUM(amount_paid),0) paid FROM sales").first(),
     env.DB.prepare("SELECT COALESCE(SUM(calls),0) calls,COALESCE(SUM(new_leads),0) leads,COALESCE(SUM(quotations_submitted),0) quotes,COALESCE(SUM(deals_closed),0) deals FROM daily_performance").first(),
     env.DB.prepare("SELECT COALESCE(SUM(total),0) sales,COALESCE(SUM(amount_paid),0) paid FROM sales").first()
    ]);
    return json({...s,...p,balance:s.sales-s.paid});
   }
   if (key==="quotations" && request.method==="POST") {
    const b=await request.json(), items=Array.isArray(b.items)?b.items:[];
    if (!b.customer_id || !items.length) return json({error:"Choose a customer and add at least one item."},400);
    const total=items.reduce((a,x)=>a+(Number(x.total)||0),0);
    const stamp=new Date().toISOString().replace(/[-:TZ.]/g,"").slice(0,14);
    const qno="URSA-Q-"+stamp+"-"+Math.floor(Math.random()*90+10);
    const res=await env.DB.prepare("INSERT INTO quotations (quotation_no,customer_id,quotation_date,grand_total,notes,status) VALUES (?,?,?,?,?,'Prepared')").bind(qno,b.customer_id,b.quotation_date||new Date().toISOString().slice(0,10),total,b.notes||"").run();
    const qid=res.meta.last_row_id;
    const stmts=items.map(x=>env.DB.prepare("INSERT INTO quotation_items (quotation_id,description,gauge,colour,length_metres,pieces,total_metres,price_per_metre,total) VALUES (?,?,?,?,?,?,?,?,?)").bind(qid,x.description||"",x.gauge||"",x.colour||"",Number(x.length_metres)||0,Number(x.pieces)||1,Number(x.total_metres)||0,Number(x.price_per_metre)||0,Number(x.total)||0));
    if(stmts.length) await env.DB.batch(stmts);
    return json({ok:true,id:qid,quotation_no:qno});
   }
   if (key==="quotations" && request.method==="GET" && id) {
    const q=await env.DB.prepare("SELECT q.*,c.name customer_name,c.phone FROM quotations q LEFT JOIN customers c ON c.id=q.customer_id WHERE q.id=?").bind(id).first();
    if(!q)return json({error:"Quotation not found"},404);
    q.items=(await env.DB.prepare("SELECT * FROM quotation_items WHERE quotation_id=?").bind(id).all()).results;
    return json(q);
   }
   if (key==="quotations" && request.method==="GET") return json((await env.DB.prepare("SELECT q.*,c.name customer_name FROM quotations q LEFT JOIN customers c ON c.id=q.customer_id ORDER BY q.id DESC").all()).results);
   if (!FIELDS[key]) return json({error:"Unknown section"},404);
   if (request.method==="GET") return json((await env.DB.prepare("SELECT * FROM "+key+" ORDER BY id DESC LIMIT 500").all()).results);
   if (request.method==="POST") {
    const b=await request.json();
    if (key==="sales" && b.total===undefined) b.total=(Number(b.metres)||0)*(Number(b.price_per_metre)||0);
    const cols=FIELDS[key].filter(k=>b[k]!==undefined);
    if(!cols.length)return json({error:"No fields supplied"},400);
    const vals=cols.map(k=>b[k]), marks=cols.map(()=>"?").join(",");
    const r=await env.DB.prepare("INSERT INTO "+key+" ("+cols.join(",")+") VALUES ("+marks+")").bind(...vals).run();
    return json({ok:true,id:r.meta.last_row_id});
   }
   if (request.method==="DELETE" && id) { await env.DB.prepare("DELETE FROM "+key+" WHERE id=?").bind(id).run(); return json({ok:true}); }
   return json({error:"Method not allowed"},405);
  }
  return new Response(PAGE,{headers:{"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store"}});
 }
};
