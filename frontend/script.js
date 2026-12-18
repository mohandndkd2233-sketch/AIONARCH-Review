
/* =====================================
   NEXORA AI
   MAIN ENGINE
   NX-AI-005
===================================== */

// =====================================
// 1. ELEMENTS
// =====================================

const menuButton = document.getElementById("menuButton");
const sidebar = document.getElementById("sidebar");

const sidebarLinks = document.querySelectorAll(".sidebar-link");
const moduleCards = document.querySelectorAll(".module-card[data-nav]");

const homeSection = document.getElementById("home");
const ordersSection = document.getElementById("orders");


// =====================================
// 2. PAGE NAVIGATION
// =====================================




function showPage(pageName) {

    const customersSection = document.getElementById("customers");
    const invoicesSection = document.getElementById("invoices");
    const customerLinksSection = document.getElementById("customer-links");
    const productsSection = document.getElementById("products");
    const supportSection = document.getElementById("support");
    const reportsSection = document.getElementById("reports");
    const settingsSection = document.getElementById("settings");

    document.querySelectorAll(".page-section").forEach(function (section) {
        section.classList.remove("active");
    });

    if (homeSection) {
        homeSection.classList.remove("active");
    }

    if (ordersSection) {
        ordersSection.classList.remove("active");
    }if (customersSection) {
        customersSection.classList.remove("active");
    }

    if (invoicesSection) {
        invoicesSection.classList.remove("active");
    }

    if (customerLinksSection) {
        customerLinksSection.classList.remove("active");
    }

    if (productsSection) {
        productsSection.classList.remove("active");
    }

    if (supportSection) {
        supportSection.classList.remove("active");
    }

    if (reportsSection) {
        reportsSection.classList.remove("active");
    }
    if (settingsSection) settingsSection.classList.remove("active");

    if (pageName === "orders" && ordersSection) {

        ordersSection.classList.add("active");} else if (pageName === "support" && supportSection) {

        supportSection.classList.add("active");

    } else if (pageName === "settings" && settingsSection) {
        settingsSection.classList.add("active");
        if (window.NexoraSettings && typeof window.NexoraSettings.load === "function") window.NexoraSettings.load();

    } else if (pageName === "finance") {
        if (window.NEXORA_FINANCE && typeof window.NEXORA_FINANCE.open === "function") window.NEXORA_FINANCE.open();
        else if (homeSection) homeSection.classList.add("active");

    } else if (pageName === "reports" && reportsSection) {

        reportsSection.classList.add("active");
        if (window.NEXORA_REPORTS && typeof window.NEXORA_REPORTS.render === "function") {
            window.NEXORA_REPORTS.render();
        }

    } else if (pageName === "customers" && customersSection) {

        customersSection.classList.add("active");
        if (window.NEXORA_CUSTOMERS && typeof window.NEXORA_CUSTOMERS.render === "function") {
            window.NEXORA_CUSTOMERS.render();
        }

    } else if (pageName === "invoices" && invoicesSection) {

        invoicesSection.classList.add("active");

        if (
            window.NEXORA_INVOICES &&
            typeof window.NEXORA_INVOICES.render === "function"
        ) {
            window.NEXORA_INVOICES.render();
        }

    } else if (pageName === "customer-links" && customerLinksSection) {

        customerLinksSection.classList.add("active");

        if (
            window.NEXORA_CUSTOMER_LINKS &&
            typeof window.NEXORA_CUSTOMER_LINKS.render === "function"
        ) {
            window.NEXORA_CUSTOMER_LINKS.render();
        }

    } else if (pageName === "products" && productsSection) {

        productsSection.classList.add("active");

        if (
            window.NEXORA_PRODUCTS &&
            typeof window.NEXORA_PRODUCTS.render === "function"
        ) {
            window.NEXORA_PRODUCTS.render();
        }

    } else if (homeSection) {

        homeSection.classList.add("active");
    }

    sidebarLinks.forEach(function (link) {

        link.classList.remove("active");

        const linkPage = link.getAttribute("data-page");
        const target = link.getAttribute("href");
        const labelText = link.textContent || "";

        if (
            pageName === "orders" &&
            (linkPage === "orders" || target === "#orders")
        ) {
            link.classList.add("active");
        }if (pageName === "support" && (linkPage === "support" || target === "#support")) {
            link.classList.add("active");
        }

        if (pageName === "settings" && (linkPage === "settings" || target === "#settings")) link.classList.add("active");

        if (pageName === "reports" && (linkPage === "reports" || target === "#reports")) {
            link.classList.add("active");
        }

        if (
            pageName === "customers" &&
            (linkPage === "customers" || target === "#customers")
        ) {
            link.classList.add("active");
        }

        if (
            pageName === "invoices" &&
            (linkPage === "invoices" || target === "#invoices")
        ) {
            link.classList.add("active");
        }

        if (
            pageName === "customer-links" &&
            (linkPage === "customer-links" || target === "#customer-links")
        ) {
            link.classList.add("active");
        }

        if (
            pageName === "products" &&
            (linkPage === "products" || target === "#products")
        ) {
            link.classList.add("active");
        }

        if (
            pageName === "home" &&
            (
                linkPage === "home" ||
                target === "#home" ||
                labelText.includes("الرئيسية")
            )
        ) {
            link.classList.add("active");
        }

    });
}

