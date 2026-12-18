
/* =====================================
   NEXORA AI
   HEADER ACTIONS
   NX-AI-HEADER-004
===================================== */

(function () {
    "use strict";


    // =====================================
    // 1. BACK BUTTON
    // =====================================

    const backButton = document.getElementById("backButton");

    if (backButton) {
        backButton.addEventListener("click", function () {

            if (typeof window.showPage === "function") {
                window.showPage("home");
            }

        });
    }


    // =====================================
    // 2. REFRESH BUTTON
    // =====================================

    const refreshButton = document.getElementById("refreshButton");

    if (refreshButton) {
        refreshButton.addEventListener("click", async function () {
            refreshButton.disabled = true;
            refreshButton.classList.add("is-refreshing");
            try {
                const tasks = [];
                if (typeof window.loadNexoraOrdersFromCloud === "function") tasks.push(window.loadNexoraOrdersFromCloud());
                if (window.NEXORA_INVOICES && typeof window.NEXORA_INVOICES.load === "function") tasks.push(window.NEXORA_INVOICES.load());
                if (window.NEXORA_FINANCE && typeof window.NEXORA_FINANCE.refresh === "function") tasks.push(window.NEXORA_FINANCE.refresh());
                if (window.NEXORA_CUSTOMERS && typeof window.NEXORA_CUSTOMERS.render === "function") tasks.push(window.NEXORA_CUSTOMERS.render());
                if (window.NEXORA_PRODUCTS && typeof window.NEXORA_PRODUCTS.render === "function") tasks.push(window.NEXORA_PRODUCTS.render());
                await Promise.allSettled(tasks);
                renderNotifications();
                console.log("NEXORA AI: Refresh completed without leaving the current page.");
            } catch (error) {
                console.error("NEXORA AI refresh error:", error);
                alert("تعذر تحديث بعض البيانات. حاول مرة أخرى.");
            } finally {
                refreshButton.disabled = false;
                refreshButton.classList.remove("is-refreshing");
            }
        });
    }


    // =====================================
    // 3. SEARCH BUTTON
    // =====================================

    const searchButton = document.getElementById("searchButton");

    if (searchButton) {
        searchButton.addEventListener("click", function () {

            if (typeof window.showPage === "function") {
                window.showPage("orders");
            }

            const orderSearch =
                document.getElementById("orderSearch");

            if (orderSearch) {
                orderSearch.focus();
            }

        });
    }


    // =====================================
    // 4. ACCOUNT-AWARE NOTIFICATION CENTER
    // =====================================

    const notificationsButton = document.getElementById("notificationsButton");
    const notificationPanel = document.getElementById("notificationPanel");
    const notificationContent = document.getElementById("notificationContent");
    const notificationDot = notificationsButton ? notificationsButton.querySelector(".notification-dot") : null;

    function notificationEscape(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
            return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
        });
    }

    const notificationKeyPrefix = "NEXORA_NOTIFICATION_STATE_V2_";
    // Device notifications use the browser/Android notification channel sound.
    // Web pages cannot select or play the phone's configured notification tone directly.
    function playNotificationChime() {
        // Deliberately no synthetic in-page tone; OS notification sound is used instead.
    }

    function unlockNotificationSound() {}

    let notificationState = { readIds: [], knownIds: [], browserEnabled: false };
    let notificationBaselineReady = false;

    function activeNotificationUid() {
        return window.nexoraAuth && window.nexoraAuth.currentUser
            ? String(window.nexoraAuth.currentUser.uid || "")
            : "";
    }

    function loadNotificationState() {
        const uid = activeNotificationUid();
        notificationState = { readIds: [], knownIds: [], browserEnabled: false };
        notificationBaselineReady = false;
        if (!uid) return;
        try {
            const saved = JSON.parse(localStorage.getItem(notificationKeyPrefix + encodeURIComponent(uid)) || "{}");
            notificationState.readIds = Array.isArray(saved.readIds) ? saved.readIds.slice(-500) : [];
            notificationState.knownIds = Array.isArray(saved.knownIds) ? saved.knownIds.slice(-500) : [];
            notificationState.browserEnabled = saved.browserEnabled === true;
            notificationState.soundEnabled = typeof saved.soundEnabled === "boolean" ? saved.soundEnabled : true;
        } catch (error) {
            console.warn("NEXORA notification state could not be read:", error);
        }
    }

    function saveNotificationState() {
        const uid = activeNotificationUid();
        if (!uid) return;
        try {
            localStorage.setItem(notificationKeyPrefix + encodeURIComponent(uid), JSON.stringify({
                readIds: notificationState.readIds.slice(-500),
                knownIds: notificationState.knownIds.slice(-500),
                browserEnabled: notificationState.browserEnabled === true,
                soundEnabled: notificationState.soundEnabled === true
            }));
        } catch (error) {
            console.warn("NEXORA notification state could not be saved:", error);
        }
    }

    function collectNotifications() {
        const orders = window.NEXORA_ORDERS && typeof window.NEXORA_ORDERS.getAll === "function" ? window.NEXORA_ORDERS.getAll() : [];
        const invoices = window.NEXORA_INVOICES && typeof window.NEXORA_INVOICES.getAll === "function" ? window.NEXORA_INVOICES.getAll() : [];
        const items = [];
        (Array.isArray(orders) ? orders : []).filter(order => order && (order.status === "new" || order.status === "processing")).forEach(order => {
            const id = String(order.id || order.orderId || "");
            if (!id) return;
            items.push({
                key: "order:" + id,
                type: "order",
                id,
                title: order.status === "new" ? "طلب جديد يحتاج للمراجعة" : "طلب قيد التنفيذ",
                message: (order.customerName || order.name || "عميل") + " — " + (Number(order.total) || 0) + " ج.م",
                date: order.createdAt || order.date || ""
            });
        });
        (Array.isArray(invoices) ? invoices : []).filter(invoice => invoice && (invoice.status === "pending" || invoice.status === "unpaid")).forEach(invoice => {
            const id = String(invoice.id || invoice.invoiceId || "");
            if (!id) return;
            items.push({
                key: "invoice:" + id,
                type: "invoice",
                id,
                title: invoice.status === "pending" ? "فاتورة معلقة" : "فاتورة غير مدفوعة",
                message: (invoice.customerName || "عميل") + " — " + (Number(invoice.total) || 0) + " ج.م",
                date: invoice.createdAt || invoice.date || ""
            });
        });
        return items.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    }

    function updateNotificationBadge(unreadCount) {
        if (!notificationsButton) return;
        let badge = notificationsButton.querySelector(".notification-count");
        if (!badge) {
            badge = document.createElement("span");
            badge.className = "notification-count";
            notificationsButton.appendChild(badge);
        }
        badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
        badge.hidden = unreadCount <= 0;
        if (notificationDot) notificationDot.style.display = unreadCount > 0 ? "block" : "none";
        notificationsButton.setAttribute("aria-label", unreadCount ? "الإشعارات، " + unreadCount + " غير مقروء" : "الإشعارات، لا توجد تنبيهات غير مقروءة");
    }

    function renderNotifications() {
        if (!notificationContent) return;
        const items = collectNotifications();
        const known = new Set(notificationState.knownIds);
        const read = new Set(notificationState.readIds);
        const freshItems = notificationBaselineReady ? items.filter(item => !known.has(item.key)) : [];
        if (freshItems.length) playNotificationChime();
        const unreadCount = items.filter(item => !read.has(item.key)).length;

        if (notificationState.browserEnabled && "Notification" in window && Notification.permission === "granted") {
            freshItems.slice(0, 3).forEach(item => {
                try {
                    new Notification("NEXORA AI · " + item.title, {
                        body: item.message,
                        tag: item.key,
                        icon: "./assets/nexora-icon.png",
                        silent: false,
                        renotify: true
                    });
                } catch (error) {
                    console.warn("NEXORA browser notification:", error);
                }
            });
        }

        notificationState.knownIds = Array.from(new Set([...notificationState.knownIds, ...items.map(item => item.key)])).slice(-500);
        notificationBaselineReady = true;
        saveNotificationState();
        updateNotificationBadge(unreadCount);

        if (!items.length) {
            notificationContent.innerHTML = '<p class="notification-empty">لا توجد طلبات أو فواتير تحتاج إلى تنبيه حاليًا.</p>';
            return;
        }

        const controls = '<div class="notification-tools"><button type="button" id="markAllNotificationsRead">تعليم الكل كمقروء</button><button type="button" id="toggleNotificationSound">' + (notificationState.soundEnabled ? 'إيقاف صوت التنبيهات' : 'تشغيل صوت التنبيهات') + '</button><button type="button" id="enableBrowserNotifications">تفعيل تنبيهات الجهاز</button></div>';
        notificationContent.innerHTML = controls + items.map(item => {
            const isRead = read.has(item.key);
            return '<button type="button" class="notification-item' + (isRead ? ' is-read' : ' is-unread') +
                '" data-notification-type="' + notificationEscape(item.type) +
                '" data-notification-id="' + notificationEscape(item.id) +
                '" data-notification-key="' + notificationEscape(item.key) + '">' +
                '<span class="notification-item-heading"><strong>' + notificationEscape(item.title) +
                '</strong><i>' + (isRead ? 'مقروء' : 'جديد') + '</i></span><span>' +
                notificationEscape(item.message) + '</span></button>';
        }).join("");

        const markAll = document.getElementById("markAllNotificationsRead");
        if (markAll) markAll.addEventListener("click", function () {
            notificationState.readIds = Array.from(new Set([...notificationState.readIds, ...items.map(item => item.key)])).slice(-500);
            saveNotificationState();
            renderNotifications();
        });

        const toggleSound = document.getElementById("toggleNotificationSound");
        if (toggleSound) toggleSound.addEventListener("click", function () {
            unlockNotificationSound();
            notificationState.soundEnabled = !notificationState.soundEnabled;
            saveNotificationState();
            toggleSound.textContent = notificationState.soundEnabled ? "إيقاف صوت التنبيهات" : "تشغيل صوت التنبيهات";
            if (notificationState.soundEnabled) playNotificationChime();
        });
        const enableBrowser = document.getElementById("enableBrowserNotifications");
        if (enableBrowser) {
            enableBrowser.textContent = notificationState.browserEnabled && "Notification" in window && Notification.permission === "granted"
                ? "تنبيهات الجهاز مفعّلة" : "تفعيل تنبيهات الجهاز";
            enableBrowser.disabled = notificationState.browserEnabled && "Notification" in window && Notification.permission === "granted";
            enableBrowser.addEventListener("click", async function () {
                if (!("Notification" in window)) {
                    enableBrowser.textContent = "المتصفح لا يدعم التنبيهات";
                    return;
                }
                try {
                    const permission = await Notification.requestPermission();
                    if (permission === "granted") {
                        notificationState.browserEnabled = true;
                        saveNotificationState();
                        enableBrowser.textContent = "تم تفعيل تنبيهات الجهاز";
                    } else {
                        enableBrowser.textContent = "لم يتم منح إذن التنبيهات";
                    }
                } catch (error) {
                    enableBrowser.textContent = "تعذر تفعيل التنبيهات";
                }
            });
        }
    }

    if (notificationsButton && notificationPanel) {
        loadNotificationState();
        notificationsButton.setAttribute("aria-expanded", "false");
        notificationsButton.addEventListener("click", function () {
            const isHidden = notificationPanel.style.display === "none";
            notificationPanel.style.display = isHidden ? "block" : "none";
            notificationsButton.setAttribute("aria-expanded", isHidden ? "true" : "false");
            if (isHidden) renderNotifications();
        });

        notificationContent.addEventListener("click", function (event) {
            const item = event.target.closest("[data-notification-type]");
            if (!item) return;
            const type = item.getAttribute("data-notification-type");
            const id = item.getAttribute("data-notification-id");
            const key = item.getAttribute("data-notification-key");
            if (key) {
                notificationState.readIds = Array.from(new Set([...notificationState.readIds, key])).slice(-500);
                saveNotificationState();
            }
            notificationPanel.style.display = "none";
            notificationsButton.setAttribute("aria-expanded", "false");
            updateNotificationBadge(collectNotifications().filter(entry => !notificationState.readIds.includes(entry.key)).length);
            if (type === "order") {
                if (typeof window.showPage === "function") window.showPage("orders");
                document.querySelectorAll("#ordersTableBody tr").forEach(function (row) {
                    if (id && row.textContent.indexOf(id) !== -1) {
                        row.scrollIntoView({ behavior: "smooth", block: "center" });
                        row.style.outline = "2px solid #e9ae36";
                        setTimeout(function () { row.style.outline = ""; }, 2200);
                    }
                });
                return;
            }
            if (type === "invoice") {
                if (typeof window.showPage === "function") window.showPage("invoices");
                setTimeout(function () {
                    document.querySelectorAll('[data-invoice-action="view"]').forEach(function (button) {
                        if (button.getAttribute("data-invoice-id") === id) button.click();
                    });
                }, 150);
            }
        });

        document.addEventListener("visibilitychange", function () {
            if (!document.hidden) renderNotifications();
        });
        window.addEventListener("focus", renderNotifications);
        window.addEventListener("nexora:orders-updated", renderNotifications);
        window.addEventListener("nexora:invoices-updated", renderNotifications);
        window.setInterval(function () { if (!document.hidden) renderNotifications(); }, 3000);
        if (window.nexoraAuth && typeof window.nexoraAuth.onAuthStateChanged === "function") {
            window.nexoraAuth.onAuthStateChanged(function () {
                loadNotificationState();
                renderNotifications();
            });
        }
        renderNotifications();
    }

// =====================================
// 5. LOGOUT BUTTON
// =====================================

const logoutButton = document.getElementById("logoutButton");

if (logoutButton) {

    logoutButton.addEventListener("click", async function () {

        const auth = window.nexoraAuth;

        if (!auth) {
            alert("خدمة تسجيل الدخول غير متاحة.");
            return;
        }

        const confirmed = confirm("هل تريد تسجيل الخروج من NEXORA AI؟");

        if (!confirmed) {
            return;
        }

        logoutButton.disabled = true;

        try {

            await auth.signOut();

            console.log("NEXORA AI: User signed out.");

        } catch (error) {

            console.error("NEXORA AI logout error:", error);

            alert("تعذر تسجيل الخروج. حاول مرة أخرى.");

        } finally {

            logoutButton.disabled = false;

        }

    });

}
    // =====================================
    // 5. CLOSE NOTIFICATIONS ON OUTSIDE CLICK
    // =====================================

    document.addEventListener("click", function (event) {

        if (
            notificationPanel &&
            notificationsButton &&
            !notificationPanel.contains(event.target) &&
            !notificationsButton.contains(event.target)
        ) {
            notificationPanel.style.display = "none";
        }

    });


})();
