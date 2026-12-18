/* NEXORA AI - CUSTOMER MANAGEMENT
   Customer profiles are derived from this user's saved orders. */
(function () {
    "use strict";
    if (window.NEXORA_CUSTOMERS_LOADED) return;
    window.NEXORA_CUSTOMERS_LOADED = true;

    const rootId = "nexoraCustomersSection";
    let currentCustomers = [];

    function esc(value) {
        return String(value ?? "").replace(/[&<>"']/g, function (c) {
            return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];
        });
    }
    function phoneKey(value) {
        let digits = String(value || "").replace(/[^0-9]/g, "");
        if (digits.startsWith("0020")) digits = digits.slice(4);
        else if (digits.startsWith("20") && digits.length === 12) digits = digits.slice(2);
        if (digits.charAt(0) === "0" && digits.length === 11) digits = digits.slice(1);
        return digits;
    }
    function money(value) {
        return (Number(value) || 0).toLocaleString("ar-EG", {
            minimumFractionDigits: 2, maximumFractionDigits: 2
        }) + " ج.م";
    }
    function dateText(value) {
        if (!value) return "—";
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? "—" : date.toLocaleDateString("ar-EG");
    }
    function getOrders() {
        const user = typeof getCurrentNexoraUser === "function" ? getCurrentNexoraUser() : null;
        if (!user || !user.uid || typeof nexoraOrders === "undefined" || !Array.isArray(nexoraOrders)) return [];
        return nexoraOrders.filter(order => order && order.userId === user.uid);
    }
    function buildCustomers() {
        const groups = new Map();
        getOrders().forEach(function (order, orderIndex) {
            const phones = Array.isArray(order.phones) ? order.phones : [];
            const phone = String(order.phone || phones[0] || "").trim();
            const normalized = phoneKey(phone);
            const name = String(order.customerName || "عميل بدون اسم").trim();
            const key = normalized
                ? "phone:" + normalized
                : (name !== "عميل بدون اسم"
                    ? "name:" + name.toLocaleLowerCase()
                    : "unknown-order:" + String(order.id || orderIndex));
            if (!groups.has(key)) {
                groups.set(key, {
                    name, phone, governorate: order.governorate || "",
                    area: order.area || order.customerArea || "",
                    address: order.address || "", orders: [], totalSpent: 0, lastOrderAt: ""
                });
            }
            const customer = groups.get(key);
            if (!customer.phone && phone) customer.phone = phone;
            if (customer.name === "عميل بدون اسم" && order.customerName) customer.name = order.customerName;
            if (order.governorate) customer.governorate = order.governorate;
            if (order.area || order.customerArea) customer.area = order.area || order.customerArea;
            if (order.address) customer.address = order.address;
            customer.orders.push(order);
            if (order.status !== "cancelled") customer.totalSpent += Number(order.total) || 0;
            const stamp = order.createdAt || order.date || "";
            if (!customer.lastOrderAt || new Date(stamp).getTime() > new Date(customer.lastOrderAt).getTime()) {
                customer.lastOrderAt = stamp;
            }
        });
        return Array.from(groups.values()).sort((a,b) =>
            new Date(b.lastOrderAt || 0).getTime() - new Date(a.lastOrderAt || 0).getTime()
        );
    }
    function render() {
        const root = document.getElementById(rootId);
        if (!root) return;
        currentCustomers = buildCustomers();
        const orderCount = currentCustomers.reduce((n,c) => n + c.orders.length, 0);
        const repeatCount = currentCustomers.filter(c => c.orders.length > 1).length;
        const sales = currentCustomers.reduce((n,c) => n + c.totalSpent, 0);
        root.innerHTML = `
            <div class="section-heading">
                <div><h3>إدارة العملاء</h3><p>ملفات العملاء وسجل طلباتهم المسجلة في متجرك</p></div>
                <button type="button" class="secondary-button" id="nexoraCustomersRefresh">تحديث البيانات</button>
            </div>
            <div class="stats-grid nexora-customer-stats">
                <article class="stat-card"><span>إجمالي العملاء</span><strong>${currentCustomers.length}</strong></article>
                <article class="stat-card"><span>إجمالي الطلبات</span><strong>${orderCount}</strong></article>
                <article class="stat-card"><span>عملاء متكررون</span><strong>${repeatCount}</strong></article>
                <article class="stat-card"><span>قيمة الطلبات غير الملغاة</span><strong class="nexora-customer-money">${money(sales)}</strong></article>
            </div>
            <div class="orders-panel nexora-customers-panel">
                <div class="orders-toolbar">
                    <input type="search" id="nexoraCustomerSearch" placeholder="ابحث باسم العميل أو الهاتف أو المحافظة...">
                    <span class="nexora-customer-count" id="nexoraCustomerCount">${currentCustomers.length} عميل</span>
                </div>
                <div class="orders-empty" id="nexoraCustomersEmpty" style="display:${currentCustomers.length ? "none" : "block"}">
                    <span>👥</span><h3>لا يوجد عملاء مسجلون حتى الآن</h3><p>سيظهر العملاء تلقائيًا عند تسجيل طلباتهم.</p>
                </div>
                <div class="orders-table-wrapper" id="nexoraCustomersTableWrap" style="display:${currentCustomers.length ? "block" : "none"}">
                    <table class="orders-table nexora-customers-table">
                        <thead><tr><th>اسم العميل</th><th>رقم الهاتف</th><th>المحافظة</th><th>عدد الطلبات</th><th>قيمة الطلبات غير الملغاة</th><th>آخر طلب</th><th>السجل</th></tr></thead>
                        <tbody id="nexoraCustomersTableBody"></tbody>
                    </table>
                </div>
            </div>`;
        renderRows(currentCustomers);

        const search = document.getElementById("nexoraCustomerSearch");
        if (search) search.addEventListener("input", function () {
            const q = this.value.trim().toLocaleLowerCase();
            renderRows(currentCustomers.filter(c =>
                [c.name,c.phone,c.governorate,c.area].join(" ").toLocaleLowerCase().includes(q)
            ));
        });
        const refresh = document.getElementById("nexoraCustomersRefresh");
        if (refresh) refresh.addEventListener("click", async function () {
            refresh.disabled = true;
            refresh.textContent = "جاري التحديث...";
            try {
                if (window.NEXORA_ORDERS && typeof window.NEXORA_ORDERS.refresh === "function") {
                    await window.NEXORA_ORDERS.refresh();
                }
                render();
            } finally {
                refresh.disabled = false;
                refresh.textContent = "تحديث البيانات";
            }
        });

        const body = document.getElementById("nexoraCustomersTableBody");
        if (body) body.addEventListener("click", function (event) {
            const button = event.target.closest("[data-customer-history]");
            if (!button) return;
            const index = Number(button.getAttribute("data-customer-history"));
            const customer = currentCustomers[index];
            if (!customer) return;
            const existing = body.querySelector('[data-history-row="' + index + '"]');
            if (existing) {
                existing.remove();
                button.textContent = "عرض السجل";
                return;
            }
            body.querySelectorAll("[data-history-row]").forEach(row => row.remove());
            body.querySelectorAll("[data-customer-history]").forEach(item => item.textContent = "عرض السجل");
            const row = document.createElement("tr");
            row.setAttribute("data-history-row", String(index));
            const history = customer.orders.slice().sort((a,b) =>
                new Date(b.createdAt || b.date || 0).getTime() - new Date(a.createdAt || a.date || 0).getTime()
            );
            const labels = {new:"جديد",processing:"قيد التنفيذ",completed:"مكتمل",cancelled:"ملغي"};
            row.innerHTML = `<td colspan="7"><div class="nexora-customer-history">
                <strong>سجل طلبات ${esc(customer.name)}</strong>
                <div class="orders-table-wrapper"><table class="orders-table">
                    <thead><tr><th>رقم الطلب</th><th>التاريخ</th><th>الحالة</th><th>الإجمالي</th></tr></thead>
                    <tbody>${history.map(order => `<tr><td>${esc(order.id || "—")}</td><td>${dateText(order.createdAt || order.date)}</td><td>${labels[order.status] || "غير محدد"}</td><td>${money(order.total)}</td></tr>`).join("")}</tbody>
                </table></div></div></td>`;
            button.closest("tr").after(row);
            button.textContent = "إخفاء السجل";
        });
    }
    function renderRows(customers) {
        const body = document.getElementById("nexoraCustomersTableBody");
        if (!body) return;
        const empty = document.getElementById("nexoraCustomersEmpty");
        const wrap = document.getElementById("nexoraCustomersTableWrap");
        const count = document.getElementById("nexoraCustomerCount");
        if (count) count.textContent = customers.length + " عميل";
        if (empty) empty.style.display = customers.length ? "none" : "block";
        if (wrap) wrap.style.display = customers.length ? "block" : "none";
        body.innerHTML = customers.map(customer => {
            const index = currentCustomers.indexOf(customer);
            return `<tr>
                <td>${esc(customer.name)}</td><td dir="ltr">${esc(customer.phone || "—")}</td>
                <td>${esc(customer.governorate || "—")}</td><td>${customer.orders.length}</td>
                <td>${money(customer.totalSpent)}</td><td>${dateText(customer.lastOrderAt)}</td>
                <td><button type="button" class="secondary-button nexora-history-button" data-customer-history="${index}">عرض السجل</button></td>
            </tr>`;
        }).join("");
    }
    window.NEXORA_CUSTOMERS = { render };
})();