// Restore supported deep links from the account page and browser navigation.
function getInitialNexoraPage() {
    const raw = String(window.location.hash || "").replace(/^#/, "").trim();
    const aliases = { dashboard: "home", inventory: "products", shipping: "orders", accounts: "finance" };
    const page = aliases[raw] || raw;
    const allowed = ["home", "orders", "products", "customers", "customer-links", "finance", "invoices", "reports", "support", "settings"];
    return allowed.includes(page) ? page : "home";
}
showPage(getInitialNexoraPage());
window.addEventListener("hashchange", function () {
    showPage(getInitialNexoraPage());
});
document.addEventListener("DOMContentLoaded", function () {
    showPage(getInitialNexoraPage());
});


// =====================================
// 3. SIDEBAR BUTTON
// =====================================

if (menuButton && sidebar) {

    menuButton.addEventListener("click", function (event) {

        event.stopPropagation();
        sidebar.classList.toggle("open");

    });

    document.addEventListener("click", function (event) {

        if (
            sidebar.classList.contains("open") &&
            !sidebar.contains(event.target) &&
            event.target !== menuButton
        ) {
            sidebar.classList.remove("open");
        }

    });

}


// =====================================
// 4. SIDEBAR & MODULE NAVIGATION
// =====================================

sidebarLinks.forEach(function (link) {

    link.addEventListener("click", function (event) {

        event.preventDefault();

        const linkPage = this.getAttribute("data-page");
        const target = this.getAttribute("href");
        const labelText = this.textContent || "";

        if (linkPage === "account" || target === "account.html") {
            window.location.href = "account.html";
            return;
        }

        if (linkPage === "customers" || target === "#customers") {
            showPage("customers");
            if (sidebar) sidebar.classList.remove("open");
            return;
        }

        if (linkPage === "orders" || target === "#orders") {
            showPage("orders");
            return;
        }if (linkPage === "support" || target === "#support") {
            showPage("support");
            if (sidebar) sidebar.classList.remove("open");
            return;
        }

        if (linkPage === "settings" || target === "#settings") {
            showPage("settings");
            if (sidebar) sidebar.classList.remove("open");
            return;
        }

        if (linkPage === "reports" || target === "#reports") {
            showPage("reports");
            if (sidebar) sidebar.classList.remove("open");
            return;
        }

        if (
            linkPage === "home" ||
            target === "#home" ||
            labelText.includes("الرئيسية")
        ) {
            showPage("home");
            return;
        }
        if (linkPage === "invoices" || target === "#invoices") {
    showPage("invoices");
    return;
}
if (
    linkPage === "customer-links" ||
    target === "#customer-links"
) {
    showPage("customer-links");
    if (sidebar) {
        sidebar.classList.remove("open");
    }
    return;
}
if (
    linkPage === "products" ||
    target === "#products"
) {
    showPage("products");

    if (sidebar) {
        sidebar.classList.remove("open");
    }

    return;
}

        if (linkPage === "finance" || target === "#finance") {
            if (window.NEXORA_FINANCE && typeof window.NEXORA_FINANCE.open === "function") {
                window.NEXORA_FINANCE.open();
            } else {
                alert("قسم الحسابات لم يتم تحميله. حدّث الصفحة وحاول مرة أخرى.");
            }
            return;
        }

        if (sidebar) {
            sidebar.classList.remove("open");
        }

        alert("هذا القسم قيد التنفيذ ضمن مراحل NEXORA AI القادمة.");

    });

});

moduleCards.forEach(function (card) {

    card.addEventListener("click", function () {

        const navTarget = this.getAttribute("data-nav");

        if (navTarget === "orders") {
            showPage("orders");} else if (navTarget === "customers") {
            showPage("customers");
        } else if (navTarget === "products") {
            showPage("products");
        } else if (navTarget === "invoices") {
            showPage("invoices");
        } else if (navTarget === "settings") {
            showPage("settings");
        } else if (navTarget === "reports") {
            showPage("reports");
        } else if (navTarget === "customer-links") {
            showPage("customer-links");
        } else if (navTarget === "support") {
            showPage("support");
        } else if (navTarget === "finance") {
            if (window.NEXORA_FINANCE && typeof window.NEXORA_FINANCE.open === "function") {
                window.NEXORA_FINANCE.open();
            }
        }

    });

});


// =====================================
// 5. ORDERS STORAGE (LOCAL + FIRESTORE)
// NX-AI-ORDERS-SECURE-001
// =====================================

const orderStoragePrefix = "NEXORA_AI_ORDERS_V2_";
const orderDeletePrefix = "NEXORA_AI_ORDER_DELETES_V1_";
const ORDERS_COLLECTION = "orders";

let nexoraOrders = [];
let activeOrdersUserId = null;
let pendingOrderDeletes = [];

function getOrderStorageKey(userId) {
    if (!userId) return null;
    return orderStoragePrefix + encodeURIComponent(userId);
}

function getOrderDeleteKey(userId) {
    if (!userId) return null;
    return orderDeletePrefix + encodeURIComponent(userId);
}

function loadOrdersFromLocal(userId) {
    const key = getOrderStorageKey(userId);
    if (!key) return [];

    try {
        const savedOrders = localStorage.getItem(key);
        const parsedOrders = savedOrders ? JSON.parse(savedOrders) : [];

        if (!Array.isArray(parsedOrders)) return [];

        return parsedOrders.filter(function (order) {
            return order &&
                order.id &&
                order.userId === userId;
        });
    } catch (error) {
        console.error("NEXORA AI local orders loading error:", error);
        return [];
    }
}

function loadPendingOrderDeletes(userId) {
    const key = getOrderDeleteKey(userId);
    if (!key) return [];

    try {
        const saved = localStorage.getItem(key);
        const parsed = saved ? JSON.parse(saved) : [];
        return Array.isArray(parsed)
            ? parsed.filter(id => typeof id === "string" && id)
            : [];
    } catch (error) {
        console.error("NEXORA AI pending deletes loading error:", error);
        return [];
    }
}

function savePendingOrderDeletes() {
    const key = getOrderDeleteKey(activeOrdersUserId);
    if (!key) return false;

    try {
        localStorage.setItem(key, JSON.stringify(pendingOrderDeletes));
        return true;
    } catch (error) {
        console.error("NEXORA AI pending deletes save error:", error);
        return false;
    }
}

function getFirestoreDb() {
    if (window.nexoraDb) {
        return window.nexoraDb;
    }

    if (
        typeof firebase !== "undefined" &&
        firebase.apps &&
        firebase.apps.length
    ) {
        window.nexoraDb = firebase.firestore();
        return window.nexoraDb;
    }

    return null;
}

function getCurrentNexoraUser() {
    return window.nexoraAuth && window.nexoraAuth.currentUser
        ? window.nexoraAuth.currentUser
        : null;
}

function getOrderTimestamp(order) {
    const value = order && (order.updatedAt || order.createdAt);
    const timestamp = value ? Date.parse(value) : 0;
    return Number.isFinite(timestamp) ? timestamp : 0;
}

function mergeOrdersList(cloudOrders) {
    const map = new Map();

    (Array.isArray(cloudOrders) ? cloudOrders : []).forEach(function (order) {
        if (
            order &&
            order.id &&
            activeOrdersUserId &&
            order.userId === activeOrdersUserId
        ) {
            map.set(order.id, order);
        }
    });

    nexoraOrders.forEach(function (localOrder) {
        if (
            !localOrder ||
            !localOrder.id ||
            localOrder.userId !== activeOrdersUserId ||
            pendingOrderDeletes.includes(localOrder.id)
        ) {
            return;
        }

        const cloudOrder = map.get(localOrder.id);

        if (
            !cloudOrder ||
            getOrderTimestamp(localOrder) > getOrderTimestamp(cloudOrder)
        ) {
            map.set(localOrder.id, localOrder);
        }
    });

    return Array.from(map.values()).sort(function (a, b) {
        return getOrderTimestamp(b) - getOrderTimestamp(a);
    });
}

async function saveOrderToCloud(orderObj) {
    const user = getCurrentNexoraUser();
    const db = getFirestoreDb();

    if (!user || !db || user.uid !== activeOrdersUserId) {
        return { synced: false, reason: "auth_or_db_not_ready" };
    }

    if (!orderObj || !orderObj.id || orderObj.userId !== user.uid) {
        return { synced: false, reason: "owner_mismatch" };
    }

    try {
        await db.collection(ORDERS_COLLECTION)
            .doc(orderObj.id)
            .set(orderObj);

        return { synced: true };
    } catch (error) {
        console.error("Firestore save error:", error);
        return {
            synced: false,
            reason: error.message || "write_failed"
        };
    }
}

async function deleteOrderFromCloud(orderId) {
    const user = getCurrentNexoraUser();
    const db = getFirestoreDb();

    if (!user || !db || user.uid !== activeOrdersUserId || !orderId) {
        return false;
    }

    try {
        await db.collection(ORDERS_COLLECTION).doc(orderId).delete();
        return true;
    } catch (error) {
        console.warn("Firestore delete error:", error);
        return false;
    }
}

async function loadNexoraOrdersFromCloud() {
    const user = getCurrentNexoraUser();
    const db = getFirestoreDb();

    if (!user || !db) {
        return false;
    }

    // قد يطلب المساعد تحديث الطلبات قبل اكتمال مستمع تسجيل الدخول
    // جهّز مساحة المستخدم الحالي بأمان قبل بدء المزامنة السحابية.
    if (activeOrdersUserId !== user.uid) {
        activeOrdersUserId = user.uid;
        nexoraOrders = loadOrdersFromLocal(user.uid);
        pendingOrderDeletes = loadPendingOrderDeletes(user.uid);
        renderNexoraOrders();
    }

    const userId = user.uid;

    try {
        // تنفيذ عمليات الحذف المؤجلة أولاً
        const deletesToProcess = pendingOrderDeletes.slice();

        for (const orderId of deletesToProcess) {
            const deleted = await deleteOrderFromCloud(orderId);

            if (deleted) {
                pendingOrderDeletes = pendingOrderDeletes.filter(
                    id => id !== orderId
                );
                savePendingOrderDeletes();
            }
        }

        // الاستعلام مقيد بمعرف المستخدم، ومتوافق مع قواعد Firestore
        const snapshot = await db.collection(ORDERS_COLLECTION)
            .where("userId", "==", userId)
            .get();

        if (getCurrentNexoraUser()?.uid !== userId) {
            return false;
        }

        const cloudOrders = [];

        snapshot.forEach(function (doc) {
            const data = doc.data() || {};

            if (data.userId === userId) {
                cloudOrders.push({
                    ...data,
                    id: data.id || doc.id
                });
            }
        });

        nexoraOrders = mergeOrdersList(cloudOrders);
        saveNexoraOrders();

        // رفع الطلبات المحلية الأحدث أو غير الموجودة في السحابة
        const cloudMap = new Map(
            cloudOrders.map(order => [order.id, order])
        );

        for (const localOrder of nexoraOrders) {
            if (getCurrentNexoraUser()?.uid !== userId) {
                return false;
            }

            const cloudOrder = cloudMap.get(localOrder.id);

            if (
                !cloudOrder ||
                getOrderTimestamp(localOrder) > getOrderTimestamp(cloudOrder)
            ) {
                await saveOrderToCloud(localOrder);
            }
        }

        renderNexoraOrders();
        return true;
    } catch (error) {
        console.warn(
            "Firestore read/sync fallback to local cache:",
            error
        );
        return false;
    }
}


// =====================================
// 6. SAVE ORDERS (USER-SCOPED LOCAL CACHE)
// =====================================

function saveNexoraOrders() {
    const key = getOrderStorageKey(activeOrdersUserId);

    if (!key || !activeOrdersUserId) {
        return false;
    }

    try {
        localStorage.setItem(key, JSON.stringify(nexoraOrders));
        return true;
    } catch (error) {
        console.error("NEXORA AI local orders save error:", error);
        return false;
    }
}


// =====================================
// AUTHENTICATION -> ORDERS
// =====================================

window.handleNexoraAuthState = async function (user) {
    if (!user) {
        activeOrdersUserId = null;
        nexoraOrders = [];
        pendingOrderDeletes = [];
        renderNexoraOrders();
        return;
    }

    activeOrdersUserId = user.uid;
    nexoraOrders = loadOrdersFromLocal(user.uid);
    pendingOrderDeletes = loadPendingOrderDeletes(user.uid);
    renderNexoraOrders();
    await loadNexoraOrdersFromCloud();
};

window.NEXORA_ORDERS = {
    getAll: function () { return nexoraOrders.slice(); },
    refresh: loadNexoraOrdersFromCloud
};

// أول عرض آمن: لا يتم تحميل أي بيانات قبل معرفة المستخدم
renderNexoraOrders();

// =====================================
// 7. TEXT PROTECTION
// =====================================

function escapeOrderText(value) {

    return String(value ?? "").replace(/[&<>"']/g, function (char) {

        return {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        }[char];

    });

}


// =====================================
// 8. STATUS LABELS & ACTIONS
// =====================================

function getOrderStatusLabel(status) {
    const labels = {
        new: "جديد",
        processing: "قيد التنفيذ",
        completed: "مكتمل",
        cancelled: "ملغي"
    };

    return labels[status] || "غير محدد";
}


async function updateOrderStatus(orderId, newStatus) {

    const validStatuses = ["new", "processing", "completed", "cancelled"];
    const user = getCurrentNexoraUser();

    if (
        !user ||
        user.uid !== activeOrdersUserId ||
        !validStatuses.includes(newStatus)
    ) {
        return;
    }

    const targetOrder = nexoraOrders.find(function (order) {
        return String(order.id) === String(orderId) &&
            order.userId === user.uid;
    });

    if (!targetOrder) return;

    const previousStatus = targetOrder.status;
    const previousUpdatedAt = targetOrder.updatedAt;

    targetOrder.status = newStatus;
    targetOrder.updatedAt = new Date().toISOString();

    if (!saveNexoraOrders()) {

        targetOrder.status = previousStatus;
        targetOrder.updatedAt = previousUpdatedAt;

        alert("تعذر حفظ التغيير على هذا الجهاز.");

        renderNexoraOrders();
        return;
    }

    renderNexoraOrders();

    const cloudResult = await saveOrderToCloud(targetOrder);

    if (!cloudResult.synced) {
        console.warn(
            "Order status saved locally; cloud sync is pending:",
            cloudResult.reason
        );
    }

}


async function deleteNexoraOrder(orderId) {
    const user = getCurrentNexoraUser();

    if (!user || user.uid !== activeOrdersUserId) {
        alert("يجب تسجيل الدخول أولاً.");
        return;
    }

    const targetOrder = nexoraOrders.find(function (order) {
        return order.id === orderId && order.userId === user.uid;
    });

    if (!targetOrder) {
        alert("الطلب غير موجود في حسابك.");
        return;
    }

    const confirmed = confirm("هل أنت متأكد من حذف هذا الطلب؟");
    if (!confirmed) return;

    nexoraOrders = nexoraOrders.filter(function (order) {
        return order.id !== orderId;
    });

    if (!pendingOrderDeletes.includes(orderId)) {
        pendingOrderDeletes.push(orderId);
    }

    const localSaved = saveNexoraOrders() && savePendingOrderDeletes();

    if (!localSaved) {
        nexoraOrders.unshift(targetOrder);
        pendingOrderDeletes = pendingOrderDeletes.filter(
            id => id !== orderId
        );
        saveNexoraOrders();
        savePendingOrderDeletes();
        renderNexoraOrders();
        alert("تعذر حفظ عملية الحذف على هذا الجهاز.");
        return;
    }

    renderNexoraOrders();

    const cloudDeleted = await deleteOrderFromCloud(orderId);

    if (cloudDeleted) {
        pendingOrderDeletes = pendingOrderDeletes.filter(
            id => id !== orderId
        );
        savePendingOrderDeletes();
    } else {
        alert(
            "تم حذف الطلب من هذا الجهاز. ستتم مزامنة الحذف مع السحابة عند توفر الاتصال."
        );
    }
}


window.updateOrderStatus = updateOrderStatus;
window.deleteNexoraOrder = deleteNexoraOrder;
async function removeDeletedOrderFromLocal(orderId, expectedUid) {
    const user = getCurrentNexoraUser();
    const id = String(orderId || "");
    if (!user || user.uid !== expectedUid || user.uid !== activeOrdersUserId || !id) {
        return { ok: false, reason: "account_or_order_mismatch" };
    }
    const previousOrders = nexoraOrders;
    nexoraOrders = nexoraOrders.filter(order =>
        !(String(order.id) === id && order.userId === user.uid)
    );
    if (!saveNexoraOrders()) {
        nexoraOrders = previousOrders;
        renderNexoraOrders();
        return { ok: false, reason: "local_cache_write_failed" };
    }
    pendingOrderDeletes = pendingOrderDeletes.filter(value => String(value) !== id);
    savePendingOrderDeletes();
    renderNexoraOrders();
    if (window.NEXORA_CUSTOMERS?.render) window.NEXORA_CUSTOMERS.render();
    const refreshed = await loadNexoraOrdersFromCloud();
    if (getCurrentNexoraUser()?.uid !== expectedUid) {
        return { ok: false, reason: "account_changed_during_refresh" };
    }
    if (nexoraOrders.some(order => String(order.id) === id && order.userId === expectedUid)) {
        return { ok: false, reason: "deleted_order_reappeared_after_refresh" };
    }
    if (window.NEXORA_CUSTOMERS?.render) window.NEXORA_CUSTOMERS.render();
    return { ok: true, refreshed };
}

window.NEXORA_ORDERS = {
    getAll: function () { return nexoraOrders.slice(); },
    refresh: loadNexoraOrdersFromCloud,
    removeDeletedOrderFromLocal
};


// =====================================
// 9. RENDER ORDERS & HOME STATS
// =====================================

function renderNexoraOrders() {

    const tableBody = document.getElementById("ordersTableBody");
    const emptyMessage = document.getElementById("ordersEmpty");

    const totalOrders = document.getElementById("totalOrders");
    const newOrders = document.getElementById("newOrders");
    const processingOrders = document.getElementById("processingOrders");
    const completedOrders = document.getElementById("completedOrders");

    const homeTotalOrders = document.getElementById("homeTotalOrders");
    const homeTotalSales = document.getElementById("homeTotalSales");
    const homeTotalCustomers = document.getElementById("homeTotalCustomers");

    if (!tableBody) return;

    const searchInput = document.getElementById("orderSearch");
    const statusFilter = document.getElementById("orderStatusFilter");

    const searchValue = searchInput
        ? searchInput.value.trim().toLowerCase()
        : "";

    const selectedStatus = statusFilter
        ? statusFilter.value
        : "all";

    const filteredOrders = nexoraOrders.filter(function (order) {

        if (!activeOrdersUserId || order.userId !== activeOrdersUserId) {
            return false;
        }

        const searchableText = [
            order.id,
            order.customerName,
            order.phone,
            order.governorate
        ].join(" ").toLowerCase();

        const matchesSearch = searchableText.includes(searchValue);

        const matchesStatus =
            selectedStatus === "all" ||
            order.status === selectedStatus;

        return matchesSearch && matchesStatus;

    });


    // عرض الطلبات

    tableBody.innerHTML = filteredOrders.map(function (order) {

        const safeId = escapeOrderText(order.id);

        return `
            <tr>
                <td>${safeId}</td>
                <td>${escapeOrderText(order.customerName)}</td>
                <td>${escapeOrderText(order.governorate)}</td>
                <td>${Number(order.total).toFixed(2)} ج.م</td>
                <td>
                    <select onchange="updateOrderStatus('${safeId}', this.value)" aria-label="حالة الطلب">
                        <option value="new" ${order.status === "new" ? "selected" : ""}>جديد</option>
                        <option value="processing" ${order.status === "processing" ? "selected" : ""}>قيد التنفيذ</option>
                        <option value="completed" ${order.status === "completed" ? "selected" : ""}>مكتمل</option>
                        <option value="cancelled" ${order.status === "cancelled" ? "selected" : ""}>ملغي</option>
                    </select>
                    <div class="nexora-order-actions">
                        <button type="button" class="nexora-view-product-btn" data-order-action="view" data-order-id="${safeId}">عرض المنتج</button>
                        <button type="button" class="nexora-edit-order-btn" data-order-action="edit" data-order-id="${safeId}">تعديل</button>
                        <button type="button" onclick="deleteNexoraOrder('${safeId}')" title="حذف الطلب" aria-label="حذف الطلب">🗑️</button>
                    </div>
                </td>
            </tr>
        `;

    }).join("");


    // رسالة عدم وجود طلبات

    if (emptyMessage) {

        emptyMessage.style.display =
            filteredOrders.length === 0 ? "block" : "none";

        const title = emptyMessage.querySelector("h3");
        const description = emptyMessage.querySelector("p");

        if (nexoraOrders.length > 0 && filteredOrders.length === 0) {

            if (title) {
                title.textContent = "لا توجد نتائج مطابقة";
            }

            if (description) {
                description.textContent = "جرّب تغيير البحث أو الفلتر";
            }

        } else if (nexoraOrders.length === 0) {

            if (title) {
                title.textContent = "لا توجد طلبات حتى الآن";
            }

            if (description) {
                description.textContent = "ابدأ بإضافة أول طلب إلى متجرك";
            }

        }

    }


    // تحديث إحصائيات الطلبات

    if (totalOrders) {
        totalOrders.textContent = nexoraOrders.length;
    }

    if (newOrders) {
        newOrders.textContent =
            nexoraOrders.filter(function (order) {
                return order.status === "new";
            }).length;
    }

    if (processingOrders) {
        processingOrders.textContent =
            nexoraOrders.filter(function (order) {
                return order.status === "processing";
            }).length;
    }

    if (completedOrders) {
        completedOrders.textContent =
            nexoraOrders.filter(function (order) {
                return order.status === "completed";
            }).length;
    }


    // تحديث إحصائيات الرئيسية

    if (homeTotalOrders) {
        homeTotalOrders.textContent = nexoraOrders.length;
    }

    if (homeTotalSales) {
        const totalSalesSum = nexoraOrders.reduce(function (sum, order) {
            if (order.status === "cancelled") return sum;
            return sum + (Number(order.total) || 0);
        }, 0);
        homeTotalSales.textContent = totalSalesSum.toFixed(2) + " ج.م";
    }

    if (homeTotalCustomers) {
        const uniqueCustomers = new Set(
            nexoraOrders
                .map(function (order) {
                    return (order.phone || order.customerName || "").trim();
                })
                .filter(Boolean)
        );
        homeTotalCustomers.textContent = uniqueCustomers.size;
    }

}

// =====================================
// 9-A. ORDER VIEW + MULTI-PRODUCT EDIT
// NX-AI-ORDERS-UI-002
// =====================================

let nexoraEditingOrderId = null;

function ensureOrderActionModals() {
    if (document.getElementById("nexoraOrderActionModals")) return;

    const style = document.createElement("style");
    style.id = "nexoraOrderActionStyles";
    style.textContent = `
        .nexora-order-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:7px}
        .nexora-order-actions button,.nexora-action-modal button{
            min-height:40px;border:1px solid #354965;border-radius:10px;padding:8px 12px;
            background:#182840;color:#e6edf7;font:700 13px/1.35 Tahoma,Arial,sans-serif;cursor:pointer;
            transition:background-color .18s ease,border-color .18s ease,color .18s ease
        }
        .nexora-order-actions button:hover,.nexora-action-modal button:hover{
            background:#223752;border-color:#58718f;color:#fff
        }
        .nexora-action-modal{
            position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.8);
            display:flex;align-items:center;justify-content:center;padding:12px
        }
        .nexora-action-modal[hidden]{display:none}
        .nexora-action-modal-card{
            width:min(100%,600px);max-height:92vh;overflow:auto;
            background:#0b1425;border:1px solid #9b742b;border-radius:16px;
            padding:18px;color:#f5f5f5
        }
        .nexora-action-modal-card h3{color:#e9ae36;margin:0 0 16px}
        .nexora-action-modal label{
            display:flex;flex-direction:column;gap:6px;color:#d8deea;font-size:14px
        }
        .nexora-action-modal input,.nexora-action-modal textarea{
            width:100%;min-height:42px;box-sizing:border-box;background:#0b1628;
            border:1px solid #30415b;border-radius:10px;padding:10px 12px;
            color:#f4f7fc;font:14px/1.5 Tahoma,Arial,sans-serif;outline:none
        }
        .nexora-action-modal input:focus,.nexora-action-modal textarea:focus{
            border-color:#39b8aa;box-shadow:0 0 0 3px rgba(57,184,170,.11)
        }
        .nexora-edit-grid{
            display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px
        }
        .nexora-wide{grid-column:1/-1}
        .nexora-edit-product{
            background:#111e33;border:1px solid #344158;border-radius:10px;
            padding:12px;margin:10px 0
        }
        .nexora-edit-product-head{
            display:flex;justify-content:space-between;align-items:center;
            gap:8px;margin-bottom:10px;color:#e9ae36
        }
        .nexora-edit-product-fields{
            display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px
        }
        .nexora-edit-product .nexora-remove-product{
            min-height:36px;border:1px solid rgba(217,107,112,.55);border-radius:9px;
            background:rgba(217,107,112,.13);color:#ffb9bd;padding:6px 10px
        }
        .nexora-edit-total{
            padding:12px;background:#111e33;border:1px solid #9b742b;
            border-radius:9px;margin-top:12px;line-height:2
        }
        .nexora-modal-buttons{
            display:flex;gap:9px;flex-wrap:wrap;margin-top:15px
        }
        .nexora-modal-primary{
            border:1px solid #2bb6a4!important;
            background:linear-gradient(135deg,#38c9b5,#239b91)!important;
            color:#06221f!important;font-weight:700
        }
        .nexora-order-product-line{
            padding:11px;background:#111e33;border:1px solid #293a55;
            border-radius:9px;margin:8px 0;line-height:1.8
        }
        @media(max-width:480px){
            .nexora-edit-grid,.nexora-edit-product-fields{grid-template-columns:1fr}
            .nexora-wide{grid-column:auto}
        }
    `;
    document.head.appendChild(style);

    const wrapper = document.createElement("div");
    wrapper.id = "nexoraOrderActionModals";

    wrapper.innerHTML = `
        <div class="nexora-action-modal" id="nexoraViewProductModal" hidden>
            <section class="nexora-action-modal-card" dir="rtl">
                <h3>تفاصيل الطلب والمنتجات</h3>
                <div id="nexoraViewProductContent"></div>
                <div class="nexora-modal-buttons">
                    <button type="button" data-close-order-modal>إغلاق</button>
                </div>
            </section>
        </div>

        <div class="nexora-action-modal" id="nexoraEditOrderModal" hidden>
            <section class="nexora-action-modal-card" dir="rtl">
                <h3>تعديل الطلب</h3>

                <form id="nexoraEditOrderForm">
                    <div class="nexora-edit-grid">
                        <label>اسم العميل
                            <input id="nexoraEditCustomer" required>
                        </label>

                        <label>رقم الهاتف
                            <input id="nexoraEditPhone" required>
                        </label>

                        <label>المحافظة
                            <input id="nexoraEditGovernorate" required>
                        </label>

                        <label>العنوان
                            <input id="nexoraEditAddress" required>
                        </label>

                        <label class="nexora-wide">ملاحظات
                            <textarea id="nexoraEditNote"></textarea>
                        </label>
                    </div>

                    <hr>

                    <h3>منتجات الطلب</h3>

                    <div id="nexoraEditProducts"></div>

                    <button type="button" id="nexoraAddEditProduct">
                        + إضافة منتج
                    </button>

                    <div class="nexora-edit-total" id="nexoraEditTotal">
                        إجمالي المنتجات: 0 ج.م
                        <br>
                        الشحن: 0 ج.م
                        <br>
                        الإجمالي النهائي: 0 ج.م
                    </div>

                    <label style="margin-top:12px">الشحن
                        <input id="nexoraEditShipping"
                               type="number" min="0" step="0.01" required>
                    </label>

                    <div class="nexora-modal-buttons">
                        <button type="submit" class="nexora-modal-primary">
                            حفظ التعديلات
                        </button>
                        <button type="button" data-close-order-modal>
                            إلغاء
                        </button>
                    </div>
                </form>
            </section>
        </div>
    `;

    document.body.appendChild(wrapper);
}


// =====================================
// 9-B. CLOSE MODALS
// =====================================

function closeNexoraOrderModal() {
    const viewModal = document.getElementById("nexoraViewProductModal");
    const editModal = document.getElementById("nexoraEditOrderModal");

    if (viewModal) viewModal.hidden = true;
    if (editModal) editModal.hidden = true;

    nexoraEditingOrderId = null;
}


// =====================================
// 9-C. GET ORDER PRODUCTS
// =====================================

function getNexoraOrderProducts(order) {

    if (Array.isArray(order.items) && order.items.length) {
        return order.items.map(function (item) {
            return {
                name: item.name || "",
                variant: item.variant || "",
                color: item.color || "",
                size: item.size || "",
                quantity: Number(item.quantity) || 1,
                price: Number(item.unitPrice ?? item.price) || 0
            };
        });
    }

    return [{
        name: order.product || "",
        variant: "",
        quantity: Number(order.quantity) || 1,
        price: Number(order.price) || 0
    }];
}


// =====================================
// 9-D. VIEW ORDER PRODUCTS
// =====================================

function showNexoraProductDetails(order) {

    ensureOrderActionModals();

    const modal = document.getElementById("nexoraViewProductModal");
    const content = document.getElementById("nexoraViewProductContent");

    const products = getNexoraOrderProducts(order);

    const productsHTML = products.map(function (item, index) {

        const subtotal = item.quantity * item.price;

        return `
            <div class="nexora-order-product-line">
                <strong>المنتج ${index + 1}:</strong>
                ${escapeOrderText(item.name)}
                ${item.variant ? '<br><strong>الاختيار:</strong> ' + escapeOrderText(item.variant) : ""}
                ${item.color ? '<br><strong>اللون:</strong> ' + escapeOrderText(item.color) : ""}
                ${item.size ? '<br><strong>المقاس:</strong> ' + escapeOrderText(item.size) : ""}
                <br>
                <strong>الكمية:</strong> ${item.quantity}
                <br>
                <strong>سعر القطعة:</strong> ${item.price.toFixed(2)} ج.م
                <br>
                <strong>الإجمالي:</strong> ${subtotal.toFixed(2)} ج.م
            </div>
        `;

    }).join("");

    content.innerHTML = `
        <div class="nexora-order-product-line">
            <strong>رقم الطلب:</strong> ${escapeOrderText(order.id)}
            <br>
            <strong>العميل:</strong> ${escapeOrderText(order.customerName)}
            <br>
            <strong>الهاتف:</strong> ${escapeOrderText(order.phone)}
            <br>
            <strong>المحافظة:</strong> ${escapeOrderText(order.governorate)}
            <br>
            <strong>العنوان:</strong> ${escapeOrderText(order.address)}
        </div>

        ${productsHTML}

        <div class="nexora-order-product-line">
            <strong>إجمالي المنتجات:</strong>
            ${(products.reduce((sum, item) =>
                sum + item.quantity * item.price, 0)).toFixed(2)} ج.م
            <br>
            <strong>الشحن:</strong>
            ${(Number(order.shipping) || 0).toFixed(2)} ج.م
            <br>
            <strong>الإجمالي النهائي:</strong>
            ${(Number(order.total) || 0).toFixed(2)} ج.م
            <br>
            <strong>ملاحظات:</strong>
            ${escapeOrderText(order.note || order.notes || "لا توجد")}
        </div>
    `;

    modal.hidden = false;
}


// =====================================
// 9-E. EDIT PRODUCT ROWS
// =====================================

function addNexoraEditProduct(product = {}) {

    const container = document.getElementById("nexoraEditProducts");
    if (!container) return;

    const row = document.createElement("div");
    row.className = "nexora-edit-product";

    row.innerHTML = `
        <div class="nexora-edit-product-head">
            <strong>منتج جديد</strong>
            <button type="button" class="nexora-remove-product">
                حذف المنتج
            </button>
        </div>

        <div class="nexora-edit-product-fields">
            <label class="nexora-wide">اسم المنتج
                <input class="nexora-product-name" required>
            </label>

            <label class="nexora-wide">اللون / المقاس / المتغير
                <input class="nexora-product-variant">
            </label>

            <label>الكمية
                <input class="nexora-product-quantity"
                       type="number" min="1" step="1" required>
            </label>

            <label>سعر القطعة
                <input class="nexora-product-price"
                       type="number" min="0" step="0.01" required>
            </label>
        </div>
    `;

    row.querySelector(".nexora-product-name").value = product.name || "";
    row.querySelector(".nexora-product-variant").value = product.variant || "";
    row.querySelector(".nexora-product-quantity").value =
        Number(product.quantity) || 1;
    row.querySelector(".nexora-product-price").value =
        Number(product.price) || 0;

    container.appendChild(row);

    row.querySelector(".nexora-remove-product")
        .addEventListener("click", function () {
            row.remove();
            updateNexoraEditTotal();
        });

    row.querySelectorAll("input").forEach(function (input) {
        input.addEventListener("input", updateNexoraEditTotal);
    });

    updateNexoraEditTotal();
}


// =====================================
// 9-F. CALCULATE EDIT TOTAL
// =====================================

function updateNexoraEditTotal() {

    const container = document.getElementById("nexoraEditProducts");
    const shippingInput = document.getElementById("nexoraEditShipping");
    const totalBox = document.getElementById("nexoraEditTotal");

    if (!container || !totalBox) return;

    let productsTotal = 0;

    container.querySelectorAll(".nexora-edit-product").forEach(function (row) {

        const quantity =
            Number(row.querySelector(".nexora-product-quantity").value) || 0;

        const price =
            Number(row.querySelector(".nexora-product-price").value) || 0;

        productsTotal += quantity * price;

    });

    const shipping = shippingInput
        ? Number(shippingInput.value) || 0
        : 0;

    totalBox.innerHTML = `
        إجمالي المنتجات: ${productsTotal.toFixed(2)} ج.م
        <br>
        الشحن: ${shipping.toFixed(2)} ج.م
        <br>
        الإجمالي النهائي: ${(productsTotal + shipping).toFixed(2)} ج.م
    `;
}


// =====================================
// 9-G. OPEN ORDER EDITOR
// =====================================

function openNexoraOrderEditor(order) {

    ensureOrderActionModals();

    nexoraEditingOrderId = String(order.id);

    document.getElementById("nexoraEditCustomer").value =
        order.customerName || "";

    document.getElementById("nexoraEditPhone").value =
        order.phone || "";

    document.getElementById("nexoraEditGovernorate").value =
        order.governorate || "";

    document.getElementById("nexoraEditAddress").value =
        order.address || "";

    document.getElementById("nexoraEditNote").value =
        order.note || order.notes || "";

    document.getElementById("nexoraEditShipping").value =
        Number(order.shipping) || 0;

    const productsContainer =
        document.getElementById("nexoraEditProducts");

    productsContainer.innerHTML = "";

    getNexoraOrderProducts(order).forEach(function (product) {
        addNexoraEditProduct(product);
    });

    document.getElementById("nexoraEditShipping")
        .oninput = updateNexoraEditTotal;

    updateNexoraEditTotal();

    document.getElementById("nexoraEditOrderModal").hidden = false;
}


// =====================================
// 9-H. ORDER ACTION BUTTONS
// =====================================

document.addEventListener("click", function (event) {

    const button = event.target.closest("[data-order-action]");

    if (button) {

        const user = getCurrentNexoraUser();

        if (!user || user.uid !== activeOrdersUserId) {
            alert("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");
            return;
        }

        const order = nexoraOrders.find(function (item) {
            return String(item.id) === String(button.dataset.orderId) &&
                item.userId === user.uid;
        });

        if (!order) {
            alert("لم يتم العثور على الطلب.");
            return;
        }

        if (button.dataset.orderAction === "view") {
            showNexoraProductDetails(order);
        }

        if (button.dataset.orderAction === "edit") {
            openNexoraOrderEditor(order);
        }

        return;
    }

    if (event.target.closest("[data-close-order-modal]")) {
        closeNexoraOrderModal();
        return;
    }

    if (
        event.target.classList &&
        event.target.classList.contains("nexora-action-modal")
    ) {
        closeNexoraOrderModal();
    }

});


// =====================================
// 9-I. ADD PRODUCT BUTTON
// =====================================

document.addEventListener("click", function (event) {

    if (event.target.id === "nexoraAddEditProduct") {
        addNexoraEditProduct({
            name: "",
            quantity: 1,
            price: 0
        });
    }

});


// =====================================
// 9-J. SAVE MULTI-PRODUCT EDIT
// =====================================

document.addEventListener("submit", async function (event) {

    if (event.target.id !== "nexoraEditOrderForm") return;

    event.preventDefault();

    const user = getCurrentNexoraUser();

    if (!user || user.uid !== activeOrdersUserId || !nexoraEditingOrderId) {
        alert("تعذر التحقق من الحساب أو الطلب.");
        return;
    }

    const order = nexoraOrders.find(function (item) {
        return String(item.id) === nexoraEditingOrderId &&
            item.userId === user.uid;
    });

    if (!order) {
        alert("الطلب غير موجود.");
        return;
    }

    const customerName =
        document.getElementById("nexoraEditCustomer").value.trim();

    const phone =
        document.getElementById("nexoraEditPhone").value.trim();

    const governorate =
        document.getElementById("nexoraEditGovernorate").value.trim();

    const address =
        document.getElementById("nexoraEditAddress").value.trim();

    const note =
        document.getElementById("nexoraEditNote").value.trim();

    const shipping =
        Number(document.getElementById("nexoraEditShipping").value);

    const productRows = Array.from(
        document.querySelectorAll("#nexoraEditProducts .nexora-edit-product")
    );

    const items = [];

    for (const row of productRows) {

        const name = row.querySelector(".nexora-product-name").value.trim();
        const variant = row.querySelector(".nexora-product-variant").value.trim();
        const quantity = Number(
            row.querySelector(".nexora-product-quantity").value
        );
        const price = Number(
            row.querySelector(".nexora-product-price").value
        );

        if (
            !name ||
            !Number.isInteger(quantity) ||
            quantity < 1 ||
            !Number.isFinite(price) ||
            price < 0
        ) {
            alert("راجع أسماء المنتجات والكميات والأسعار.");
            return;
        }

        items.push({
            name: name,
            variant: variant,
            quantity: quantity,
            unitPrice: price,
            price: price,
            subtotal: quantity * price
        });
    }

    if (
        !customerName ||
        !phone ||
        !governorate ||
        !address ||
        items.length === 0 ||
        !Number.isFinite(shipping) ||
        shipping < 0
    ) {
        alert("راجع بيانات العميل والمنتجات والشحن.");
        return;
    }

    const productsTotal = items.reduce(function (sum, item) {
        return sum + item.subtotal;
    }, 0);

    const previousOrder = JSON.parse(JSON.stringify(order));

    order.customerName = customerName;
    order.phone = phone;
    order.governorate = governorate;
    order.address = address;

    // تثبيت تكلفة الشراء عند تعديل الطلب أيضًا
    order.items = await getOrderItemsWithCost(items, currentUser.uid);

    // الحفاظ على توافق الطلبات القديمة ذات المنتج الواحد
    order.product = items.length === 1 ? items[0].name : "";
    order.quantity = items.length === 1 ? items[0].quantity : 0;
    order.price = items.length === 1 ? items[0].price : 0;

    order.shipping = shipping;
    order.productsTotal = productsTotal;
    order.total = productsTotal + shipping;
    order.note = note;
    order.updatedAt = new Date().toISOString();

    if (!saveNexoraOrders()) {
        Object.assign(order, previousOrder);
        alert("تعذر حفظ التعديل على الجهاز.");
        return;
    }

    const saveButton = event.target.querySelector(
        'button[type="submit"]'
    );

    if (saveButton) saveButton.disabled = true;

    const cloudResult = await saveOrderToCloud(order);

    if (saveButton) saveButton.disabled = false;

    renderNexoraOrders();
    closeNexoraOrderModal();

    alert(
        cloudResult.synced
            ? "تم حفظ التعديلات ومزامنتها مع Firebase."
            : "تم حفظ التعديلات على الجهاز، وستتم المزامنة عند توفر الاتصال."
    );

});

// =====================================
// 10. SEARCH & FILTER
// =====================================

const orderSearchInput = document.getElementById("orderSearch");
const orderStatusSelect = document.getElementById("orderStatusFilter");

if (orderSearchInput) {
    orderSearchInput.addEventListener("input", function () {
        renderNexoraOrders();
    });
}

if (orderStatusSelect) {
    orderStatusSelect.addEventListener("change", function () {
        renderNexoraOrders();
    });
}


// =====================================
// NX-AI-ORDERS-UI-003
// SUPPORT AI PRODUCTS + LEGACY ITEMS
// =====================================

function getNexoraOrderProducts(order) {

    let source = [];

    if (Array.isArray(order.items) && order.items.length) {
        source = order.items;
    } else if (Array.isArray(order.products) && order.products.length) {
        source = order.products;
    } else {
        source = [{
            name: order.product || "",
            quantity: order.quantity || 1,
            price: order.price || 0
        }];
    }

    return source.map(function (item) {
        return {
            name: item.name || "",
            quantity: Number(item.quantity) || 1,
            price: Number(
                item.unitPrice ?? item.price
            ) || 0
        };
    });
}


async function getOrderItemsWithCost(items, userId) {
    const db = getFirestoreDb();
    if (!db || !userId) return items.map(item => ({ ...item, costUnit: null }));

    try {
        const snapshot = await db.collection("products")
            .where("userId", "==", userId)
            .get();
        const costs = new Map();
        const ambiguousNames = new Set();
        snapshot.forEach(doc => {
            const product = doc.data() || {};
            const key = String(product.name || "").trim().toLocaleLowerCase();
            if (!key) return;

            const rawCost = product.costPrice;
            const parsedCost = rawCost === null || rawCost === undefined || rawCost === ""
                ? null
                : Number(rawCost);
            const cost = Number.isFinite(parsedCost) && parsedCost >= 0
                ? parsedCost
                : null;

            if (costs.has(key) && costs.get(key) !== cost) {
                ambiguousNames.add(key);
            } else if (!costs.has(key)) {
                costs.set(key, cost);
            }
        });
        return items.map(item => {
            const key = String(item.name || "").trim().toLocaleLowerCase();
            const cost = ambiguousNames.has(key) ? null : (costs.get(key) ?? null);
            return { ...item, costUnit: cost };
        });
    } catch (error) {
        console.warn("NEXORA product cost snapshot:", error);
        return items.map(item => ({ ...item, costUnit: null }));
    }
}

// =====================================
// 11. ADD ORDER ELEMENTS
// =====================================

const addOrderButton = document.getElementById("addOrderButton");
const addOrderModal = document.getElementById("addOrderModal");
const closeOrderModal = document.getElementById("closeOrderModal");
const addOrderForm = document.getElementById("addOrderForm");


// =====================================
// 12. OPEN MODAL
// =====================================

if (addOrderButton && addOrderModal) {
    addOrderButton.addEventListener("click", function () {
        addOrderModal.classList.add("open");
    });
}


// =====================================
// 13. CLOSE MODAL
// =====================================

function closeAddOrderModal() {

    if (addOrderModal) {
        addOrderModal.classList.remove("open");
    }

}

if (closeOrderModal) {
    closeOrderModal.addEventListener("click", closeAddOrderModal);
}

if (addOrderModal) {

    addOrderModal.addEventListener("click", function (event) {

        if (event.target === addOrderModal) {
            closeAddOrderModal();
        }

    });

}


// =====================================
// 14. SAVE NEW ORDER
// =====================================

if (addOrderForm) {

    addOrderForm.addEventListener("submit", async function (event) {

        event.preventDefault();

        const currentUser = getCurrentNexoraUser();

        if (!currentUser || currentUser.uid !== activeOrdersUserId) {
            alert("انتهت جلسة الدخول. سجّل الدخول مرة أخرى قبل حفظ الطلب.");
            return;
        }

        const customerName =
            document.getElementById("customerName").value.trim();

        const phone =
            document.getElementById("customerPhone").value.trim();

        const governorate =
            document.getElementById("customerGovernorate").value.trim();

const area = document.getElementById("customerArea").value.trim();

        const address =
            document.getElementById("customerAddress").value.trim();

        const product =
            document.getElementById("orderProduct").value.trim();

        const quantity =
            Number(document.getElementById("orderQuantity").value);

        const price =
            Number(document.getElementById("orderPrice").value);

        const shipping =
            Number(document.getElementById("orderShipping").value);

        const note =
            document.getElementById("orderNote").value.trim();


        // التحقق من البيانات

        if (
            !customerName ||
            !phone ||
            !governorate ||
            !address ||
            !product ||
            !Number.isInteger(quantity) ||
            quantity < 1 ||
            !Number.isFinite(price) ||
            price < 0 ||
            !Number.isFinite(shipping) ||
            shipping < 0
        ) {

            alert("راجع بيانات الطلب وحاول مرة أخرى");
            return;

        }


        // الحسابات

        const productsTotal = quantity * price;
        const finalTotal = productsTotal + shipping;


        // تثبيت تكلفة شراء المنتجات داخل الطلب وقت إنشائه
        const orderItemsWithCost = await getOrderItemsWithCost([{
            name: product,
            quantity: quantity,
            unitPrice: price,
            price: price,
            subtotal: productsTotal
        }], currentUser.uid);

        // إنشاء الطلب

        const newOrder = {

            id: "NX-" + Date.now(),

            userId: currentUser.uid,

            customerName: customerName,
            phone: phone,
            governorate: governorate,
area: area,
address: address,

            product: product,
            quantity: quantity,
            price: price,

            // حفظ المنتج أيضًا داخل قائمة المنتجات
            items: orderItemsWithCost,

            shipping: shipping,
            productsTotal: productsTotal,
            total: finalTotal,

            note: note,

            status: "new",
            source: "manual",

            createdAt: new Date().toISOString()

        };


        // الحفظ المحلي أولاً

        nexoraOrders.unshift(newOrder);

        try {

            if (!saveNexoraOrders()) {
                throw new Error("Local storage save failed");
            }

        } catch (error) {

            nexoraOrders.shift();

            console.error("Order save error:", error);

            alert("تعذر حفظ الطلب على هذا الجهاز");

            return;

        }


        
        // محاولة المزامنة مع Firestore
        const cloudResult = await saveOrderToCloud(newOrder);

        // إنشاء الفاتورة تلقائيًا عند حفظ الطلب
        let invoiceResult = { ok: false };

        if (
            window.NEXORA_INVOICES &&
            typeof window.NEXORA_INVOICES.createFromOrder === "function"
        ) {
            invoiceResult =
                await window.NEXORA_INVOICES.createFromOrder(newOrder);
        }

        // تحديث الشاشة
        renderNexoraOrders();

        addOrderForm.reset();

        closeAddOrderModal();

        if (invoiceResult.ok) {

            alert(
                invoiceResult.created
                    ? "تم حفظ الطلب وإنشاء الفاتورة بنجاح."
                    : "تم حفظ الطلب، والفاتورة موجودة بالفعل."
            );

        } else {

            alert(
                "تم حفظ الطلب، لكن تعذر إنشاء الفاتورة. راجع قسم الفواتير."
            );
        }
        });

    }

// =====================================
// 15. INITIAL RENDER
// =====================================

// تحميل الطلبات يتم فقط بعد تأكيد المستخدم من Firebase Authentication.
renderNexoraOrders();
