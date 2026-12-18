(() => {
  "use strict";
  const root = document.getElementById("assistant");
  if (!root || root.dataset.v3Mounted === "1") return;
  root.dataset.v3Mounted = "1";
  const apiBase = String(window.AIONARCH_ASSISTANT_API_BASE || "").replace(/\/+$/, "");
  const storeApiBase = String(window.NEXORA_STORE_API_BASE || "").replace(/\/+$/, "");
  const messages = root.querySelector("#nxAssistantMessages");
  const input = root.querySelector("#nxAssistantInput");
  const send = root.querySelector("#nxAssistantSend");
  const state = root.querySelector("#nxAssistantState");
  const planBox = root.querySelector("#nxAssistantPlan");

  function addMessage(text, role) {
    const item = document.createElement("div");
    item.className = "nx-assistant-message " + role;
    item.textContent = text;
    messages.appendChild(item);
    messages.scrollTop = messages.scrollHeight;
  }
  function setReady(ready) {
    state.textContent = ready ? "المحرك متصل — وضع الفهم والتخطيط" : "المحرك غير متصل بعد";
    state.classList.toggle("is-ready", ready);
    send.disabled = !ready;
    input.disabled = !ready;
  }

  async function executeInvoiceStatus(plan) {
    const auth = window.nexoraAuth || (window.firebase && window.firebase.auth ? window.firebase.auth() : null);
    const user = auth && auth.currentUser;
    if (!user || !storeApiBase) throw new Error("merchant_auth_or_store_api_missing");
    const token = await user.getIdToken();
    const idempotencyKey = crypto.randomUUID().replace(/-/g, "");
    const response = await fetch(storeApiBase + "/merchant/assistant/status-update", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + token },
      body: JSON.stringify({
        recordType: plan.section === "orders" ? "order" : "invoice",
        status: plan.status,
        recordNumber: plan.recordId || "",
        customerName: plan.customerName || "",
        governorate: plan.governorate || "",
        currentStatus: plan.currentStatus || "",
        idempotencyKey
      })
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true || result.verified !== true) throw new Error(result.reason || "invoice_status_update_not_verified");
    return result;
  }
  async function submit() {
    const message = input.value.trim();
    if (!message || !apiBase) return;
    addMessage(message, "user");
    input.value = "";
    send.disabled = true;
    try {
      const response = await fetch(apiBase + "/api/assistant/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message })
      });
      if (!response.ok) throw new Error("planner_http_" + response.status);
      const result = await response.json();
      addMessage(result.reply || "وصلتني رسالتك. وضّحلي الجزء أو السجل المقصود عشان ما أخمّنش.", "assistant");
      if (result.ok && result.state === "planned") {
        const labels = {orders:"الطلبات",invoices:"الفواتير",products:"المنتجات",inventory:"المخزون",customers:"العملاء",finance:"الحسابات",reports:"التقارير",support:"الدعم",settings:"الإعدادات"};
        planBox.hidden = false;
        planBox.textContent = "فهمت الأمر: " + (labels[result.section] || result.section) + " · " + result.action + (result.status ? " · الحالة: " + result.status : "") + (result.requiresConfirmation ? " · يحتاج تأكيد قبل التنفيذ" : "") + " · لم يتم تنفيذ أي تغيير.";
        if (result.execution === "eligible_for_authenticated_store_api") {
          if (!["invoices","orders"].includes(result.section) || result.action !== "update" || !result.status) throw new Error("unsupported_execution_plan");
          const saved = await executeInvoiceStatus(result);
          const recordLabel = result.section === "orders" ? "طلب" : "فاتورة";
          const summary = saved.changed === 0
            ? "السجلات بالفعل بالحالة المطلوبة، مفيش تغيير محتاج يتعمل."
            : "تم تحديث " + saved.changed + " " + recordLabel + " من أصل " + saved.matched + " مطابق، واتأكدنا من الحفظ وتسجيل العملية في سجل المراجعة.";
          addMessage(summary, "assistant");
          planBox.textContent = summary;
        }
      } else {
        planBox.hidden = true;
      }
    } catch (error) {
      addMessage("حصلت مشكلة أو تعذر التحقق من العملية. راجع حالة الفاتورة قبل ما تعيد الأمر، عشان ما نكررش أي تغيير.", "assistant");
      console.error("AIONARCH Assistant V3:", error);
    } finally {
      send.disabled = !apiBase;
    }
  }
  send.addEventListener("click", submit);
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); submit(); }
  });
  root.querySelectorAll("[data-assistant-example]").forEach(button => {
    button.addEventListener("click", () => { input.value = button.dataset.assistantExample || ""; input.focus(); });
  });
  setReady(Boolean(apiBase));
  if (apiBase) addMessage("أنا معاك. اكتبلي طلبك بطريقتك، ولو في حاجة مش واضحة هسألك بدل ما أخمّن. حاليًا بفهم الأمر وبجهّز خطته فقط، من غير تنفيذ تغييرات.", "assistant");
  else addMessage("واجهة المساعد جاهزة، لكن محرك الفهم لسه مش متوصل. مفيش أوامر هتتنفذ قبل ربطه واختباره.", "assistant");
})();
