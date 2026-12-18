
/* =========================================
   NEXORA AI - INVOICES
   NX-AI-007
   PART 1: INVOICE CORE
   ========================================= */

(function () {
    "use strict";

    if (window.NEXORA_INVOICES_LOADED) return;
    window.NEXORA_INVOICES_LOADED = true;
      
console.log("NEXORA INVOICES FILE LOADED");
    const INVOICES_COLLECTION = "invoices";

    const INVOICE_STORAGE_PREFIX =
        "NEXORA_AI_INVOICES_V1_";

    let nexoraInvoices = [];
    let invoicesUserId = null;
    let invoicesLoaded = false;

    // =====================================
    // 1. BASIC HELPERS
    // =====================================

    function invoiceEscape(value) {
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

    function invoiceNumberValue(value) {
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
    }

    function getInvoiceStorageKey(userId) {
        return INVOICE_STORAGE_PREFIX + encodeURIComponent(userId);
    }

    function getInvoiceUser() {
        if (typeof getCurrentNexoraUser !== "function") {
            return null;
        }

        return getCurrentNexoraUser();
    }

    function getInvoiceDatabase() {
        if (typeof getFirestoreDb !== "function") return null;
        return getFirestoreDb();
    }

    let invoiceStoreNameCache = { uid: null, value: "" };
    async function getInvoiceStoreName() {
        const user = getInvoiceUser();
        if (!user || !user.uid) return "NEXORA AI";
        if (invoiceStoreNameCache.uid === user.uid && invoiceStoreNameCache.value) return invoiceStoreNameCache.value;
        let storeName = "";
        const database = getInvoiceDatabase();
        if (database) {
            const collections = ["merchantStores", "merchants", "users"];
            for (const collectionName of collections) {
                try {
                    const snapshot = await database.collection(collectionName).doc(user.uid).get();
                    if (!snapshot.exists) continue;
                    const merchant = snapshot.data() || {};
                    storeName = String(
                        merchant.storeName ||
                        merchant.companyName ||
                        merchant.businessName ||
                        merchant.merchantName ||
                        merchant.name ||
                        ""
                    ).trim();
                    if (storeName) break;
                } catch (error) {
                    console.warn("Invoice store name lookup error:", collectionName, error);
                }
            }
        }
        storeName = storeName || "NEXORA AI";
        invoiceStoreNameCache = { uid: user.uid, value: storeName };
        return storeName;
    }

    // =====================================
    // 2. EXTRACT ORDER PRODUCTS
    // =====================================

    function invoiceGetProducts(order) {

        let products = [];

        if (Array.isArray(order.items) && order.items.length) {
            products = order.items;

        } else if (
            Array.isArray(order.products) &&
            order.products.length
        ) {
            products = order.products;

        } else {
            products = [{
                name: order.product || "",
                quantity: order.quantity || 1,
                price: order.price || 0
            }];
        }

        return products.map(function (item) {

            return {
                name: item.name || "",
                quantity: invoiceNumberValue(item.quantity) || 1,

                price: invoiceNumberValue(
                    item.unitPrice ?? item.price
                ),

                color: item.color || "",
                size: item.size || "",
                variant: item.variant || ""
            };

        });
    }

    // =====================================
    // 3. BUILD INVOICE FROM ORDER
    // =====================================

    function buildInvoiceFromOrder(order, userId) {

        const products = invoiceGetProducts(order);

        const productsTotal = products.reduce(function (sum, item) {
            return sum + (item.quantity * item.price);
        }, 0);

        const shipping = invoiceNumberValue(order.shipping);

        const total = Number.isFinite(Number(order.total))
            ? Number(order.total)
            : productsTotal + shipping;

        const orderId = String(order.id);

        return {

            id: "invoice_" + encodeURIComponent(orderId),

            orderId: orderId,

            userId: userId,

            invoiceNumber:
                "NX-" + orderId.slice(-6).toUpperCase(),

            customerName: order.customerName || "",

            governorate: order.governorate || "",

            area:
                order.area ||
                order.region ||
                order.district ||
                "",

            address: order.address || "",

            phone: order.phone || "",

            alternatePhone:
                order.alternatePhone ||
                order.phone2 ||
                order.secondPhone ||
                "",

            items: products,

            productsTotal: productsTotal,

            shipping: shipping,

            total: total,

            note: order.note || order.notes || "",

            status: "pending",

            date:
                order.createdAt ||
                order.date ||
                new Date().toISOString(),

            createdAt: new Date().toISOString(),

            updatedAt: new Date().toISOString()

        };
    }

    // =====================================
    // 4. LOCAL INVOICE STORAGE
    // =====================================

    function saveInvoicesLocally() {

        const user = getInvoiceUser();

        if (!user || !user.uid) return false;

        try {

            localStorage.setItem(
                getInvoiceStorageKey(user.uid),
                JSON.stringify(nexoraInvoices)
            );

            return true;

        } catch (error) {

            console.error("Invoice local save error:", error);
            return false;

        }
    }

    function loadInvoicesLocally(userId) {

        try {

            const saved = localStorage.getItem(
                getInvoiceStorageKey(userId)
            );

            nexoraInvoices = saved ? JSON.parse(saved) : [];

            if (!Array.isArray(nexoraInvoices)) {
                nexoraInvoices = [];
            }

        } catch (error) {

            console.error("Invoice local load error:", error);
            nexoraInvoices = [];

        }
    }

    // =====================================
    // 5. SAVE INVOICE TO FIREBASE
    // PREVENT DUPLICATES WITH TRANSACTION
    // =====================================

    async function saveInvoiceToFirebase(invoice) {

        const user = getInvoiceUser();
        const db = getInvoiceDatabase();

        if (!user || !db || !invoice || user.uid !== invoice.userId) {
            return { synced: false, reason: "auth_or_database_not_ready" };
        }

        try {
            // Normalize older device-local invoice records before writing them.
            const cleanValue = function (value) {
                if (value === undefined || typeof value === "function") return undefined;
                if (Array.isArray(value)) {
                    return value.map(function (item) {
                        const clean = cleanValue(item);
                        return clean === undefined ? null : clean;
                    });
                }
                if (value && typeof value === "object") {
                    if (value instanceof Date) return value.toISOString();
                    const clean = {};
                    Object.keys(value).forEach(function (key) {
                        const item = cleanValue(value[key]);
                        if (item !== undefined) clean[key] = item;
                    });
                    return clean;
                }
                return value;
            };

            const invoiceId = String(invoice.id || "").trim();
            let orderId = String(invoice.orderId || "").trim();
            if (!orderId && invoiceId.indexOf("invoice_") === 0) {
                try {
                    orderId = decodeURIComponent(invoiceId.slice(8));
                } catch (_) {
                    orderId = invoiceId.slice(8);
                }
            }
            if (!invoiceId || !orderId) {
                return { synced: false, reason: "invoice_id_or_order_id_missing" };
            }

            const payload = cleanValue({
                ...invoice,
                id: invoiceId,
                orderId: orderId,
                userId: user.uid,
                customerName: String(invoice.customerName || invoice.customer || invoice.name || ""),
                status: String(invoice.status || "pending")
            });

            const invoiceRef = db.collection(INVOICES_COLLECTION).doc(invoiceId);

            // Do not transaction-read a possibly missing legacy invoice:
            // Firestore read rules reject a get() when the document does not exist.
            // A direct owner-scoped set is evaluated as CREATE or UPDATE by Firestore.
            // The rules permit create only for this uid and update only for an owned
            // invoice with a matching orderId (or a status-only update).
            await invoiceRef.set(payload, { merge: true });

            return {
                synced: true,
                created: true,
                invoice: payload
            };
        } catch (error) {
            console.error("Invoice Firebase save error:", error);
            return {
                synced: false,
                reason: error && (error.code || error.message) || "firebase_write_failed"
            };
        }
    }

    // =====================================
    // 6. LOAD INVOICES FROM FIREBASE
    // =====================================


async function loadInvoicesFromFirebase() {

    const user = getInvoiceUser();
    const db = getInvoiceDatabase();

    if (!user || !db) return false;

    invoicesUserId = user.uid;

    // تحميل الفواتير القديمة من الجهاز أولاً
    loadInvoicesLocally(user.uid);

    const localInvoices = Array.isArray(nexoraInvoices)
        ? nexoraInvoices.slice()
        : [];

    try {

        const snapshot = await db
            .collection(INVOICES_COLLECTION)
            .where("userId", "==", user.uid)
            .get();

        const cloudInvoices = [];

        snapshot.forEach(function (doc) {

            const data = doc.data();

            if (data.userId === user.uid) {
                cloudInvoices.push({
                    ...data,
                    id: doc.id
                });
            }

        });

        const currentUser = getInvoiceUser();
        if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
            return false;
        }

        // دمج المحلي والسحابي بدون تكرار
        const invoicesMap = new Map();

        localInvoices.forEach(function (invoice) {

            if (invoice.userId !== user.uid) return;

            const key = invoice.id || invoice.orderId;

            if (key) {
                invoicesMap.set(String(key), invoice);
            }

        });

        cloudInvoices.forEach(function (invoice) {

            const key = invoice.id || invoice.orderId;

            if (key) {
                invoicesMap.set(String(key), invoice);
            }

        });

        nexoraInvoices = Array.from(invoicesMap.values());

        saveInvoicesLocally();

        invoicesLoaded = true;

        return true;

    } catch (error) {

        console.error("Invoice Firebase load error:", error);

        const currentUser = getInvoiceUser();
        if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
            return false;
        }

        nexoraInvoices = localInvoices;

        saveInvoicesLocally();

        invoicesLoaded = false;

        return false;
    }
}

    // =====================================
    // 7. CREATE INVOICE FROM APPROVED ORDER
    // =====================================

    async function createInvoiceFromOrder(order) {

        const user = getInvoiceUser();

        if (!user || !user.uid || !order) {
            return {
                ok: false,
                reason: "invalid_user_or_order"
            };
        }

        if (order.userId !== user.uid) {
            return {
                ok: false,
                reason: "owner_mismatch"
            };
        }

        if (order.invoiceDeleted === true) {
            return {
                ok: false,
                reason: "invoice_deleted_by_user"
            };
        }

        if (!order.id) {
            return {
                ok: false,
                reason: "missing_order_id"
            };
        }

        const invoiceId =
            "invoice_" + encodeURIComponent(String(order.id));

        const existingLocal = nexoraInvoices.find(function (invoice) {
            return invoice.id === invoiceId ||
                String(invoice.orderId) === String(order.id);
        });

        if (existingLocal) {
            // أعد محاولة المزامنة للفواتير المحلية التي لم تصل إلى Firebase.
            if (existingLocal.syncPending === true) {
                const cloudResult = await saveInvoiceToFirebase(existingLocal);
                const currentUser = getInvoiceUser();

                // لا تكتب في ذاكرة الحساب الحالي إذا تغير الحساب أثناء المزامنة.
                if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
                    return {
                        ok: false,
                        reason: "account_changed_during_sync"
                    };
                }

                if (cloudResult.synced) {
                    const syncedInvoice = {
                        ...cloudResult.invoice,
                        id: existingLocal.id,
                        syncPending: false
                    };
                    nexoraInvoices = nexoraInvoices.map(function (item) {
                        return item.id === existingLocal.id ? syncedInvoice : item;
                    });
                    saveInvoicesLocally();
                    return {
                        ok: true,
                        created: false,
                        synced: true,
                        invoice: syncedInvoice
                    };
                }

                return {
                    ok: true,
                    created: false,
                    synced: false,
                    invoice: existingLocal
                };
            }

            return {
                ok: true,
                created: false,
                invoice: existingLocal
            };
        }

        const invoice = buildInvoiceFromOrder(order, user.uid);

        // حفظ محلي أولاً
        nexoraInvoices.unshift(invoice);

        if (!saveInvoicesLocally()) {

            nexoraInvoices = nexoraInvoices.filter(function (item) {
                return item.id !== invoice.id;
            });

            return {
                ok: false,
                reason: "local_save_failed"
            };

        }

        // المزامنة مع Firebase
        const cloudResult = await saveInvoiceToFirebase(invoice);
        const currentUserAfterSync = getInvoiceUser();

        // لا تعدّل قائمة فواتير حساب آخر إذا تغيّرت الجلسة أثناء المزامنة.
        if (
            !currentUserAfterSync ||
            currentUserAfterSync.uid !== user.uid ||
            invoicesUserId !== user.uid
        ) {
            return {
                ok: false,
                reason: "account_changed_during_sync"
            };
        }

        if (cloudResult.synced && !cloudResult.created) {

            const cloudInvoice = cloudResult.invoice;

            nexoraInvoices = nexoraInvoices.filter(function (item) {
                return item.id !== invoice.id;
            });

            nexoraInvoices.unshift(cloudInvoice);

            saveInvoicesLocally();

            return {
                ok: true,
                created: false,
                synced: true,
                invoice: cloudInvoice
            };

        }

        invoice.syncPending = !cloudResult.synced;

        saveInvoicesLocally();

        return {
            ok: true,
            created: true,
            synced: cloudResult.synced,
            invoice: invoice
        };
    }

    // =====================================
    // 8. INVOICE STATUS LABEL
    // =====================================

    function getInvoiceStatusLabel(status) {

        const statuses = {
            pending: "قيد الانتظار",
            paid: "مدفوعة",
            unpaid: "غير مدفوعة",
            cancelled: "ملغاة"
        };

        return statuses[status] || "غير محدد";
    }

    // =====================================
    // 9. RENDER INVOICES TABLE
    // =====================================

    function renderInvoicesTable() {

        const root = document.getElementById("nexoraInvoicesSection");

        if (!root) return;

        const tableBody = root.querySelector("#invoicesTableBody");
        const emptyState = root.querySelector("#invoiceEmptyState");

        if (!tableBody) return;

        const search =
            (root.querySelector("#invoiceSearch")?.value || "")
                .trim()
                .toLowerCase();

        const governorate =
            root.querySelector("#invoiceGovernorateFilter")?.value || "";

        const area =
            root.querySelector("#invoiceAreaFilter")?.value || "";

        const status =
            root.querySelector("#invoiceStatusFilter")?.value || "";

        const dateFrom =
            root.querySelector("#invoiceDateFrom")?.value || "";

        const dateTo =
            root.querySelector("#invoiceDateTo")?.value || "";

        const filtered = nexoraInvoices.filter(function (invoice) {

            const searchText = [
                invoice.invoiceNumber,
                invoice.customerName,
                invoice.phone,
                invoice.governorate,
                invoice.area
            ].join(" ").toLowerCase();

            if (search && !searchText.includes(search)) return false;

            if (governorate && invoice.governorate !== governorate) {
                return false;
            }

            if (area && invoice.area !== area) return false;

            if (status && invoice.status !== status) return false;

            const invoiceDate = String(invoice.date || "").slice(0, 10);

            if (dateFrom && invoiceDate < dateFrom) return false;

            if (dateTo && invoiceDate > dateTo) return false;

            return true;
        });

        tableBody.innerHTML = filtered.map(function (invoice) {

            return `
                <tr>
                    <td>${invoiceEscape(invoice.invoiceNumber)}</td>

                    <td>${invoiceEscape(invoice.customerName || "—")}</td>

                    <td>${invoiceEscape(invoice.governorate || "—")}</td>

                    <td>${invoiceEscape(invoice.area || "—")}</td>

                    <td>
                        ${invoiceNumberValue(invoice.total).toFixed(2)}
                        ج.م
                    </td>

                    <td>
                        ${invoiceEscape(
                            String(invoice.date || "").slice(0, 10) || "—"
                        )}
                    </td>

                    <td>
                        <select data-invoice-status="${invoiceEscape(invoice.id)}" aria-label="حالة الفاتورة">
                            <option value="pending" ${(invoice.status || "pending") === "pending" ? "selected" : ""}>قيد الانتظار</option>
                            <option value="paid" ${invoice.status === "paid" ? "selected" : ""}>مدفوعة</option>
                            <option value="unpaid" ${invoice.status === "unpaid" ? "selected" : ""}>غير مدفوعة</option>
                            <option value="cancelled" ${invoice.status === "cancelled" ? "selected" : ""}>ملغاة</option>
                        </select>
                    </td>

                    <td>
                        <button
                            type="button"
                            data-invoice-action="view"
                            data-invoice-id="${invoiceEscape(invoice.id)}">
                            عرض
                        </button>

                        <button
                            type="button"
                            data-invoice-action="delete"
                            data-invoice-id="${invoiceEscape(invoice.id)}">
                            حذف
                        </button>
                    </td>
                </tr>
            `;

        }).join("");

        if (emptyState) {
            emptyState.hidden = filtered.length > 0;
        }

        updateInvoiceSummary();
        updateInvoiceFilters();
    }

    // =====================================
    // 10. UPDATE SUMMARY
    // =====================================

    function updateInvoiceSummary() {

        const count = document.getElementById("invoiceCount");
        const sales = document.getElementById("invoiceSalesTotal");
        const paid = document.getElementById("invoicePaidCount");
        const pending = document.getElementById("invoicePendingCount");

        const totalSales = nexoraInvoices.reduce(function (sum, invoice) {
            return sum + invoiceNumberValue(invoice.total);
        }, 0);

        if (count) count.textContent = nexoraInvoices.length;

        if (sales) {
            sales.textContent = totalSales.toFixed(2) + " ج.م";
        }

        if (paid) {
            paid.textContent = nexoraInvoices.filter(function (invoice) {
                return invoice.status === "paid";
            }).length;
        }

        if (pending) {
            pending.textContent = nexoraInvoices.filter(function (invoice) {
                return invoice.status === "pending" ||
                    invoice.status === "unpaid";
            }).length;
        }
    }

    // =====================================
    // 11. UPDATE FILTER OPTIONS
    // =====================================

    function updateInvoiceFilters() {

        const governorateSelect =
            document.getElementById("invoiceGovernorateFilter");

        const areaSelect =
            document.getElementById("invoiceAreaFilter");

        if (governorateSelect) {

            const current = governorateSelect.value;

            const values = [...new Set(
                nexoraInvoices
                    .map(invoice => invoice.governorate)
                    .filter(Boolean)
            )];

            governorateSelect.innerHTML =
                '<option value="">كل المحافظات</option>' +
                values.map(value =>
                    `<option value="${invoiceEscape(value)}">${invoiceEscape(value)}</option>`
                ).join("");

            governorateSelect.value = current;
        }

        if (areaSelect) {

            const current = areaSelect.value;

            const values = [...new Set(
                nexoraInvoices
                    .map(invoice => invoice.area)
                    .filter(Boolean)
            )];

            areaSelect.innerHTML =
                '<option value="">كل المناطق</option>' +
                values.map(value =>
                    `<option value="${invoiceEscape(value)}">${invoiceEscape(value)}</option>`
                ).join("");

            areaSelect.value = current;
        }
    }

    // =====================================
    // 12. DELETE INVOICE
    // =====================================

    async function deleteInvoice(invoiceId) {

        const user = getInvoiceUser();

        if (!user || user.uid !== invoicesUserId) {
            alert("انتهت جلسة الدخول. سجّل الدخول مرة أخرى.");
            return;
        }

        const invoice = nexoraInvoices.find(function (item) {
            return item.id === invoiceId &&
                item.userId === user.uid;
        });

        if (!invoice) return;

        if (!confirm("هل تريد حذف هذه الفاتورة؟")) return;

        const db = getInvoiceDatabase();
        if (!db) {
            alert("لا يمكن حذف الفاتورة أثناء عدم توفر الاتصال بقاعدة البيانات. حاول مرة أخرى عند عودة الاتصال.");
            return;
        }

        try {
            const invoiceRef = db.collection(INVOICES_COLLECTION).doc(invoice.id);
            const orderRef = db.collection("orders").doc(String(invoice.orderId));
            const deletedAt = new Date().toISOString();

            await db.runTransaction(async function (transaction) {
                const invoiceSnapshot = await transaction.get(invoiceRef);
                if (!invoiceSnapshot.exists || invoiceSnapshot.data().userId !== user.uid) {
                    throw new Error("الفاتورة غير موجودة أو لا تخص هذا الحساب.");
                }

                const orderSnapshot = await transaction.get(orderRef);
                if (!orderSnapshot.exists) {
                    throw new Error("الطلب المرتبط غير موجود؛ لم يتم حذف الفاتورة.");
                }
                const orderData = orderSnapshot.data() || {};
                if (orderData.userId !== user.uid) {
                    throw new Error("تعذر التحقق من ملكية الطلب المرتبط.");
                }
                transaction.set(orderRef, {
                    invoiceDeleted: true,
                    invoiceDeletedAt: deletedAt
                }, { merge: true });

                transaction.delete(invoiceRef);
            });
        } catch (error) {
            console.error("Invoice delete error:", error);
            alert("تعذر حذف الفاتورة: " + (error.message || "خطأ غير معروف"));
            return;
        }

        const currentUser = getInvoiceUser();
        if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
            return;
        }

        nexoraInvoices = nexoraInvoices.filter(function (item) {
            return item.id !== invoiceId;
        });

        saveInvoicesLocally();
        renderInvoicesTable();
    }

    // =====================================
    // 13. VIEW INVOICE DETAILS
    // =====================================


