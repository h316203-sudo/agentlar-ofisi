const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3200;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";
const CLAUDE_API_KEY = process.env.ANTHROPIC_API_KEY || "";
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || "";
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || "";
const AI_GATEWAY_URL = (process.env.AI_GATEWAY_URL || "").replace(/\/+$/, "");
const AI_GATEWAY_TOKEN = process.env.AI_GATEWAY_TOKEN || "";
const AI_GATEWAY_MODEL = process.env.AI_GATEWAY_MODEL || "auto";
const DATA_FILE = path.join(__dirname, "data.json");
const SUPABASE_URL = (process.env.SUPABASE_URL || "https://crpgmrfxhjexyrpvedrl.supabase.co").replace(/\/+$/, "");
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";

const agents = [
 {id:"jigarim",name:"Jigarim",role:"Bosh AI direktor va шахсий ёрдамчи",dept:"Бошқарув",color:"#7aa2ff",keywords:["reja","boshla","yakun","umumiy","yordam","boshqaruv"]},
 {id:"sardor",name:"Sardor",role:"MedRep иш жараёнлари агенти",dept:"MedRep",color:"#ff8a5c",keywords:["medrep","shifokor","vrach","shartnoma","uchrashuv","vakil","reprezentativ"]},
 {id:"dilnoza",name:"Dilnoza",role:"Молия ва бюджет агенти",dept:"Молия",color:"#ff6fa8",keywords:["moliya","pul","budjet","qarz","kredit","xarajat","daromad","foyda"]},
 {id:"elyor",name:"Elyor",role:"Назоратчи ва сифат текширувчи",dept:"Назорат",color:"#58d6a7",keywords:["tekshir","nazorat","xato","audit","tasdiq","solishtir"]},
 {id:"ssenariychi",name:"Ssenariychi",role:"Савдо ва мижозлар агенти",dept:"Савдо",color:"#c58bff",keywords:["savdo","sotuv","mijoz","narx","taklif","buyurtma","reja savdo"]},
 {id:"laylo",name:"Laylo",role:"Кундалик ишлар ва режалаштириш агенти",dept:"Кундалик ишлар",color:"#ffd166",keywords:["bugun","kunlik","eslatma","vazifa","jadval","reja kun","uchrashuv"]},
 {id:"otabek",name:"Otabek",role:"Таҳлил ва ҳисобот агенти",dept:"Таҳлил",color:"#4fd1e8",keywords:["hisobot","statistika","tahlil","taqqosla","natija","ko‘rsatkich"]},
 {id:"jamshid",name:"Jamshid",role:"Техник ва автоматлаштириш агенти",dept:"Техник бўлим",color:"#9be15d",keywords:["sayt","kod","dastur","server","api","xatolik","avtomatlashtir"]},
 {id:"umida",name:"Umida",role:"Маълумот ва хотира котиби",dept:"Маълумотлар",color:"#f59f7c",keywords:["eslab qol","xotira","yozib qo‘y","tarix","ma’lumot","saqla"]},
];

