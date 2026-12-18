(function(){
"use strict";
const OWNER_EMAIL="riifabrizio106@gmail.com";
const API="https://nexora-store-api.am9227862.workers.dev";
const firebaseConfig={apiKey:"__REDACTED_FIREBASE_WEB_API_KEY__",authDomain:"nexora-ai-644b1.firebaseapp.com",projectId:"nexora-ai-644b1",appId:"1:657983091971:web:60a221c7948a76d7b4e536"};
const $=id=>document.getElementById(id);
const auth=firebase.initializeApp(firebaseConfig,"NEXORA_OWNER").auth();
const loginPanel=$("loginPanel"),dashboard=$("dashboard"),loginMessage=$("loginMessage");
function message(text){loginMessage.textContent=text||""}
async function api(path,method="GET",body){
 const user=auth.currentUser;if(!user)throw new Error("سجّل الدخول أولاً");
 const token=await user.getIdToken(true);
 const response=await fetch(API+path,{method,headers:{"Authorization":"Bearer "+token,"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined});
 const data=await response.json().catch(()=>({}));
 if(!response.ok)throw new Error(data.error||"تعذر الاتصال بالخادم");
 return data;
}
function statusLabel(status){return status==="active"?"نشط":status==="suspended"?"موقوف":"بانتظار الموافقة"}
function render(accounts){
 $("loading").hidden=true;
 $("totalCount").textContent=accounts.length;
 $("pendingCount").textContent=accounts.filter(x=>x.status==="pending").length;
 $("activeCount").textContent=accounts.filter(x=>x.status==="active").length;
 const list=$("accountList");list.replaceChildren();
 if(!accounts.length){$("loading").hidden=false;$("loading").textContent="لا توجد حسابات مسجلة حتى الآن.";return}
 accounts.forEach(account=>{
  const item=document.createElement("article");item.className="account";
  const head=document.createElement("div");head.className="account-head";
  const info=document.createElement("div");
  const name=document.createElement("div");name.className="account-name";name.textContent=account.name||"تاجر جديد";
  const email=document.createElement("div");email.className="account-email";email.textContent=account.email;
  const uid=document.createElement("div");uid.className="account-date";uid.textContent="معرّف الحساب: "+account.uid;
  info.append(name,email,uid);
  const badge=document.createElement("span");badge.className="status "+(account.status||"pending");badge.textContent=statusLabel(account.status);
  head.append(info,badge);item.append(head);
  const actions=document.createElement("div");actions.className="account-actions";
  if(account.status!=="active"){const approve=document.createElement("button");approve.className="approve";approve.textContent="موافقة وتفعيل";approve.addEventListener("click",()=>changeStatus(account.uid,"active"));actions.append(approve)}
  if(account.status!=="suspended"){const suspend=document.createElement("button");suspend.className="suspend";suspend.textContent=account.status==="pending"?"رفض / إيقاف":"إيقاف الحساب";suspend.addEventListener("click",()=>changeStatus(account.uid,"suspended"));actions.append(suspend)}
  item.append(actions);list.append(item);
 });
}
async function loadAccounts(){
 $("loading").hidden=false;$("loading").textContent="جارٍ تحميل الحسابات...";
 try{const result=await api("/owner/accounts");render(result.accounts||[])}
 catch(error){$("loading").hidden=false;$("loading").textContent=error.message}
}
async function changeStatus(uid,status){
 const label=status==="active"?"تفعيل هذا الحساب؟":"إيقاف هذا الحساب؟";
 if(!window.confirm(label+" سيتم تسجيل العملية."))return;
 try{await api("/owner/account-status","POST",{uid,status});await loadAccounts()}
 catch(error){window.alert(error.message)}
}

function ticketStatusLabel(status){return status==="resolved"?"تم الحل":status==="in_progress"?"قيد المراجعة":"جديدة"}
function renderSupportTickets(tickets){
 const list=$("supportTicketList");list.replaceChildren();
 if(!tickets.length){const p=document.createElement("p");p.className="empty";p.textContent="لا توجد تذاكر دعم حتى الآن.";list.append(p);return}
 tickets.forEach(ticket=>{
  const card=document.createElement("article");card.className="support-ticket";
  const head=document.createElement("div");head.className="support-ticket-head";
  const title=document.createElement("strong");title.textContent=ticket.subject||"تذكرة دعم";
  const badge=document.createElement("span");badge.className="support-ticket-badge "+(ticket.status||"new");badge.textContent=ticketStatusLabel(ticket.status);
  head.append(title,badge);
  const merchant=document.createElement("small");merchant.textContent=(ticket.merchantName||"تاجر")+(ticket.merchantEmail?" · "+ticket.merchantEmail:"")+" · UID: "+ticket.userId;
  const body=document.createElement("p");body.textContent=ticket.message||"";
  const date=document.createElement("small");date.textContent=ticket.createdAt?"تاريخ الإرسال: "+new Date(ticket.createdAt).toLocaleString("ar-EG"):"";
  const controls=document.createElement("div");controls.className="support-ticket-controls";
  const status=document.createElement("select");status.setAttribute("aria-label","حالة التذكرة");
  [["new","جديدة"],["in_progress","قيد المراجعة"],["resolved","تم الحل"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;status.append(option)});
  status.value=["new","in_progress","resolved"].includes(ticket.status)?ticket.status:"new";
  const reply=document.createElement("textarea");reply.rows=3;reply.maxLength=3000;reply.placeholder="اكتب رد فريق الدعم هنا...";reply.value=ticket.ownerReply||"";
  const save=document.createElement("button");save.className="primary";save.textContent="حفظ الحالة والرد";
  const feedback=document.createElement("small");feedback.className="support-ticket-feedback";
  save.addEventListener("click",async()=>{
   save.disabled=true;feedback.textContent="جاري الحفظ...";
   try{await api("/owner/support/ticket-update","POST",{id:ticket.id,status:status.value,ownerReply:reply.value.trim()});feedback.textContent="تم حفظ التحديث.";await loadSupportTickets()}
   catch(error){feedback.textContent=error.message||"تعذر حفظ التحديث."}
   finally{save.disabled=false}
  });
  controls.append(status,reply,save,feedback);
  card.append(head,merchant,body,date,controls);list.append(card);
 });
}
function renderSupportFeedback(feedback){
 const list=$("supportFeedbackList");list.replaceChildren();
 if(!feedback.length){const p=document.createElement("p");p.className="empty";p.textContent="لا توجد تقييمات حتى الآن.";list.append(p);return}
 feedback.forEach(item=>{
  const card=document.createElement("article");card.className="support-feedback";
  const rating=document.createElement("strong");rating.textContent="التقييم: "+String(item.rating||0)+"/5";
  const uid=document.createElement("small");uid.textContent="حساب التاجر: "+String(item.userId||"");
  const message=document.createElement("p");message.textContent=item.message||"بدون تعليق إضافي";
  const date=document.createElement("small");date.textContent=item.createdAt?new Date(item.createdAt).toLocaleString("ar-EG"):"";
  card.append(rating,uid,message,date);list.append(card);
 });
}
async function loadSupportTickets(){
 try{const result=await api("/owner/support/tickets");renderSupportTickets(result.tickets||[])}
 catch(error){$("supportTicketList").textContent=error.message||"تعذر تحميل تذاكر الدعم."}
}
async function loadSupportFeedback(){
 try{const result=await api("/owner/support/feedback");renderSupportFeedback(result.feedback||[])}
 catch(error){$("supportFeedbackList").textContent=error.message||"تعذر تحميل التقييمات."}
}
async function loadSupport(){
 $("supportTicketList").textContent="جارٍ تحميل التذاكر...";
 $("supportFeedbackList").textContent="جارٍ تحميل التقييمات...";
 await Promise.all([loadSupportTickets(),loadSupportFeedback()]);
}
$("login").addEventListener("click",async()=>{
 message("");$("login").disabled=true;
 try{await auth.signInWithEmailAndPassword(OWNER_EMAIL,$("password").value)}
 catch(error){message("تعذر تسجيل الدخول. راجع كلمة المرور أو حالة الحساب.");}
 finally{$("login").disabled=false}
});
$("password").addEventListener("keydown",event=>{if(event.key==="Enter")$("login").click()});
$("logout").addEventListener("click",()=>auth.signOut());
$("refresh").addEventListener("click",loadAccounts);
$("refreshSupport").addEventListener("click",loadSupport);
$("seedEgyptLocations").addEventListener("click",async()=>{
 const button=$("seedEgyptLocations"),status=$("seedEgyptStatus");
 if(!window.confirm("سيتم استيراد 6,477 سجل عنوان إلى Firebase. البيانات مرجعية من مصدر مفتوح غير حكومي. هل تريد المتابعة؟"))return;
 button.disabled=true;status.textContent="جارٍ التحقق من المصدر واستيراد السجلات على دفعات آمنة...";
 try{
  const result=await api("/owner/seed-egypt-locations","POST",{confirm:"IMPORT_EGYPT_LOCATIONS_V1"});
  const counts=result.imported||{};
  status.textContent="تم الاستيراد والتحقق من الحفظ: "+String(counts.total||0)+" سجل · "+String(counts.governorates||0)+" محافظة · "+String(counts.cities||0)+" مدينة · "+String(counts.centers||0)+" مركزًا وقسمًا · "+String(counts.localities||0)+" منطقة وقرية.";
 }catch(error){status.textContent=error.message||"تعذر استيراد قاعدة العناوين. يمكن إعادة المحاولة بأمان."}
 finally{button.disabled=false}
});
auth.onAuthStateChanged(async user=>{
 if(!user){loginPanel.hidden=false;dashboard.hidden=true;$("logout").hidden=true;return}
 if(String(user.email||"").toLowerCase()!==OWNER_EMAIL){await auth.signOut();message("هذا الحساب غير مصرح له بدخول لوحة المالك.");return}
 loginPanel.hidden=true;dashboard.hidden=false;$("logout").hidden=false;
 await loadAccounts();
 await loadSupport();
});
})();