async function viewInvoice(invoiceId) {

    const invoice = nexoraInvoices.find(function (item) {
        return item.id === invoiceId;
    });

    if (!invoice) return;

    const printWindow = window.open(
    "",
    "_blank",
    "width=" + screen.width + ",height=" + screen.height + ",left=0,top=0"
);

    if (!printWindow) {
        alert("المتصفح منع فتح نافذة الفاتورة. اسمح بفتح النوافذ المنبثقة ثم حاول مرة أخرى.");
        return;
    }

    function safe(value) {
        return String(value ?? "—").replace(/[&<>"']/g, function (char) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            }[char];
        });
    }

    const items = Array.isArray(invoice.items) ? invoice.items : [];

    const productsHTML = items.map(function (item) {

        const quantity = Number(item.quantity) || 0;
        const price = Number(item.unitPrice ?? item.price) || 0;

        return `
            <tr>
                <td>${safe(item.name)}</td>
                <td>${quantity}</td>
                <td>${safe(item.color)}</td>
                <td>${safe(item.size)}</td>
                <td>${safe(item.variant)}</td>
                <td>${(price * quantity).toFixed(2)} ج.م</td>
            </tr>
        `;

    }).join("");

    const savedStoreName = await getInvoiceStoreName();
    const companyName = safe(savedStoreName || invoice.companyName || "NEXORA AI");
    const companyLogo = invoice.companyLogo || "";

    
printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="ar" dir="rtl">
    <head>
        <meta charset="UTF-8">
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
        <title>فاتورة ${safe(invoice.invoiceNumber)}</title>

        <style>
            * {
                box-sizing: border-box;
            }

            html, body {
                margin: 0;
                padding: 0;
                width: 100%;
                min-width: 0;
                overflow-x: hidden;
            }

            body {
                padding: 10px;
                min-height: 100vh;
                background: #eef0f4;
                font-family: Arial, sans-serif;
                color: #172033;
            }

            .invoice {
                display: block;
                width: 100%;
                max-width: 1100px;
                min-width: 0;
                margin: 0 auto;
                padding: 22px;
                background: white;
                border: 2px solid #e9ae36;
                border-radius: 10px;
            }

            .top {
                position: relative;
                display: flex;
                justify-content: flex-end;
                align-items: center;
                gap: 15px;
                border-bottom: 2px solid #e9ae36;
                padding-bottom: 18px;
                margin-bottom: 20px;
            }

            .company {
                position: absolute;
                left: 50%;
                transform: translateX(-50%);
                text-align: center;
                flex: 1;
                min-width: 0;
            }

            .company h1 {
                margin: 8px 0;
                font-size: 28px;
                color: #172033;
                overflow-wrap: anywhere;
            }

            .logo {
                max-width: 85px;
                max-height: 65px;
                object-fit: contain;
            }

            .number {
                flex-shrink: 0;
                font-weight: bold;
                color: #9b6b0b;
                font-size: 14px;
            }

            .details {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 10px;
                margin-bottom: 18px;
            }

            .field {
                min-width: 0;
                padding: 10px;
                background: #f5f6f8;
                border-radius: 6px;
                border-right: 3px solid #e9ae36;
                font-size: 13px;
                overflow-wrap: anywhere;
            }

            .field strong {
                display: block;
                margin-bottom: 6px;
                color: #8a681e;
                font-size: 13px;
            }

            .table-wrap {
                width: 100%;
                max-width: 100%;
                overflow-x: auto;
                margin: 15px 0;
            }

            table {
                width: 100%;
                table-layout: fixed;
                border-collapse: collapse;
            }

            th, td {
                border: 1px solid #ddd;
                padding: 10px 5px;
                text-align: center;
                font-size: 13px;
                overflow-wrap: anywhere;
                word-break: break-word;
            }

            th {
                background: #172033;
                color: white;
            }

            th:nth-child(1) { width: 30%; }
            th:nth-child(2) { width: 12%; }
            th:nth-child(3) { width: 16%; }
            th:nth-child(4) { width: 14%; }
            th:nth-child(5) { width: 28%; }

            .totals {
                width: 300px;
                max-width: 100%;
                margin-right: auto;
                font-size: 16px;
            }

            .total {
                padding: 15px;
                background: #172033;
                color: #e9ae36;
                font-weight: bold;
                border-radius: 7px;
                font-size: 20px;
                overflow-wrap: anywhere;
            }

            .note {
                margin-top: 20px;
                padding: 12px;
                background: #f5f6f8;
                overflow-wrap: anywhere;
            }

            .actions {
                width: 100%;
                text-align: center;
                margin: 20px auto;
            }

            button {
                min-height: 42px;
                padding: 10px 18px;
                border: 1px solid #2bb6a4;
                border-radius: 10px;
                background: linear-gradient(135deg, #38c9b5, #239b91);
                color: #06221f;
                font: 700 14px/1.4 Tahoma, Arial, sans-serif;
                cursor: pointer;
                transition: 0.2s ease;
            }

            button:hover {
                background: linear-gradient(135deg, #56d8c6, #2bb6a4);
                border-color: #38c9b5;
                color: #041b19;
            }

            @media screen and (max-width: 600px) {
                body {
                    padding: 6px;
                }

                .invoice {
                    width: 100%;
                    max-width: none;
                    margin: 0;
                    padding: 10px;
                }

                .top {
                    flex-direction: row;
                    gap: 8px;
                    align-items: center;
                }

                .number {
                    font-size: 11px;
                }

                .company h1 {
                    font-size: 19px;
                }

                .logo {
                    max-width: 55px;
                    max-height: 45px;
                }

                .details {
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    gap: 7px;
                }

                .field {
                    padding: 8px 6px;
                    font-size: 12px;
                }

                .field strong {
                    font-size: 12px;
                }

                th, td {
                    padding: 7px 2px;
                    font-size: 10px;
                }

                .totals {
                    width: 100%;
                    max-width: 100%;
                }

                .total {
                    font-size: 17px;
                }

                .note {
                    font-size: 13px;
                }

                .actions button {
                    width: 100%;
                    max-width: 260px;
                }
            }

            @page {
                size: A4 landscape;
                margin: 8mm;
            }

            @media print {
                body {
                    padding: 0;
                    background: white;
                    overflow: visible;
                }

                .invoice {
                    width: 100%;
                    max-width: none;
                    padding: 12px;
                    border: 1px solid #e9ae36;
                    border-radius: 0;
                }

                .actions {
                    display: none;
                }
            }
        </style>

        </head>

        <body>

            <div class="invoice">

                <div class="top">

                    <div class="number">
                        رقم الفاتورة<br>
                        ${safe(invoice.invoiceNumber)}
                    </div>

                    <div class="company">

                        ${companyLogo
                            ? `<img class="logo" src="${safe(companyLogo)}">`
                            : ""
                        }

                        <h1>${companyName}</h1>

                        <div>فاتورة طلب عميل</div>

                    </div>

                </div>

                <div class="details">

                    <div class="field">
                        <strong>الاسم</strong>
                        ${safe(invoice.customerName)}
                    </div>

                    <div class="field">
                        <strong>المحافظة</strong>
                        ${safe(invoice.governorate)}
                    </div>

                    <div class="field">
                        <strong>المنطقة</strong>
                        ${safe(invoice.area || invoice.region || invoice.district)}
                    </div>

                    <div class="field">
                        <strong>العنوان</strong>
                        ${safe(invoice.address)}
                    </div>

                    <div class="field">
                        <strong>رقم الهاتف</strong>
                        ${safe(invoice.phone)}
                    </div>

                    <div class="field">
                        <strong>الرقم البديل</strong>
                        ${safe(invoice.alternatePhone)}
                    </div>

                </div>

                <div class="table-wrap">

                    <table>

                        <thead>
                            <tr>
                                <th>المنتج</th>
                                <th>الكمية</th>
                                <th>اللون</th>
                                <th>المقاس</th>
                                <th>المتغير</th>
                                <th>الإجمالي</th>
                            </tr>
                        </thead>

                        <tbody>

                            ${productsHTML || `
                                <tr>
                                    <td colspan="5">لا توجد منتجات</td>
                                </tr>
                            `}

                        </tbody>

                    </table>

                </div>

                <div class="totals">

                    <p>
                        الشحن:
                        ${Number(invoice.shipping || 0).toFixed(2)}
                        ج.م
                    </p>

                    <div class="total">
                        الإجمالي:
                        ${Number(invoice.total || 0).toFixed(2)}
                        ج.م
                    </div>

                </div>

                <div class="note">
                    <strong>ملاحظة:</strong>
                    ${safe(invoice.note)}
                </div>

            </div>

            <div class="actions">
                <button onclick="window.close()">
                    إغلاق الفاتورة
                </button>
            </div>

        </body>

        </html>
    `);

    
printWindow.document.close();

printWindow.addEventListener("load", function () {
    printWindow.scrollTo(0, 0);

    printWindow.document.documentElement.style.width = "100%";
    printWindow.document.body.style.width = "100%";
    printWindow.document.body.style.zoom = "1";
});

}


    // =====================================
    // 14. INVOICE EVENTS
    // =====================================

    
async function updateInvoiceStatus(invoiceId, status, control) {

    const allowed = ["pending", "paid", "unpaid", "cancelled"];
    const user = getInvoiceUser();
    const db = getInvoiceDatabase();
    const invoice = nexoraInvoices.find(function (item) {
        return item.id === invoiceId && user && item.userId === user.uid;
    });

    if (!invoice || !allowed.includes(status) || !db) {
        if (control) control.value = invoice ? (invoice.status || "pending") : "pending";
        alert("تعذر تحديث حالة الفاتورة. تحقق من الاتصال بالحساب.");
        return;
    }

    const previous = invoice.status || "pending";
    if (previous === status) return;

    if (control) control.disabled = true;

    try {
        if (!invoice.orderId) {
            throw new Error("بيانات ربط الفاتورة بالطلب غير مكتملة");
        }

        const updatedAt = new Date().toISOString();
        const invoiceRef = db.collection(INVOICES_COLLECTION).doc(invoiceId);
        const auditRef = db.collection("assistantActionLogs").doc();
        const batch = db.batch();
        batch.update(invoiceRef, { status: status, updatedAt: updatedAt });
        batch.set(auditRef, {
            userId: user.uid,
            actorUid: user.uid,
            actorType: "merchant",
            actionType: "manual_invoice_status_update",
            recordType: "invoice",
            operation: "set_status",
            invoiceId: invoiceId,
            customerName: invoice.customerName || "",
            previousValue: previous,
            status: status,
            changedCount: 1,
            matchedCount: 1,
            createdAt: updatedAt
        });
        await batch.commit();

        const currentUser = getInvoiceUser();
        if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
            return;
        }

        invoice.status = status;
        invoice.updatedAt = updatedAt;
        saveInvoicesLocally();
        renderInvoicesTable();

        if (window.NEXORA_FINANCE && typeof window.NEXORA_FINANCE.refresh === "function") {
            window.NEXORA_FINANCE.refresh();
        }
    } catch (error) {
        console.error("Invoice status update error:", error);
        if (control) {
            control.disabled = false;
            control.value = previous;
        }
        alert("فشل تحديث حالة الفاتورة: " + (error.message || "خطأ غير معروف"));
    }
}



async function updateInvoicesStatusByAssistant(options) {
    const allowed = ["pending", "paid", "unpaid"];
    const user = getInvoiceUser(), db = getInvoiceDatabase();
    const status = String(options && options.status || "");
    const customerName = String(options && options.customerName || "").trim();
    if (!user || !user.uid || !db || !allowed.includes(status)) return { ok: false, reason: "auth_or_status_invalid" };
    if (invoicesUserId !== user.uid) {
        invoicesUserId = user.uid;
        loadInvoicesLocally(user.uid);
        invoicesLoaded = false;
    }

    const normalizeName = value => String(value || "").normalize("NFKC")
        .replace(/[\u064B-\u065F\u0670]/g, "")
        .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
        .replace(/\s+/g, " ").trim().toLowerCase();

    try {
        // The invoice screen merges Firestore records with device-local invoices.
        // Search both sources so a visible local-only invoice is not reported missing.
        const snapshot = await db.collection(INVOICES_COLLECTION).where("userId", "==", user.uid).get();
        const cloudDocs = snapshot.docs.filter(doc => (doc.data() || {}).userId === user.uid);
        const cloudById = new Map(cloudDocs.map(doc => [String(doc.id), doc]));
        const local = Array.isArray(nexoraInvoices)
            ? nexoraInvoices.filter(item => item && item.userId === user.uid)
            : [];
        const records = new Map();

        cloudDocs.forEach(doc => records.set(String(doc.id), {
            id: String(doc.id), data: doc.data() || {}, doc
        }));
        local.forEach(invoice => {
            const id = String(invoice.id || "");
            if (!id) return;
            const existing = records.get(id);
            records.set(id, {
                id,
                data: existing ? existing.data : invoice,
                doc: existing ? existing.doc : null,
                localInvoice: invoice
            });
        });

        const allTargets = Array.from(records.values());
        const totalInvoices = allTargets.length;
        const governorate = String(options && options.governorate || "").trim();
        const currentStatus = String(options && options.currentStatus || "").trim();
        let afterGovernorate = allTargets;
        if (governorate) {
            const wantedGovernorate = normalizeName(governorate);
            afterGovernorate = allTargets.filter(record =>
                normalizeName(record.data.governorate || record.data.customerGovernorate || record.data.city || "") === wantedGovernorate
            );
        }
        let afterCurrentStatus = afterGovernorate;
        if (currentStatus) {
            afterCurrentStatus = afterGovernorate.filter(record =>
                String(record.data.status || "pending") === currentStatus
            );
        }
        let targets = afterCurrentStatus;
        let afterCustomer = targets;
        if (customerName) {
            const wanted = normalizeName(customerName);
            const exact = targets.filter(record =>
                normalizeName(record.data.customerName || record.data.customer || record.data.name) === wanted
            );
            if (exact.length) afterCustomer = exact;
            else {
                const partial = targets.filter(record =>
                    normalizeName(record.data.customerName || record.data.customer || record.data.name).includes(wanted)
                );
                const names = [...new Set(partial.map(record =>
                    String(record.data.customerName || record.data.customer || record.data.name || "").trim()
                ).filter(Boolean))];
                if (names.length > 1) return { ok: false, reason: "ambiguous_customer", candidates: names.slice(0, 8) };
                afterCustomer = partial;
            }
        }
        targets = afterCustomer;
        const counts = {
            total: totalInvoices,
            afterGovernorate: afterGovernorate.length,
            excludedByGovernorate: totalInvoices - afterGovernorate.length,
            afterCurrentStatus: afterCurrentStatus.length,
            excludedByCurrentStatus: afterGovernorate.length - afterCurrentStatus.length,
            matched: targets.length,
            excludedByCustomer: afterCurrentStatus.length - targets.length
        };
        if (!targets.length) return { ok: false, reason: "no_matching_invoices", counts };

        // Before changing any local-only record, persist it to Firestore.
        for (const record of targets) {
            if (!record.doc) {
                const invoice = record.localInvoice;
                if (!invoice || invoice.syncPending === true) {
                    const synced = await saveInvoiceToFirebase(invoice);
                    if (!synced.synced) return { ok: false, reason: "invoice_sync_failed", detail: synced.reason || "unknown" };
                } else {
                    const synced = await saveInvoiceToFirebase(invoice);
                    if (!synced.synced) return { ok: false, reason: "invoice_sync_failed", detail: synced.reason || "unknown" };
                }
                const persisted = await db.collection(INVOICES_COLLECTION).doc(record.id).get();
                if (!persisted.exists || (persisted.data() || {}).userId !== user.uid) {
                    return { ok: false, reason: "invoice_sync_verification_failed" };
                }
                record.doc = persisted;
                record.data = persisted.data() || {};
            }
        }

        const changed = targets.filter(record => String(record.data.status || "pending") !== status);
        if (!changed.length) return { ok: true, changed: 0, matched: targets.length, status, auditLogged: false, counts };

        const batchCount = Math.ceil(changed.length / 449);
        for (let i = 0; i < changed.length; i += 449) {
            const currentUser = getInvoiceUser();
            if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
                return { ok: false, reason: "account_changed_before_commit" };
            }
            const chunk = changed.slice(i, i + 449);
            const batch = db.batch();
            const auditRef = db.collection("assistantActionLogs").doc();
            const updatedAt = firebase.firestore.FieldValue.serverTimestamp();
            chunk.forEach(record => batch.update(record.doc.ref, { status, updatedAt }));
            batch.set(auditRef, {
                userId: user.uid,
                actionType: "invoice_status_bulk_update",
                status,
                customerName: customerName || null,
                governorate: governorate || null,
                currentStatus: currentStatus || null,
                matchedCount: targets.length,
                changedCount: chunk.length,
                invoiceIds: chunk.map(record => record.id),
                batchNumber: Math.floor(i / 449) + 1,
                batchCount,
                createdAt: updatedAt
            });
            await batch.commit();
        }

        const currentUser = getInvoiceUser();
        if (!currentUser || currentUser.uid !== user.uid || invoicesUserId !== user.uid) {
            return { ok: false, reason: "account_changed_after_update" };
        }
        const reloaded = await loadInvoicesFromFirebase();
        if (!reloaded) return { ok: false, reason: "verification_reload_failed" };
        const updatedIds = new Set(changed.map(record => record.id));
        const verified = nexoraInvoices.filter(invoice => updatedIds.has(String(invoice.id)) && invoice.status === status);
        if (verified.length !== changed.length) return { ok: false, reason: "verification_mismatch" };

        renderInvoicesTable();
        if (window.NEXORA_FINANCE && typeof window.NEXORA_FINANCE.refresh === "function") window.NEXORA_FINANCE.refresh();
        return { ok: true, changed: changed.length, matched: targets.length, status, auditLogged: true, counts };
    } catch (error) {
        console.error("Assistant invoice status update failed:", error);
        return { ok: false, reason: error.message || "firebase_update_failed" };
    }
}
function attachInvoiceEvents() {

    const root = document.getElementById("nexoraInvoicesSection");

    if (!root || root.dataset.invoiceEventsAttached === "yes") return;

    root.dataset.invoiceEventsAttached = "yes";

    root.addEventListener("input", function (event) {

        if (event.target.matches("#invoiceSearch")) {
            renderInvoicesTable();
        }

    });

    root.addEventListener("change", function (event) {

        const statusControl = event.target.closest("[data-invoice-status]");
        if (statusControl) {
            updateInvoiceStatus(statusControl.getAttribute("data-invoice-status"), statusControl.value, statusControl);
            return;
        }

        if (event.target.matches(
            "#invoiceGovernorateFilter, #invoiceAreaFilter, #invoiceDateFrom, #invoiceDateTo, #invoiceStatusFilter"
        )) {
            renderInvoicesTable();
        }

    });

    root.addEventListener("click", function (event) {

        if (event.target.closest("#invoiceResetFilters")) {

            root.querySelector("#invoiceSearch").value = "";
            root.querySelector("#invoiceGovernorateFilter").value = "";
            root.querySelector("#invoiceAreaFilter").value = "";
            root.querySelector("#invoiceDateFrom").value = "";
            root.querySelector("#invoiceDateTo").value = "";
            root.querySelector("#invoiceStatusFilter").value = "";

            renderInvoicesTable();
            return;
        }

        if (event.target.closest("#invoiceDownloadPdf")) {
            exportInvoicesToPDF();
            return;
        }

        if (event.target.closest("#invoiceExportExcel")) {
            exportInvoicesToExcel();
            return;
        }

        if (event.target.closest("#invoicePrintDirect")) {
            printInvoicesDirectly();
            return;
        }

        const button = event.target.closest("[data-invoice-action]");

        if (!button) return;

        const invoiceId = button.dataset.invoiceId;

        if (button.dataset.invoiceAction === "delete") {
            deleteInvoice(invoiceId);
            return;
        }

        if (button.dataset.invoiceAction === "view") {
            viewInvoice(invoiceId);
            return;
        }

    });

}
async function exportInvoicesToExcel() {

    if (typeof XLSX === "undefined") {
        alert("مكتبة Excel لم يتم تحميلها. تأكد من اتصال الإنترنت.");
        return;
    }

    const invoices = nexoraInvoices;

    if (!invoices.length) {
        alert("لا توجد فواتير للتصدير.");
        return;
    }

    const storeName = await getInvoiceStoreName();
    const headers = ["العميل", "المحافظة", "رقم الهاتف", "المنتج", "الشحن", "الإجمالي", "ملاحظة"];
    const rows = invoices.map(function (invoice) {
        const products = (invoice.items || []).map(item => item.name + " × " + (item.quantity || 1)).join(" - ");
        return [invoice.customerName || "", invoice.governorate || "", invoice.phone || "", products, Number(invoice.shipping || 0), Number(invoice.total || 0), invoice.note || ""];
    });
    const worksheet = XLSX.utils.aoa_to_sheet([[storeName], [], headers, ...rows]);
    worksheet["!merges"] = [XLSX.utils.decode_range("A1:G1")];
    worksheet["!rows"] = [{ hpt: 38 }, { hpt: 10 }];
    worksheet["A1"].s = {
        font: { name: "Arial", sz: 26, bold: true, color: { rgb: "B98520" } },
        alignment: { horizontal: "center", vertical: "center" }
    };

    worksheet["!cols"] = [
        { wch: 25 },
        { wch: 18 },
        { wch: 18 },
        { wch: 35 },
        { wch: 12 },
        { wch: 15 },
        { wch: 30 }
    ];

    const workbook = XLSX.utils.book_new();

    XLSX.utils.book_append_sheet(
        workbook,
        worksheet,
        "الفواتير"
    );

    XLSX.writeFile(
        workbook,
        "NEXORA-Invoices.xlsx"
    );
}



async function exportInvoicesToPDF() {

    if (typeof html2canvas === "undefined" ||
        !window.jspdf ||
        !window.jspdf.jsPDF) {
        alert("مكتبات PDF لم يتم تحميلها. تأكد من اتصال الإنترنت.");
        return;
    }

    if (!nexoraInvoices.length) {
        alert("لا توجد فواتير للتصدير.");
        return;
    }

    const { jsPDF } = window.jspdf;

    const pdf = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4"
    });

    const storeName = await getInvoiceStoreName();
    const invoices = nexoraInvoices;

    function escapeHTML(value) {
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

    function invoiceCard(invoice) {
        const items = (invoice.items || []).map(function (item) {
            return `<tr>
                <td>${escapeHTML(item.name || "منتج")}</td>
                <td>${escapeHTML(item.color || "—")}</td>
                <td>${escapeHTML(item.size || "—")}</td>
                <td>${escapeHTML(item.quantity || 1)}</td>
            </tr>`;
        }).join("");
        const productsTotal = invoiceNumberValue(invoice.productsTotal) ||
            (invoice.items || []).reduce((sum, item) => sum + invoiceNumberValue(item.price) * invoiceNumberValue(item.quantity || 1), 0);
        return `
            <div style="height:238px;box-sizing:border-box;border:2px solid #d6a43a;border-radius:10px;padding:8px 14px;direction:rtl;text-align:right;color:#172033;background:#fff;font-family:Arial,Tahoma,sans-serif;overflow:hidden;">
                <div style="text-align:center;font-size:21px;font-weight:bold;color:#b98520;margin-bottom:2px;">${escapeHTML(storeName || "NEXORA AI")}</div>
                <div style="text-align:center;font-size:11px;margin-bottom:5px;">فاتورة</div>
                <div style="display:flex;justify-content:space-between;gap:12px;font-size:11px;font-weight:bold;border-bottom:1px solid #ddd;padding-bottom:4px;margin-bottom:5px;">
                    <span>رقم الفاتورة: ${escapeHTML(invoice.invoiceNumber || invoice.id || "-")}</span>
                    <span>العميل: ${escapeHTML(invoice.customerName || "-")}</span>
                </div>
                <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:4px 10px;font-size:10px;line-height:1.35;margin-bottom:5px;">
                    <div><b>الهاتف:</b> ${escapeHTML(invoice.phone || "-")}</div>
                    <div><b>المحافظة:</b> ${escapeHTML(invoice.governorate || "-")}</div>
                    <div><b>المنطقة:</b> ${escapeHTML(invoice.area || "-")}</div>
                    <div style="grid-column:1/-1"><b>العنوان:</b> ${escapeHTML(invoice.address || "-")}</div>
                </div>
                <table style="width:100%;border-collapse:collapse;font-size:10px;text-align:center;margin-bottom:5px;">
                    <thead><tr style="background:#f4f0e7;">
                        <th style="border:1px solid #ddd;padding:3px;">المنتج</th>
                        <th style="border:1px solid #ddd;padding:3px;">اللون</th>
                        <th style="border:1px solid #ddd;padding:3px;">المقاس</th>
                        <th style="border:1px solid #ddd;padding:3px;">الكمية</th>
                    </tr></thead>
                    <tbody>${items || '<tr><td colspan="4" style="border:1px solid #ddd;padding:3px;">لا توجد منتجات</td></tr>'}</tbody>
                </table>
                <div style="display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:6px;font-size:10px;text-align:center;margin-bottom:4px;">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;border:1px solid #ddd;border-radius:5px;padding:4px;"><b>سعر المنتجات</b><strong>${productsTotal.toFixed(2)} ج.م</strong></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;border:1px solid #ddd;border-radius:5px;padding:4px;"><b>الشحن</b><strong>${invoiceNumberValue(invoice.shipping).toFixed(2)} ج.م</strong></div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;border:2px solid #d6a43a;border-radius:5px;padding:3px;background:#fffaf0;"><b>الإجمالي</b><strong style="font-size:12px;color:#9b6a0b;">${invoiceNumberValue(invoice.total).toFixed(2)} ج.م</strong></div>
                </div>
                <div style="font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"><b>ملاحظات:</b> ${escapeHTML(invoice.note || "—")}</div>
            </div>
        `;
    }

    const pageWidth = 1122;
    const pageHeight = 794;

    const container = document.createElement("div");

    container.style.cssText = `
        position:fixed;
        left:-12000px;
        top:0;
        width:${pageWidth}px;
        height:${pageHeight}px;
        background:#ffffff;
        padding:18px;
        box-sizing:border-box;
        display:flex;
        flex-direction:column;
        gap:12px;
        direction:rtl;
    `;

    document.body.appendChild(container);

    try {

        for (let i = 0; i < invoices.length; i += 3) {

            container.innerHTML = invoices
                .slice(i, i + 3)
                .map(invoiceCard)
                .join("");

            const canvas = await html2canvas(container, {
                scale: 2,
                backgroundColor: "#ffffff",
                useCORS: true,
                logging: false
            });

            if (i > 0) {
                pdf.addPage("a4", "landscape");
            }

            const image = canvas.toDataURL("image/jpeg", 0.95);

            pdf.addImage(
                image,
                "JPEG",
                0,
                0,
                297,
                210
            );
        }

        pdf.save("NEXORA-Invoices.pdf");

    } catch (error) {

        console.error("PDF export error:", error);
        alert("حصل خطأ أثناء إنشاء ملف PDF.");

    } finally {

        container.remove();

    }
}


    

// =====================================

async function printInvoicesDirectly() {
    const userAtStart = getInvoiceUser();
    if (!userAtStart || !userAtStart.uid || userAtStart.uid !== invoicesUserId) { alert("انتهت جلسة الحساب. سجّل الدخول مرة أخرى."); return; }
    const invoices = nexoraInvoices.filter(invoice => invoice && invoice.userId === userAtStart.uid).slice();
    if (!invoices.length) { alert("لا توجد فواتير للطباعة."); return; }
    const printWindow = window.open("", "_blank");
    if (!printWindow) { alert("المتصفح منع فتح نافذة الطباعة. اسمح بالنوافذ المنبثقة ثم حاول مرة أخرى."); return; }
    const storeName = await getInvoiceStoreName();
    const currentUser = getInvoiceUser();
    if (!currentUser || currentUser.uid !== userAtStart.uid || invoicesUserId !== userAtStart.uid) {
        printWindow.close();
        alert("تم تغيير الحساب. أعد تحميل الفواتير قبل الطباعة.");
        return;
    }
    function safe(value) { return String(value ?? "-").replace(/[&<>"']/g, char => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[char])); }
    function card(invoice) {
        const productsTotal = invoiceNumberValue(invoice.productsTotal) ||
            (invoice.items || []).reduce((sum, item) => sum + invoiceNumberValue(item.price) * invoiceNumberValue(item.quantity || 1), 0);
        const rows = (invoice.items || []).map(item => '<tr><td>' + safe(item.name || "منتج") +
            '</td><td>' + safe(item.color || "—") + '</td><td>' + safe(item.size || "—") +
            '</td><td>' + safe(item.quantity || 1) + '</td></tr>').join("");
        return '<article class="invoice-card"><div class="brand">' + safe(storeName || "NEXORA AI") +
            '</div><div class="subtitle">فاتورة</div><div class="invoice-top"><span>رقم الفاتورة: ' +
            safe(invoice.invoiceNumber || invoice.id || "-") + '</span><span>العميل: ' + safe(invoice.customerName || "-") +
            '</span></div><div class="details"><div><b>الهاتف:</b> ' + safe(invoice.phone || "-") +
            '</div><div><b>المحافظة:</b> ' + safe(invoice.governorate || "-") +
            '</div><div><b>المنطقة:</b> ' + safe(invoice.area || "-") +
            '</div><div class="address"><b>العنوان:</b> ' + safe(invoice.address || "-") +
            '</div></div><table class="products-table"><thead><tr><th>المنتج</th><th>اللون</th><th>المقاس</th><th>الكمية</th></tr></thead><tbody>' +
            (rows || '<tr><td colspan="4">لا توجد منتجات</td></tr>') +
            '</tbody></table><div class="totals"><div><b>سعر المنتجات</b><strong>' + productsTotal.toFixed(2) +
            ' ج.م</strong></div><div><b>الشحن</b><strong>' + invoiceNumberValue(invoice.shipping).toFixed(2) +
            ' ج.م</strong></div><div class="grand-total"><b>الإجمالي</b><strong>' +
            invoiceNumberValue(invoice.total).toFixed(2) + ' ج.م</strong></div></div><div class="note"><b>ملاحظات:</b> ' +
            safe(invoice.note || "—") + '</div></article>';
    }

    const pages = [];
    for (let i = 0; i < invoices.length; i += 3) {
        const latestUser = getInvoiceUser();
        if (!latestUser || latestUser.uid !== userAtStart.uid || invoicesUserId !== userAtStart.uid) { printWindow.close(); alert("تم تغيير الحساب. أعد تحميل الفواتير قبل الطباعة."); return; }
        pages.push('<section class="print-page">' + invoices.slice(i, i + 3).map(card).join("") + '</section>');
    }
    printWindow.document.write(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>NEXORA - طباعة الفواتير</title><style>
    @page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}html,body{margin:0;padding:0;font-family:Arial,Tahoma,sans-serif;color:#172033;direction:rtl}
    .print-page{height:194mm;display:flex;flex-direction:column;gap:2mm;page-break-after:always;break-after:page;overflow:hidden}.print-page:last-child{page-break-after:auto;break-after:auto}
    .invoice-card{height:63mm;min-height:63mm;max-height:63mm;border:2px solid #d6a43a;border-radius:10px;padding:2.5mm 5mm;overflow:hidden;background:#fff}
    .brand{text-align:center;font-size:18px;font-weight:bold;color:#b98520;margin-bottom:.5mm}.subtitle{text-align:center;font-size:10px;margin-bottom:1mm}
    .invoice-top{display:flex;justify-content:space-between;gap:3mm;font-size:10px;font-weight:bold;border-bottom:1px solid #ddd;padding-bottom:1mm;margin-bottom:1mm}
    .details{display:grid;grid-template-columns:1fr 1fr 1fr;gap:.7mm 3mm;font-size:9px;line-height:1.25}.address{grid-column:1/-1}
    .products-table{width:100%;border-collapse:collapse;text-align:center;font-size:9px;margin:1mm 0}
    .products-table th,.products-table td{border:1px solid #ddd;padding:.6mm 1mm}
    .products-table th{background:#f4f0e7}
    .totals{display:grid;grid-template-columns:1fr 1fr 1.15fr;gap:2mm;text-align:center;font-size:9px;margin:1mm 0}
    .totals>div{display:flex;justify-content:space-between;align-items:center;gap:2mm;border:1px solid #ddd;border-radius:4px;padding:1mm}.totals .grand-total{border:2px solid #d6a43a;background:#fffaf0}
    .grand-total strong{font-size:11px;color:#9b6a0b}.note{font-size:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    @media screen{body{background:#e9edf3;padding:8mm}.print-page{background:white;padding:0 2mm;margin:0 auto 8mm;max-width:281mm;box-shadow:0 1px 8px #bbb}}
    </style></head><body>${pages.join("")}<script>window.addEventListener("load",function(){window.focus();window.print();});</script></body></html>`);
    printWindow.document.close();
}

    // 14-A. INVOICE SECTION HTML
    // =====================================

    const INVOICE_SECTION_TEMPLATE = `
        <div class="nexora-invoices">

            <div class="section-heading">
                <div>
                    <h3>إدارة الفواتير</h3>
                    <p>مركز متابعة وإدارة فواتير متجرك</p>
                </div>
            </div>

            <div class="invoice-summary">

                <div class="invoice-summary-card">
                    <span>عدد الفواتير</span>
                    <strong id="invoiceCount">0</strong>
                </div>

                <div class="invoice-summary-card">
                    <span>إجمالي المبيعات</span>
                    <strong id="invoiceSalesTotal">0.00 ج.م</strong>
                </div>

                <div class="invoice-summary-card">
                    <span>الفواتير المدفوعة</span>
                    <strong id="invoicePaidCount">0</strong>
                </div>

                <div class="invoice-summary-card">
                    <span>الفواتير المعلقة</span>
                    <strong id="invoicePendingCount">0</strong>
                </div>

            </div>

            <div class="invoice-toolbar">

                <input
                    id="invoiceSearch"
                    type="search"
                    placeholder="ابحث برقم الفاتورة أو العميل أو الهاتف"
                >

                <select id="invoiceGovernorateFilter">
                    <option value="">كل المحافظات</option>
                </select>

                <select id="invoiceAreaFilter">
                    <option value="">كل المناطق</option>
                </select>

                <input
                    id="invoiceDateFrom"
                    type="date"
                    aria-label="من تاريخ"
                >

                <input
                    id="invoiceDateTo"
                    type="date"
                    aria-label="إلى تاريخ"
                >

                <select id="invoiceStatusFilter">
                    <option value="">كل الحالات</option>
                    <option value="pending">قيد الانتظار</option>
                    <option value="paid">مدفوعة</option>
                    <option value="unpaid">غير مدفوعة</option>
                    <option value="cancelled">ملغاة</option>
                </select>

                <button type="button" id="invoiceResetFilters">
                    إعادة ضبط الفلاتر
                </button>

            </div>

            <div class="invoice-table-wrapper">

                <table class="invoice-table">

                    <thead>
                        <tr>
                            <th>رقم الفاتورة</th>
                            <th>العميل</th>
                            <th>المحافظة</th>
                            <th>المنطقة</th>
                            <th>الإجمالي</th>
                            <th>التاريخ</th>
                            <th>الحالة</th>
                            <th>الإجراءات</th>
                        </tr>
                    </thead>

                    <tbody id="invoicesTableBody"></tbody>

                </table>

                <div id="invoiceEmptyState" hidden>
                    لا توجد فواتير لعرضها حاليًا.
                </div>

            </div>

            <div class="invoice-export-actions">

                <button type="button" id="invoiceDownloadPdf">
                    تحميل ملف الفواتير PDF
                </button>

                <button type="button" id="invoiceExportExcel">
                    تصدير Excel
                </button>

                <button type="button" id="invoicePrintDirect">
                    طباعة مباشرة
                </button>

            </div>

        </div>
    `;

   
// =====================================
// INVOICE RECOVERY FROM EXISTING ORDERS
// =====================================

async function restoreInvoicesFromOrders() {

    const user = getInvoiceUser();

    if (!user || !user.uid) return false;

    try {

        // قراءة الطلبات المحلية
        let localOrders = [];

        if (typeof loadOrdersFromLocal === "function") {
            localOrders = loadOrdersFromLocal(user.uid) || [];
        }

        // قراءة الطلبات السحابية
        let cloudOrders = [];

        const db = getInvoiceDatabase();

        if (db) {

            try {

                const snapshot = await db
                    .collection("orders")
                    .where("userId", "==", user.uid)
                    .get();

                snapshot.forEach(function (doc) {

                    const data = doc.data();

                    if (data.userId === user.uid) {
                        cloudOrders.push({
                            ...data,
                            id: doc.id
                        });
                    }

                });

            } catch (error) {

                console.warn(
                    "Could not load cloud orders for invoice recovery:",
                    error
                );

            }
        }

        // دمج الطلبات بدون تكرار
        const ordersMap = new Map();

        localOrders.forEach(function (order) {

            if (order && order.id && order.userId === user.uid) {
                ordersMap.set(String(order.id), order);
            }

        });

        cloudOrders.forEach(function (order) {

            if (order && order.id && order.userId === user.uid) {
                ordersMap.set(String(order.id), order);
            }

        });

        const allOrders = Array.from(ordersMap.values());

        let restoredCount = 0;

        // إنشاء الفواتير الناقصة فقط
        for (const order of allOrders) {

            if (getInvoiceUser()?.uid !== user.uid) {
                return false;
            }

            // Respect an intentional invoice deletion; do not recreate it on every render.
            if (order.invoiceDeleted === true) continue;

            const result = await createInvoiceFromOrder(order);

            if (result.ok && result.created) {
                restoredCount++;
            }

        }

        console.log(
            "Invoice recovery finished. Restored:",
            restoredCount
        );

        return true;

    } catch (error) {

        console.error("Invoice recovery error:", error);

        return false;
    }
}

    // =====================================
    // 15. RENDER INVOICES SECTION
    // =====================================

    async function renderInvoicesSection() {

        const root = document.getElementById("nexoraInvoicesSection");

        if (!root) return;

        const user = getInvoiceUser();

        if (!user) return;

        if (invoicesUserId !== user.uid) {

            invoicesUserId = user.uid;

            loadInvoicesLocally(user.uid);

            invoicesLoaded = false;
        }

        if (!root.innerHTML.trim()) {
            root.innerHTML = INVOICE_SECTION_TEMPLATE;
        }

        attachInvoiceEvents();

        
if (!invoicesLoaded) {
    await loadInvoicesFromFirebase();
}

await restoreInvoicesFromOrders();

renderInvoicesTable();

    }

    // =====================================
    // 16. PUBLIC API
    // =====================================

    window.NEXORA_INVOICES = {

        createFromOrder: createInvoiceFromOrder,

        load: loadInvoicesFromFirebase,

        render: renderInvoicesSection,

        getAll: function () {
            return nexoraInvoices.slice();
        },

        updateStatusByAssistant: updateInvoicesStatusByAssistant

    };

})();
