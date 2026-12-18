(function () {
    "use strict";
    if (window.NEXORA_REPORTS_LOADED) return;
    window.NEXORA_REPORTS_LOADED = true;

    let root = document.getElementById("nexoraReportsSection");
    let orders = [];
    let invoices = [];
    let expenses = [];
    let range = "30";

    function user() {
        return typeof getCurrentNexoraUser === "function" ? getCurrentNexoraUser() : null;
    }
    function db() {
        return typeof getFirestoreDb === "function" ? getFirestoreDb() : null;
    }
    function money(value) {
        return (Number(value) || 0).toLocaleString("ar-EG", { maximumFractionDigits: 2 }) + " ج.م";
    }
    function dateOf(item) {
        // Expense and invoice date fields represent the business date; createdAt is only the record timestamp.
        const raw = item && (item.date || item.createdAt || item.updatedAt);
        if (!raw) return null;
        const d = raw.toDate ? raw.toDate() : new Date(raw);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    function inRange(item) {
        if (range === "all") return true;
        const d = dateOf(item);
        if (!d) return false;
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - Number(range));
        cutoff.setHours(0, 0, 0, 0);
        return d >= cutoff;
    }
    function safe(value) {
        return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
            return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c];
        });
    }
    function collect() {
        const selectedOrders = orders.filter(inRange);
        const selectedInvoices = invoices.filter(inRange);
        const selectedExpenses = expenses.filter(inRange);
        const activeOrders = selectedOrders.filter(x => x.status !== "cancelled");
        const paidInvoices = selectedInvoices.filter(x => String(x.status || "").toLowerCase() === "paid");
        const revenue = paidInvoices.reduce((s, x) => s + (Number(x.total) || 0), 0);
        const expenseTotal = selectedExpenses.reduce((s, x) => s + (Number(x.amount) || 0), 0);
        let costOfGoods = 0;
        let costKnownItems = 0;
        let costUnknownItems = 0;
        const products = {};
        activeOrders.forEach(order => {
            const isPaidOrder = paidInvoices.some(invoice => String(invoice.orderId || "") === String(order.id || ""));
            // items contains the frozen costUnit snapshot for manual and AI-approved orders.
            const lines = Array.isArray(order.items) && order.items.length
                ? order.items
                : (Array.isArray(order.products) ? order.products : []);
            lines.forEach(line => {
                const name = String(line.name || line.productName || "").trim();
                const qty = Number(line.quantity) || 0;
                if (!name || qty <= 0) return;
                products[name] = (products[name] || 0) + qty;
                if (isPaidOrder) {
                    const rawCost = line.costUnit;
                    const parsedCost = rawCost === null || rawCost === undefined || String(rawCost).trim() === ""
                        ? NaN
                        : Number(rawCost);
                    if (Number.isFinite(parsedCost) && parsedCost >= 0) {
                        costOfGoods += qty * parsedCost;
                        costKnownItems += qty;
                    } else {
                        costUnknownItems += qty;
                    }
                }
            });
        });
        const topProducts = Object.entries(products).sort((a,b) => b[1] - a[1]).slice(0, 5);
        return {
            orders: selectedOrders.length,
            newOrders: selectedOrders.filter(x => x.status === "new").length,
            processing: selectedOrders.filter(x => x.status === "processing").length,
            completed: selectedOrders.filter(x => x.status === "completed").length,
            cancelled: selectedOrders.filter(x => x.status === "cancelled").length,
            paidInvoices: paidInvoices.length,
            revenue, expenseTotal, costOfGoods,
            estimatedProfit: revenue - expenseTotal - costOfGoods,
            costKnownItems, costUnknownItems,
            afterExpenses: revenue - expenseTotal,
            topProducts
        };
    }
    function draw() {
        if (!root) return;
        const d = collect();
        const max = Math.max(1, ...d.topProducts.map(x => x[1]));
        root.innerHTML =
            '<div class="section-heading"><div><h3>التقارير والتحليلات</h3><p>قراءة أداء متجرك من الطلبات والفواتير والمصروفات المسجلة</p></div><button type="button" class="secondary-button" id="nxReportsRefresh">تحديث البيانات</button></div>' +
            '<div class="orders-toolbar" style="margin-bottom:16px"><label for="nxReportsRange">الفترة الزمنية</label><select id="nxReportsRange"><option value="7">آخر 7 أيام</option><option value="30">آخر 30 يومًا</option><option value="90">آخر 90 يومًا</option><option value="all">كل الفترات</option></select></div>' +
            '<div class="orders-summary">' +
            '<article class="stat-card"><span>إجمالي الطلبات</span><strong>' + d.orders + '</strong><small>كل الحالات</small></article>' +
            '<article class="stat-card"><span>الفواتير المدفوعة</span><strong>' + d.paidInvoices + '</strong><small>حسب حالة الفاتورة</small></article>' +
            '<article class="stat-card"><span>الإيرادات المحصلة</span><strong>' + money(d.revenue) + '</strong><small>الفواتير المدفوعة فقط</small></article>' +
            '<article class="stat-card"><span>المصروفات المسجلة</span><strong>' + money(d.expenseTotal) + '</strong><small>من قسم الحسابات</small></article>' +
            '<article class="stat-card"><span>تكلفة البضاعة المباعة</span><strong>' + money(d.costOfGoods) + '</strong><small>من تكلفة الشراء المحفوظة داخل الطلبات المدفوعة</small></article>' +
            '<article class="stat-card"><span>وحدات بدون تكلفة شراء</span><strong>' + d.costUnknownItems + '</strong><small>لا تدخل في تكلفة البضاعة أو الربح التقديري</small></article>' +
            '<article class="stat-card"><span>الربح التقديري بعد التكلفة والمصروفات</span><strong>' + money(d.estimatedProfit) + '</strong><small>تقديري؛ راجع عدد الوحدات التي لا تتوفر لها تكلفة</small></article>' +
            '<article class="stat-card"><span>المتبقي بعد المصروفات فقط</span><strong>' + money(d.afterExpenses) + '</strong><small>الإيرادات المحصلة ناقص المصروفات المسجلة</small></article>' +
            '</div>' +
            '<div class="orders-panel" style="margin-top:18px"><h3 style="color:var(--gold)">حالة الطلبات</h3><div class="orders-summary">' +
            '<article class="stat-card"><span>جديدة</span><strong>' + d.newOrders + '</strong></article>' +
            '<article class="stat-card"><span>قيد التنفيذ</span><strong>' + d.processing + '</strong></article>' +
            '<article class="stat-card"><span>مكتملة</span><strong>' + d.completed + '</strong></article>' +
            '<article class="stat-card"><span>ملغاة</span><strong>' + d.cancelled + '</strong></article>' +
            '</div></div>' +
            '<div class="orders-panel" style="margin-top:18px"><h3 style="color:var(--gold)">أكثر المنتجات طلبًا</h3>' +
            (d.topProducts.length ? d.topProducts.map(x => '<div style="margin:14px 0"><div style="display:flex;justify-content:space-between;gap:10px"><strong>' + safe(x[0]) + '</strong><span>' + x[1] + ' قطعة</span></div><div style="height:9px;background:#17243a;border-radius:8px;overflow:hidden;margin-top:7px"><div style="height:100%;width:' + Math.round(x[1] / max * 100) + '%;background:var(--gold);border-radius:8px"></div></div></div>').join("") : '<p>لا توجد بيانات منتجات كافية خلال الفترة المختارة.</p>') +
            '</div><p style="color:var(--muted);font-size:12px;margin-top:12px">تنبيه: تكلفة البضاعة تُحسب للطلبات التي حُفظت معها تكلفة الوحدة. الطلبات القديمة أو المنتجات غير المسجل لها سعر شراء لا تدخل في هذا الحساب. الربح المعروض تقديري ولا يشمل الضرائب أو المرتجعات.</p>';
        const selector = root.querySelector("#nxReportsRange");
        selector.value = range;
        selector.addEventListener("change", function () { range = selector.value; draw(); });
        root.querySelector("#nxReportsRefresh").addEventListener("click", load);
    }
    async function load() {
        const current = user();
        const database = db();
        if (!current || !current.uid || !database) {
            if (root) root.innerHTML = '<p>سجّل الدخول وانتظر تحميل بيانات الحساب لعرض التقارير.</p>';
            return;
        }
        if (root) root.innerHTML = '<p>جاري تجميع بيانات التقارير...</p>';
        try {
            if (window.NEXORA_ORDERS && typeof window.NEXORA_ORDERS.refresh === "function") await window.NEXORA_ORDERS.refresh();
            if (window.NEXORA_INVOICES && typeof window.NEXORA_INVOICES.load === "function") await window.NEXORA_INVOICES.load();
            orders = window.NEXORA_ORDERS && typeof window.NEXORA_ORDERS.getAll === "function" ? window.NEXORA_ORDERS.getAll().filter(x => x.userId === current.uid) : [];
            invoices = window.NEXORA_INVOICES && typeof window.NEXORA_INVOICES.getAll === "function" ? window.NEXORA_INVOICES.getAll().filter(x => x.userId === current.uid) : [];
            const snapshot = await database.collection("expenses").where("userId", "==", current.uid).get();
            expenses = snapshot.docs.map(doc => Object.assign({ id: doc.id }, doc.data())).filter(x => x.userId === current.uid);
            if (!user() || user().uid !== current.uid) return;
            draw();
        } catch (error) {
            console.error("NEXORA Reports load:", error);
            if (root) root.innerHTML = '<p>تعذر تحميل بعض بيانات التقارير. حدّث الصفحة أو حاول مرة أخرى.</p>';
        }
    }
    function open() {
        document.querySelectorAll(".home-section,.orders-section,.page-section").forEach(x => x.classList.remove("active"));
        let section = document.getElementById("reports");
        if (!section) {
            section = document.createElement("section");
            section.id = "reports";
            section.className = "page-section";
            root = document.createElement("div");
            root.id = "nexoraReportsSection";
            section.appendChild(root);
            const main = document.querySelector(".main-content");
            if (!main) return;
            main.appendChild(section);
        } else {
            root = document.getElementById("nexoraReportsSection");
            if (!root) { root = document.createElement("div"); root.id = "nexoraReportsSection"; section.appendChild(root); }
        }
        section.classList.add("active");
        document.querySelectorAll(".sidebar-link").forEach(x => x.classList.toggle("active", x.getAttribute("href") === "#reports"));
        const sidebar = document.getElementById("sidebar");
        if (sidebar) sidebar.classList.remove("open");
        load();
    }
    window.NEXORA_REPORTS = { open, render: load, refresh: load };
})();