function load(){ try{return JSON.parse(fs.readFileSync(DATA_FILE,"utf8"));}catch{return {events:[],tasks:[]};} }
function save(d){ fs.writeFileSync(DATA_FILE,JSON.stringify(d,null,2)); }
function json(res,code,obj){res.writeHead(code,{"content-type":"application/json; charset=utf-8","cache-control":"no-store"});res.end(JSON.stringify(obj));}
function body(req){return new Promise((resolve,reject)=>{let s="";req.on("data",c=>{s+=c;if(s.length>100000)reject(new Error("So‘rov juda katta"));});req.on("end",()=>{try{resolve(JSON.parse(s||"{}"));}catch{reject(new Error("JSON xato"));}});});}
function authorized(req){return ADMIN_PASSWORD && req.headers["x-admin-password"]===ADMIN_PASSWORD;}
function chooseAgent(text){const t=text.toLowerCase();return agents.find(a=>a.keywords.some(k=>t.includes(k)))||agents[0];}
async function supabaseRequest(table, method="GET", payload=null, query=""){
 if(!SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY Render serverida sozlanmagan");
 const r=await fetch(SUPABASE_URL+"/rest/v1/"+table+(query||""),{
  method,headers:{"apikey":SUPABASE_SERVICE_ROLE_KEY,"authorization":"Bearer "+SUPABASE_SERVICE_ROLE_KEY,"content-type":"application/json","prefer":"return=representation"},
  body:payload?JSON.stringify(payload):undefined
 });
 const t=await r.text(); let data; try{data=t?JSON.parse(t):null}catch{data=t}
 if(!r.ok){ const detail=typeof data==="string"?data:(data?.message||data?.hint||JSON.stringify(data||{})); throw new Error("Supabase HTTP "+r.status+": "+String(detail||"No response body").slice(0,500)); }
 return data;
}
async function askClaude(prompt){
 const r=await fetch("https://api.anthropic.com/v1/messages",{method:"POST",headers:{"content-type":"application/json","x-api-key":CLAUDE_API_KEY,"anthropic-version":"2023-06-01"},body:JSON.stringify({model:process.env.CLAUDE_MODEL||"claude-sonnet-4-5",max_tokens:1600,system:"Siz AGENTLAR OFISI tizimidagi AI agentisiz. O‘zbek tilida aniq, amaliy va tekshiriladigan javob bering. Faqat o‘zingiz bajargan ishni bajarildi deb ayting. Dorixona nazorati yoki apteka-control modulini taklif qilmang.",messages:[{role:"user",content:prompt}]})});
 const j=await r.json(); if(!r.ok) throw new Error(j.error?.message||"Claude API xatosi"); return (j.content||[]).filter(x=>x.type==="text").map(x=>x.text).join("\n");
}
async function askGateway(prompt){
 const r=await fetch(AI_GATEWAY_URL+"/v1/chat/completions",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+AI_GATEWAY_TOKEN},body:JSON.stringify({model:AI_GATEWAY_MODEL,messages:[{role:"system",content:"Siz AGENTLAR OFISI tizimidagi yordamchisiz. O‘zbek tilida aniq va amaliy javob bering."},{role:"user",content:prompt}]})});
 const j=await r.json(); if(!r.ok) throw new Error(j.error?.message||"AI Gateway xatosi"); return j.choices?.[0]?.message?.content||"Javob olinmadi";
}
async function askOpenAI(prompt){
 const r=await fetch("https://api.openai.com/v1/chat/completions",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+OPENAI_API_KEY},body:JSON.stringify({model:process.env.OPENAI_MODEL||"gpt-4.1-mini",messages:[{role:"system",content:"Siz AGENTLAR OFISI tizimidagi yordamchisiz. O‘zbek tilida aniq va amaliy javob bering."},{role:"user",content:prompt}]})});
 const j=await r.json(); if(!r.ok) throw new Error(j.error?.message||"OpenAI API xatosi"); return j.choices?.[0]?.message?.content||"Javob olinmadi";
}
async function askOpenRouter(prompt){
 const r=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{"content-type":"application/json","authorization":"Bearer "+OPENROUTER_API_KEY,"HTTP-Referer":"https://agentlar-ofisi.onrender.com","X-OpenRouter-Title":"Agentlar Ofisi"},body:JSON.stringify({model:process.env.OPENROUTER_MODEL||"openrouter/free",messages:[{role:"system",content:"Siz AGENTLAR OFISI tizimidagi AI agentisiz. O‘zbek tilida aniq, amaliy va tekshiriladigan javob bering. Faqat o‘zingiz bajargan ishni bajarildi deb ayting. Dorixona nazorati yoki apteka-control modulini taklif qilmang."},{role:"user",content:prompt}]})});
 const j=await r.json(); if(!r.ok) throw new Error(j.error?.message||j.message||"OpenRouter API xatosi"); return j.choices?.[0]?.message?.content||"Javob olinmadi";
}
async function askProvider(provider,prompt){
 return provider==="claude"?askClaude(prompt):provider==="gateway"?askGateway(prompt):provider==="openrouter"?askOpenRouter(prompt):askOpenAI(prompt);
}
const server=http.createServer(async(req,res)=>{
 const url=new URL(req.url,"http://localhost");
 if(req.method==="GET" && url.pathname==="/"){return fs.createReadStream(path.join(__dirname,"public/index.html")).pipe(res);}
 if(req.method==="GET" && url.pathname==="/api/status"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   const d=load(); return json(res,200,{agents,events:d.events.slice(-40).reverse(),tasks:d.tasks.slice(-30).reverse(),providers:{claude:!!CLAUDE_API_KEY,openai:!!OPENAI_API_KEY,openrouter:!!OPENROUTER_API_KEY,gateway:!!AI_GATEWAY_URL&&!!AI_GATEWAY_TOKEN}});
 }
 if(req.method==="GET" && url.pathname==="/api/daily/summary"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const month=String(url.searchParams.get("month")||new Date().toISOString().slice(0,7));
    if(!/^\d{4}-\d{2}$/.test(month)) return json(res,400,{error:"Ой формати YYYY-MM бўлиши керак"});
    const start=month+"-01";
    const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),1)).toISOString().slice(0,10);
    const rows=await supabaseRequest("daily_ai_transactions","GET",null,"?select=*&transaction_date=gte."+start+"&transaction_date=lt."+end+"&order=transaction_date.desc,created_at.desc");
    const budgets=await supabaseRequest("daily_ai_budgets","GET",null,"?select=*&month_start=eq."+start+"&limit=1");
    const totals={UZS:{income:0,expense:0,trading:0,reserve:0,loss:0},USD:{income:0,expense:0,trading:0,reserve:0,loss:0}};
    for(const x of (rows||[])){const c=totals[x.currency]||(totals[x.currency]={income:0,expense:0,trading:0,reserve:0,loss:0});const a=Number(x.amount);if(x.transaction_type==="expense")c.expense+=a;else if(x.transaction_type==="other_income")c.income+=a;else if(x.transaction_type==="trading_income")c.trading+=a;else if(x.transaction_type==="trading_reserve")c.reserve+=a;else if(x.transaction_type==="trading_loss")c.loss+=a;}
    return json(res,200,{month,transactions:rows||[],budget:(budgets||[])[0]||null,totals});
   }catch(e){return json(res,503,{error:e.message});}
 }
 if(req.method==="POST" && url.pathname==="/api/daily/transaction"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const b=await body(req),date=String(b.transaction_date||""),type=String(b.transaction_type||""),amount=Number(b.amount),currency=String(b.currency||"UZS"),category=String(b.category||"Бошқа").slice(0,80),description=String(b.description||"").slice(0,300);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(amount)||amount<=0||!["expense","other_income"].includes(type)||!["UZS","USD"].includes(currency)||!description) return json(res,400,{error:"Сана, тур, сумма, валюта ва изоҳни тўғри киритинг"});
    const row=(await supabaseRequest("daily_ai_transactions","POST",{transaction_date:date,transaction_type:type,amount,currency,category,description}))[0];
    return json(res,201,{transaction:row});
   }catch(e){return json(res,400,{error:e.message});}
 }
 if(req.method==="POST" && url.pathname==="/api/daily/budget"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const b=await body(req),month=String(b.month||""),amount=Number(b.monthly_budget),currency=String(b.currency||"UZS");
    if(!/^\d{4}-\d{2}$/.test(month)||!Number.isFinite(amount)||amount<0||!["UZS","USD"].includes(currency)) return json(res,400,{error:"Ой, бюджет ва валютани тўғри киритинг"});
    const start=month+"-01";
    const existing=await supabaseRequest("daily_ai_budgets","GET",null,"?select=id&month_start=eq."+start+"&limit=1");
    const payload={month_start:start,monthly_budget:amount,currency,updated_at:new Date().toISOString()};
    const saved=existing.length?await supabaseRequest("daily_ai_budgets","PATCH",payload,"?id=eq."+existing[0].id):await supabaseRequest("daily_ai_budgets","POST",payload);
    return json(res,200,{budget:saved[0]||payload});
   }catch(e){return json(res,400,{error:e.message});}
 }
 if(req.method==="GET" && url.pathname==="/api/trading/summary"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const month=String(url.searchParams.get("month")||new Date().toISOString().slice(0,7));
    if(!/^\\d{4}-\\d{2}$/.test(month)) return json(res,400,{error:"Ой формати YYYY-MM бўлиши керак"});
    const start=month+"-01";
    const end=new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),1)).toISOString().slice(0,10);
    const rows=await supabaseRequest("trading_daily_reports","GET",null,"?select=*&trade_date=gte."+start+"&trade_date=lt."+end+"&order=trade_date.asc");
    const summary=(rows||[]).reduce((a,r)=>{a.reports++;a.closed_trades+=Number(r.closed_trades||0);a.gross_profit+=Number(r.gross_profit||0);a.commission+=Number(r.commission||0);a.swap+=Number(r.swap||0);a.net_result+=Number(r.net_result||0);return a;},{reports:0,closed_trades:0,gross_profit:0,commission:0,swap:0,net_result:0});
    summary.daily_ai=summary.net_result>0?Number((summary.net_result*.9).toFixed(2)):0;
    summary.reserve=summary.net_result>0?Number((summary.net_result*.1).toFixed(2)):0;
    summary.loss=summary.net_result<0?Math.abs(summary.net_result):0;
    return json(res,200,{month,summary,reports:rows||[]});
   }catch(e){return json(res,503,{error:e.message});}
 }
 if(req.method==="GET" && url.pathname==="/api/trading/reports"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const rows=await supabaseRequest("trading_daily_reports","GET",null,"?select=*&order=trade_date.desc,created_at.desc&limit=30");
    return json(res,200,{reports:rows||[]});
   }catch(e){return json(res,503,{error:e.message});}
 }
 if(req.method==="POST" && url.pathname==="/api/trading/report"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const b=await body(req);
    const tradeDate=String(b.trade_date||"");
    const gross=Number(b.gross_profit), commission=Number(b.commission), swap=Number(b.swap), closed=Number(b.closed_trades);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate) || ![gross,commission,swap,closed].every(Number.isFinite) || closed<0 || !Number.isInteger(closed))
      return json(res,400,{error:"Сана, ёпилган савдолар сони ва молиявий қийматларни тўғри киритинг"});
    const net=Number((gross+commission+swap).toFixed(2));
    const account=String(b.account_label||"MT5 / Exness").slice(0,100);
    const notes=String(b.notes||"").slice(0,1000);
    const hash=crypto.createHash("sha256").update([tradeDate,account,closed,gross.toFixed(2),commission.toFixed(2),swap.toFixed(2),notes].join("|")).digest("hex");
    const result=await supabaseRequest("rpc/record_trading_report","POST",{
      p_trade_date:tradeDate,
      p_account_label:account,
      p_closed_trades:closed,
      p_gross_profit:gross,
      p_commission:commission,
      p_swap:swap,
      p_notes:notes,
      p_source_hash:hash
    });
    return json(res,201,result);
   }catch(e){
    if(String(e.message).includes("duplicate key")) return json(res,409,{error:"Бу кун учун худди шу ҳисобот аввал киритилган"});
    return json(res,400,{error:e.message});
   }
 }
 if(req.method==="GET" && url.pathname==="/api/agent/tasks"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const rows=await supabaseRequest("office_agent_tasks","GET",null,"?select=*&order=created_at.desc&limit=50");
    const counts={total:(rows||[]).length,working:0,done:0,failed:0};
    for(const r of (rows||[])) if(counts[r.status]!==undefined) counts[r.status]++;
    return json(res,200,{tasks:rows||[],counts});
   }catch(e){return json(res,503,{error:e.message});}
 }
 if(req.method==="POST" && url.pathname==="/api/command"){
   if(!authorized(req)) return json(res,401,{error:"Parol noto‘g‘ri"});
   try{
    const b=await body(req); const prompt=String(b.prompt||"").trim(); const provider=["claude","gateway","openrouter"].includes(b.provider) ? b.provider : "openai";
    if(!prompt) return json(res,400,{error:"Vazifa matnini kiriting"});
    const agent=agents.find(a=>a.id===b.agent)||chooseAgent(prompt);
    if(provider==="claude"&&!CLAUDE_API_KEY) return json(res,400,{error:"ANTHROPIC_API_KEY serverda sozlanmagan"});
    if(provider==="openai"&&!OPENAI_API_KEY) return json(res,400,{error:"OPENAI_API_KEY serverda sozlanmagan"});
    if(provider==="openrouter"&&!OPENROUTER_API_KEY) return json(res,400,{error:"OPENROUTER_API_KEY Render serverida sozlanmagan"});
    if(provider==="gateway"&&(!AI_GATEWAY_URL||!AI_GATEWAY_TOKEN)) return json(res,400,{error:"AI_GATEWAY_URL yoki AI_GATEWAY_TOKEN serverda sozlanmagan"});
    const id=Date.now().toString(36); const d=load();
    const task={id,agent:agent.name,agentId:agent.id,provider,status:"working",prompt,createdAt:new Date().toISOString()};
    await supabaseRequest("office_agent_tasks","POST",{id,agent_id:agent.id,agent_name:agent.name,provider,status:"working",prompt,created_at:task.createdAt});
    d.tasks.push(task); d.events.push({id,agent:agent.name,text:"Vazifani qabul qildi",at:task.createdAt}); save(d);
    try{
      const fullPrompt="Sizning ismingiz: "+agent.name+". Lavozimingiz: "+agent.role+". Bo‘limingiz: "+agent.dept+". Sizga topshirilgan vazifa bo‘yicha amaliy natija tayyorlang. Noaniq ma’lumotni o‘ylab topmang; yetishmayotgan ma’lumotni alohida ko‘rsating. Dorixona nazorati / apteka-control bu loyihaning qismi emas.\n\nVazifa: "+prompt;
      const result=await askProvider(provider,fullPrompt);
      task.result=result;
      task.reviewStatus="reviewing"; task.reviewer="Elyor";
      await supabaseRequest("office_agent_tasks","PATCH",{result,review_status:"reviewing",reviewer_name:"Elyor"},"?id=eq."+id);
      try{
        const reviewPrompt="Siz AGENTLAR OFISI bosh nazoratchisi Elyorsiz. Quyidagi agent ishini xolis tekshiring. Tekshiruv mezonlari: vazifaga moslik, mantiqiy izchillik, hisob-kitob va faktlar, bajarilmagan yoki taxmin qilingan qismlar, xavf va keyingi aniq qadam. Natijani o‘zbek tilida qisqa tuzing. Yakunda faqat bitta holat yozing: TASDIQLANDI yoki QAYTA ISHLASH КЕРАК. Agar ma'lumot yetarli bo‘lmasa, buni aniq ayting.\n\nDastlabki vazifa: "+prompt+"\n\nAgent: "+agent.name+"\n\nAgent natijasi:\n"+result;
        const review=await askProvider(provider,reviewPrompt);
        task.reviewResult=review; task.reviewStatus=/QAYTA ISHLASH|қайта ишлаш/i.test(review)?"needs_revision":"approved";
        task.reviewedAt=new Date().toISOString();
      }catch(reviewError){
        task.reviewStatus="failed"; task.reviewResult="Назоратчи текшируви амалга ошмади: "+reviewError.message;
        task.reviewedAt=new Date().toISOString();
      }
      task.directorStatus="summarizing"; task.director="Jigarim";
      await supabaseRequest("office_agent_tasks","PATCH",{director_status:"pending",director_name:"Jigarim"},"?id=eq."+id);
      try{
        const directorPrompt="Siz AGENTLAR OFISI bosh direktori Jigarim. Agent va nazoratchi natijalarini birlashtirib, rahbar uchun yakuniy xulosa tayyorlang. 1) bajarilgan ish, 2) Elyor nazorati xulosasi, 3) tasdiqlangan/tasdiqlanmagan nuqtalar, 4) keyingi aniq harakat va mas'ul agent. Faqat berilgan ma'lumotga tayaning, bajarilmagan ishni bajarildi demang.\n\nVazifa: "+prompt+"\n\nIjrochi agent: "+agent.name+"\n\nIjrochi natijasi:\n"+result+"\n\nElyor nazorati ("+task.reviewStatus+"):\n"+(task.reviewResult||"Nazorat xulosasi yo‘q");
        task.directorSummary=await askProvider(provider,directorPrompt);
        task.directorStatus="summarized"; task.directorReviewedAt=new Date().toISOString();
      }catch(directorError){
        task.directorStatus="failed"; task.directorSummary="Bosh direktor xulosasi tayyorlanmadi: "+directorError.message;
        task.directorReviewedAt=new Date().toISOString();
      }
      task.status="done"; task.finishedAt=new Date().toISOString();
      await supabaseRequest("office_agent_tasks","PATCH",{status:"done",review_status:task.reviewStatus,review_result:task.reviewResult,reviewed_at:task.reviewedAt,director_status:task.directorStatus,director_name:"Jigarim",director_summary:task.directorSummary,director_reviewed_at:task.directorReviewedAt,finished_at:task.finishedAt},"?id=eq."+id);
      d.events.push({id,agent:agent.name,text:"Vazifa yakunlandi · Elyor: "+task.reviewStatus+" · Jigarim: "+task.directorStatus,at:task.finishedAt}); save(d);
      return json(res,200,{task});
    }catch(e){task.status="failed";task.error=e.message;try{await supabaseRequest("office_agent_tasks","PATCH",{status:"failed",error:e.message,finished_at:new Date().toISOString()},"?id=eq."+id)}catch{}save(d);return json(res,502,{error:e.message,task});}
   }catch(e){return json(res,400,{error:e.message});}
 }
 if(req.method==="GET" && url.pathname==="/health") return json(res,200,{ok:true});
 res.writeHead(404);res.end("Not found");
});
server.listen(PORT,"0.0.0.0",()=>console.log("AGENTLAR OFISI running on "+PORT));
