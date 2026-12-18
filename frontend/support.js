(function () {
    "use strict";

    const STORE_API_URL = "https://nexora-store-api.am9227862.workers.dev";
    const ticketForm = document.getElementById("nxSupportTicketForm");
    const ticketsList = document.getElementById("nxSupportTicketsList");
    const ticketStatus = document.getElementById("nxTicketStatus");
    const feedbackForm = document.getElementById("nxSupportFeedbackForm");
    const feedbackStatus = document.getElementById("nxFeedbackStatus");

    let ticketsBusy = false;

    function currentUser() {
        return window.nexoraAuth && window.nexoraAuth.currentUser
            ? window.nexoraAuth.currentUser
            : null;
    }

    async function authenticatedFetch(path, options) {
        const user = currentUser();
        if (!user) throw new Error("سجّل الدخول بحساب تاجر نشط أولاً.");
        const token = await user.getIdToken();
        if (currentUser()?.uid !== user.uid) {
            throw new Error("تغير الحساب أثناء الطلب. حاول مرة أخرى.");
        }
        const response = await fetch(STORE_API_URL + path, Object.assign({}, options || {}, {
            headers: Object.assign({
                "Authorization": "Bearer " + token,
                "Content-Type": "application/json"
            }, options && options.headers ? options.headers : {})
        }));
        const data = await response.json().catch(function () { return {}; });
        if (currentUser()?.uid !== user.uid) {
            throw new Error("تغير الحساب أثناء الطلب. لم يتم اعتماد النتيجة.");
        }
        if (!response.ok || data.success === false) {
            throw new Error(data.error || "تعذر إكمال الطلب. حاول مرة أخرى.");
        }
        return data;
    }

    function statusLabel(status) {
        return ({
            new: "جديدة",
            in_progress: "قيد المراجعة",
            resolved: "تم الحل"
        })[status] || "غير محددة";
    }

    function renderTickets(tickets) {
        if (!ticketsList) return;
        ticketsList.replaceChildren();
        if (!tickets.length) {
            const empty = document.createElement("p");
            empty.className = "nx-help-muted";
            empty.textContent = "لا توجد تذاكر دعم حتى الآن.";
            ticketsList.appendChild(empty);
            return;
        }
        tickets.forEach(function (ticket) {
            const card = document.createElement("article");
            card.className = "nx-help-ticket";
            const top = document.createElement("div");
            top.className = "nx-help-ticket-top";
            const title = document.createElement("strong");
            title.textContent = ticket.subject || "تذكرة دعم";
            const badge = document.createElement("span");
            badge.className = "nx-help-ticket-state " + String(ticket.status || "new");
            badge.textContent = statusLabel(ticket.status);
            top.append(title, badge);
            const message = document.createElement("p");
            message.textContent = ticket.message || "";
            const date = document.createElement("small");
            date.textContent = ticket.createdAt ? "تاريخ الإرسال: " + new Date(ticket.createdAt).toLocaleString("ar-EG") : "";
            card.append(top, message, date);
            if (ticket.ownerReply) {
                const reply = document.createElement("div");
                reply.className = "nx-help-ticket-reply";
                const label = document.createElement("strong");
                label.textContent = "رد فريق الدعم";
                const text = document.createElement("p");
                text.textContent = ticket.ownerReply;
                reply.append(label, text);
                card.appendChild(reply);
            }
            ticketsList.appendChild(card);
        });
    }

    async function loadTickets() {
        if (!ticketsList || ticketsBusy) return;
        const user = currentUser();
        if (!user) {
            ticketsList.textContent = "سجّل الدخول لعرض تذاكرك.";
            return;
        }
        ticketsBusy = true;
        ticketsList.textContent = "جاري تحميل التذاكر...";
        try {
            const data = await authenticatedFetch("/merchant/support/tickets", { method: "GET" });
            if (currentUser()?.uid !== user.uid) return;
            renderTickets(Array.isArray(data.tickets) ? data.tickets : []);
        } catch (error) {
            ticketsList.textContent = error.message || "تعذر تحميل التذاكر.";
        } finally {
            ticketsBusy = false;
        }
    }

    if (ticketForm) {
        ticketForm.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (!currentUser()) {
                if (ticketStatus) ticketStatus.textContent = "سجّل الدخول بحساب نشط لإرسال تذكرة.";
                return;
            }
            const button = document.getElementById("nxTicketSubmit");
            const subject = document.getElementById("nxTicketSubject")?.value.trim() || "";
            const category = document.getElementById("nxTicketCategory")?.value || "other";
            const message = document.getElementById("nxTicketMessage")?.value.trim() || "";
            if (subject.length < 4 || message.length < 15) {
                if (ticketStatus) ticketStatus.textContent = "اكتب عنواناً واضحاً وتفاصيل لا تقل عن 15 حرفاً.";
                return;
            }
            if (button) button.disabled = true;
            if (ticketStatus) ticketStatus.textContent = "جاري إرسال التذكرة...";
            try {
                const data = await authenticatedFetch("/merchant/support/tickets", {
                    method: "POST",
                    body: JSON.stringify({ subject, category, message })
                });
                ticketForm.reset();
                if (ticketStatus) ticketStatus.textContent = "تم إرسال التذكرة بنجاح. رقمها: " + data.ticket.id;
                await loadTickets();
            } catch (error) {
                if (ticketStatus) ticketStatus.textContent = error.message || "تعذر إرسال التذكرة.";
            } finally {
                if (button) button.disabled = false;
            }
        });
    }

    const ticketsRefresh = document.getElementById("nxTicketsRefresh");
    if (ticketsRefresh) ticketsRefresh.addEventListener("click", loadTickets);

    if (feedbackForm) {
        feedbackForm.addEventListener("submit", async function (event) {
            event.preventDefault();
            if (!currentUser()) {
                if (feedbackStatus) feedbackStatus.textContent = "سجّل الدخول لإرسال تقييمك.";
                return;
            }
            const button = document.getElementById("nxFeedbackSubmit");
            if (button) button.disabled = true;
            if (feedbackStatus) feedbackStatus.textContent = "جاري حفظ التقييم...";
            try {
                const rating = Number(document.getElementById("nxFeedbackRating")?.value || 5);
                const message = document.getElementById("nxFeedbackMessage")?.value.trim() || "";
                await authenticatedFetch("/merchant/support/feedback", {
                    method: "POST",
                    body: JSON.stringify({ rating, message })
                });
                feedbackForm.reset();
                if (feedbackStatus) feedbackStatus.textContent = "شكراً لتقييمك، تم استلامه.";
            } catch (error) {
                if (feedbackStatus) feedbackStatus.textContent = error.message || "تعذر إرسال التقييم.";
            } finally {
                if (button) button.disabled = false;
            }
        });
    }

    const search = document.getElementById("nxHelpSearch");
    const articles = Array.from(document.querySelectorAll("#nxHelpArticles .nx-help-article"));
    const topics = Array.from(document.querySelectorAll("#nxHelpTopics .nx-help-topic"));
    const resultCount = document.getElementById("nxHelpResultCount");
    const noResults = document.getElementById("nxHelpNoResults");
    function filterKnowledge() {
        const query = (search?.value || "").trim().toLocaleLowerCase("ar");
        let visible = 0;
        articles.forEach(function (article) {
            const haystack = (article.textContent + " " + (article.dataset.search || "")).toLocaleLowerCase("ar");
            const match = !query || haystack.includes(query);
            article.hidden = !match;
            if (match) visible++;
        });
        topics.forEach(function (topic) {
            const haystack = (topic.textContent + " " + (topic.dataset.helpSearch || "")).toLocaleLowerCase("ar");
            topic.hidden = !!query && !haystack.includes(query);
        });
        if (resultCount) resultCount.textContent = visible + " أدلة";
        if (noResults) noResults.hidden = visible > 0;
    }
    if (search) search.addEventListener("input", filterKnowledge);

    const diagnosticsButton = document.getElementById("nxRunDiagnostics");
    const diagnosticsBox = document.getElementById("nxSupportDiagnostics");
    if (diagnosticsButton && diagnosticsBox) {
        diagnosticsButton.addEventListener("click", async function () {
            diagnosticsButton.disabled = true;
            diagnosticsBox.replaceChildren();
            const checks = [];
            checks.push({
                label: "تسجيل الدخول",
                ok: !!currentUser(),
                detail: currentUser() ? "الحساب الحالي متصل" : "لا يوجد حساب مسجل"
            });
            checks.push({
                label: "Firebase",
                ok: !!(window.firebase && firebase.apps && firebase.apps.length && firebase.auth && firebase.firestore),
                detail: window.firebase && firebase.apps && firebase.apps.length ? "مكتبات Firebase جاهزة" : "تعذر العثور على تهيئة Firebase"
            });
            try {
                const response = await fetch(STORE_API_URL + "/health", { method: "GET", cache: "no-store" });
                const data = await response.json().catch(function () { return {}; });
                checks.push({
                    label: "خدمة المتجر",
                    ok: response.ok && data.status === "online",
                    detail: response.ok && data.status === "online" ? "الخدمة متاحة" : "الخدمة لم تؤكد جاهزيتها"
                });
            } catch (error) {
                checks.push({ label: "خدمة المتجر", ok: false, detail: "تعذر الاتصال بالخدمة" });
            }
            checks.forEach(function (check) {
                const row = document.createElement("div");
                row.className = "nx-help-diagnostic-row";
                const mark = document.createElement("span");
                mark.className = check.ok ? "ok" : "bad";
                mark.textContent = check.ok ? "✓" : "!";
                const label = document.createElement("strong");
                label.textContent = check.label;
                const detail = document.createElement("small");
                detail.textContent = check.detail;
                row.append(mark, label, detail);
                diagnosticsBox.appendChild(row);
            });
            diagnosticsButton.disabled = false;
        });
    }

    if (window.nexoraAuth && typeof window.nexoraAuth.onAuthStateChanged === "function") {
        window.nexoraAuth.onAuthStateChanged(function (user) {
            if (user) loadTickets();
            else if (ticketsList) ticketsList.textContent = "سجّل الدخول لعرض تذاكرك.";
        });
    }
})();