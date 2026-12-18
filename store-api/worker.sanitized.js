
/* =====================================
NEXORA STORE API
VERSION 2.5.2
NX-STORE-API-011
===================================== */

const FIREBASE_WEB_API_KEY = "__REDACTED_FIREBASE_WEB_API_KEY__";

const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization"
};

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            ...corsHeaders,
            "Content-Type": "application/json; charset=utf-8"
        }
    });
}

let cachedToken = null;
let tokenExpiry = 0;

function base64url(value) {
    const bytes = new TextEncoder().encode(value);
    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }

    return btoa(binary)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
}

function base64urlBytes(bytes) {
    let binary = "";

    for (const byte of bytes) {
        binary += String.fromCharCode(byte);
    }

    return btoa(binary)
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/g, "");
}

/* FIREBASE SERVICE AUTH */

async function createFirebaseToken(env) {
    if (cachedToken && Date.now() < tokenExpiry) {
        return cachedToken;
    }

    const email = env.FIREBASE_CLIENT_EMAIL;
    const privateKey = env.FIREBASE_PRIVATE_KEY;
    const projectId = env.FIREBASE_PROJECT_ID;

    if (!email || !privateKey || !projectId) {
        throw new Error("Firebase credentials missing");
    }

    const now = Math.floor(Date.now() / 1000);

    const header = base64url(JSON.stringify({
        alg: "RS256",
        typ: "JWT"
    }));

    const payload = base64url(JSON.stringify({
        iss: email,
        sub: email,
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
        scope: "https://www.googleapis.com/auth/datastore"
    }));

    const unsignedToken = `${header}.${payload}`;

    const pem = privateKey
        .replace(/\\n/g, "\n")
        .replace(/-----BEGIN PRIVATE KEY-----/g, "")
        .replace(/-----END PRIVATE KEY-----/g, "")
        .replace(/\s/g, "");

    const keyBytes = Uint8Array.from(
        atob(pem),
        char => char.charCodeAt(0)
    );

    const cryptoKey = await crypto.subtle.importKey(
        "pkcs8",
        keyBytes,
        {
            name: "RSASSA-PKCS1-v1_5",
            hash: "SHA-256"
        },
        false,
        ["sign"]
    );

    const signature = await crypto.subtle.sign(
        "RSASSA-PKCS1-v1_5",
        cryptoKey,
        new TextEncoder().encode(unsignedToken)
    );

    const assertion =
        `${unsignedToken}.${base64urlBytes(new Uint8Array(signature))}`;

    const response = await fetch(
        "https://oauth2.googleapis.com/token",
        {
            method: "POST",
            headers: {
                "Content-Type": "application/x-www-form-urlencoded"
            },
            body: new URLSearchParams({
                grant_type:
                    "urn:ietf:params:oauth:grant-type:jwt-bearer",
                assertion
            })
        }
    );

    if (!response.ok) {
        throw new Error("Firebase service authentication failed");
    }

    const result = await response.json();

    cachedToken = result.access_token;
    tokenExpiry = Date.now() + 3500000;

    return cachedToken;
}

/* VERIFY FIREBASE USER */

async function verifyFirebaseUser(request, env) {
    const authorization =
        request.headers.get("Authorization") || "";

    if (!authorization.startsWith("Bearer ")) {
        return null;
    }

    const idToken = authorization.slice(7).trim();

    if (!idToken || !FIREBASE_WEB_API_KEY) {
        return null;
    }

    let response;

    try {
        response = await fetch(
            `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_WEB_API_KEY)}`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ idToken })
            }
        );
    } catch (error) {
        console.error(
            "Firebase user network error:",
            error.message
        );
        return null;
    }

    if (!response.ok) {
        return null;
    }

    const result = await response.json();
    const user = result.users?.[0];

    if (!user || user.disabled) {
        return null;
    }

    return {
        uid: user.localId,
        email: user.email || null,
        emailVerified: user.emailVerified === true
    };
}

/* FIRESTORE HELPERS */

function firestoreDocumentName(path, env) {
    return `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${path}`;
}

function firestoreBase(env) {
    return `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents`;
}

async function firestoreRequest(path, env, options = {}) {
    const token = await createFirebaseToken(env);

    const endpoint = path.startsWith(":")
        ? `${firestoreBase(env)}${path}`
        : `${firestoreBase(env)}/${path}`;

    return fetch(endpoint, {
        ...options,
        headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });
}

async function getFirestoreDocument(path, env) {
    const response = await firestoreRequest(path, env);

    if (response.status === 404) {
        return null;
    }

    if (!response.ok) {
        throw new Error("Firestore read failed");
    }

    return response.json();
}

function stringField(value) {
    return {
        stringValue: String(value ?? "")
    };
}

/* FIRESTORE VALUE READER */

function readFirestoreValue(value) {
    if (!value) return null;

    if (value.stringValue !== undefined) {
        return value.stringValue;
    }

    // Firestore REST represents Timestamp fields as timestampValue.
    // Preserve the ISO-8601 value so assistant date filters can parse it.
    if (value.timestampValue !== undefined) {
        return value.timestampValue;
    }

    if (value.integerValue !== undefined) {
        return Number(value.integerValue);
    }

    if (value.doubleValue !== undefined) {
        return Number(value.doubleValue);
    }

    if (value.booleanValue !== undefined) {
        return value.booleanValue;
    }

    if (value.arrayValue) {
        return (value.arrayValue.values || [])
            .map(readFirestoreValue);
    }

    if (value.mapValue) {
        const result = {};

        for (const [key, item] of Object.entries(
            value.mapValue.fields || {}
        )) {
            result[key] = readFirestoreValue(item);
        }

        return result;
    }

    return null;
}

/* FIRESTORE VALUE WRITER */

function toFirestoreValue(value) {
    if (value === null || value === undefined) {
        return { nullValue: null };
    }

    if (typeof value === "string") {
        return { stringValue: value };
    }

    if (typeof value === "boolean") {
        return { booleanValue: value };
    }

    if (typeof value === "number") {
        if (!Number.isFinite(value)) {
            throw new Error("Invalid number");
        }

        return Number.isInteger(value)
            ? { integerValue: String(value) }
            : { doubleValue: value };
    }

    if (Array.isArray(value)) {
        return {
            arrayValue: {
                values: value.map(toFirestoreValue)
            }
        };
    }

    if (typeof value === "object") {
        const fields = {};

        for (const [key, item] of Object.entries(value)) {
            fields[key] = toFirestoreValue(item);
        }

        return {
            mapValue: { fields }
        };
    }

    throw new Error("Unsupported Firestore value");
}

function toFirestoreFields(object) {
    const fields = {};

    for (const [key, value] of Object.entries(object)) {
        fields[key] = toFirestoreValue(value);
    }

    return fields;
}

/* READ MERCHANT ACCOUNT */

async function getMerchantAccount(uid, env) {
    const document = await getFirestoreDocument(
        `users/${encodeURIComponent(uid)}`,
        env
    );

    if (!document) return null;

    const fields = document.fields || {};

    return {
        uid,
        name: fields.name?.stringValue || "",
        email: fields.email?.stringValue || "",
        status: fields.status?.stringValue || "pending"
    };
}

/* READ MERCHANT STORE - FIXED SHIPPING */

async function getMerchantStore(uid, env) {
    const document = await getFirestoreDocument(
        `merchantStores/${encodeURIComponent(uid)}`,
        env
    );

    if (!document) return null;

    const fields = document.fields || {};

    let shippingRates = readFirestoreValue(
        fields.shippingRates
    );

    if (typeof shippingRates === "string") {
        try {
            shippingRates = JSON.parse(shippingRates);
        } catch {
            shippingRates = {};
        }
    }

    if (
        !shippingRates ||
        typeof shippingRates !== "object" ||
        Array.isArray(shippingRates)
    ) {
        shippingRates = {};
    }

    return {
        uid,
        slug: fields.slug?.stringValue || "",
        storeName: fields.storeName?.stringValue || "",
        welcomeMessage:
            fields.welcomeMessage?.stringValue || "",
        coverImage: fields.coverImage?.stringValue || "",
        shippingRates,
        createdAt: fields.createdAt?.stringValue || "",
        updatedAt: fields.updatedAt?.stringValue || ""
    };
}

/* VALIDATE STORE SLUG */

function isValidSlug(slug) {
    return (
        typeof slug === "string" &&
        /^[a-z0-9-]{3,40}$/.test(slug)
    );
}

/* READ MERCHANT PRODUCTS */

async function getMerchantProducts(uid, env) {
    const response = await firestoreRequest(
        ":runQuery",
        env,
        {
            method: "POST",
            body: JSON.stringify({
                structuredQuery: {
                    from: [
                        { collectionId: "products" }
                    ],
                    where: {
                        fieldFilter: {
                            field: { fieldPath: "userId" },
                            op: "EQUAL",
                            value: { stringValue: uid }
                        }
                    }
                }
            })
        }
    );

    if (!response.ok) {
        console.error(
            "Merchant products read failed:",
            response.status
        );

        throw new Error("Could not read merchant products");
    }

    const results = await response.json();

    return results
        .filter(item => item.document)
        .map(item => {
            const document = item.document;
            const fields = document.fields || {};

            const stock = Number(
                readFirestoreValue(fields.stock) || 0
            );

            const active =
                readFirestoreValue(fields.active) === true;

            return {
                id: document.name.split("/").pop(),
                name: readFirestoreValue(fields.name) || "",
                description:
                    readFirestoreValue(fields.description) || "",
                price: Number(
                    readFirestoreValue(fields.price) || 0
                ),
                category:
                    readFirestoreValue(fields.category) || "",
                featured:
                    readFirestoreValue(fields.featured) === true,
                images:
                    readFirestoreValue(fields.images) || [],
                colors:
                    readFirestoreValue(fields.colors) || [],
                sizes:
                    readFirestoreValue(fields.sizes) || [],
                available: active && stock > 0
            };
        })
        // Never expose draft, disabled, or out-of-stock products on the public storefront.
        .filter(product => product.available);
}


/* AUTHENTICATED ASSISTANT SNAPSHOT — READ-ONLY, TENANT-SCOPED */
async function getMerchantAssistantCollection(collection, uid, env) {
    const allowedFields = {
        products: ["name", "description", "price", "costPrice", "stock", "active", "category", "sku", "createdAt", "updatedAt"],
        orders: ["customerName", "phone", "customerPhone", "customerId", "customer", "governorate", "customerGovernorate", "city", "address", "orderNumber", "status", "product", "quantity", "price", "shipping", "productsTotal", "total", "items", "createdAt", "created_at", "date", "orderDate", "timestamp", "updatedAt"],
        invoices: ["customerName", "phone", "customerPhone", "customerId", "customer", "governorate", "customerGovernorate", "city", "orderId", "invoiceNumber", "status", "total", "items", "date", "createdAt", "updatedAt", "paidAt"],
        expenses: ["title", "description", "category", "amount", "date", "createdAt"]
    };
    if (!Object.prototype.hasOwnProperty.call(allowedFields, collection)) throw new Error("Unsupported assistant collection");
    const response = await firestoreRequest(":runQuery", env, {
        method: "POST",
        body: JSON.stringify({ structuredQuery: {
            from: [{ collectionId: collection }],
            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: uid } } },
            limit: 1001
        } })
    });
    if (!response.ok) throw new Error("Could not read merchant " + collection);
    const results = await response.json();
    const documents = results.filter(item => item && item.document).map(item => {
        const document = item.document, fields = document.fields || {};
        const record = { id: document.name.split("/").pop() };
        for (const field of allowedFields[collection]) {
            if (Object.prototype.hasOwnProperty.call(fields, field)) record[field] = readFirestoreValue(fields[field]);
        }
        return record;
    });
    return { records: documents.slice(0, 1000), returnedCount: Math.min(documents.length, 1000), truncated: documents.length > 1000 };
}

/* FIND PUBLIC STORE OWNER */

async function getPublicStoreOwner(slug, env) {
    if (!isValidSlug(slug)) {
        return null;
    }

    const slugDocument = await getFirestoreDocument(
        `storeSlugs/${encodeURIComponent(slug)}`,
        env
    );

    if (!slugDocument) {
        return null;
    }

    const uid = slugDocument.fields?.uid?.stringValue;

    if (!uid) {
        return null;
    }

    const [account, store] = await Promise.all([
        getMerchantAccount(uid, env),
        getMerchantStore(uid, env)
    ]);

    if (
        !account ||
        account.status !== "active" ||
        !store ||
        store.slug !== slug
    ) {
        return null;
    }

    return { uid, account, store };
}

/* READ ONE PRODUCT FOR ORDER VALIDATION */



async function getProductForOrder(
    productId,
    merchantUid,
    env,
    transaction
) {
    let path = `products/${encodeURIComponent(productId)}`;

    if (transaction) {
        path += `?transaction=${encodeURIComponent(transaction)}`;
    }

    const response = await firestoreRequest(path, env);

    if (!response.ok) {
        if (response.status === 404) return null;

        throw new Error("Could not read product from Firestore");
    }

    const document = await response.json();
    const fields = document.fields || {};

    const ownerId = readFirestoreValue(fields.userId);
    const active = readFirestoreValue(fields.active) === true;
    const stock = Number(readFirestoreValue(fields.stock) || 0);
    const price = Number(readFirestoreValue(fields.price));

    if (
        ownerId !== merchantUid ||
        !active ||
        !Number.isInteger(stock) ||
        stock <= 0 ||
        !Number.isFinite(price) ||
        price < 0
    ) {
        return null;
    }

    return {
        id: document.name.split("/").pop(),
        documentName: document.name,
        name: String(readFirestoreValue(fields.name) || ""),
        price,
        stock,
        fields
    };
}


/* SAFE CUSTOMER TEXT */

function cleanCustomerText(value, maxLength) {
    if (typeof value !== "string") {
        return "";
    }

    return value
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, maxLength);
}

async function beginFirestoreTransaction(env) {
    const response = await firestoreRequest(
        ":beginTransaction",
        env,
        {
            method: "POST",
            body: JSON.stringify({
                options: {
                    readWrite: {}
                }
            })
        }
    );

    if (!response.ok) {
        throw new Error("Could not start inventory transaction");
    }

    const result = await response.json();
    return result.transaction;
}

async function rollbackFirestoreTransaction(transaction, env) {
    if (!transaction) return;

    try {
        await firestoreRequest(
            ":rollback",
            env,
            {
                method: "POST",
                body: JSON.stringify({ transaction })
            }
        );
    } catch (error) {
        console.error("Transaction rollback failed:", error);
    }
}

/* CREATE CUSTOMER ORDER */

async function createCustomerOrder(request, slug, env, options = {}) {
    const owner = await getPublicStoreOwner(slug, env);

    if (!owner) {
        return json({
            error: "Store not found or unavailable"
        }, 404);
    }

    const contentLength = Number(
        request.headers.get("Content-Length") || 0
    );

    if (contentLength > 32000) {
        return json({
            error: "Request is too large"
        }, 413);
    }

    let body;

    try {
        const rawBody = await request.text();

        if (rawBody.length > 32000) {
            return json({
                error: "Request is too large"
            }, 413);
        }

        body = JSON.parse(rawBody);

        if (
            !body ||
            typeof body !== "object" ||
            Array.isArray(body)
        ) {
            return json({
                error: "Invalid order data"
            }, 400);
        }
    } catch {
        return json({
            error: "Invalid JSON body"
        }, 400);
    }

    /* CUSTOMER INFORMATION
       Accept both name and customerName
    */

    const customerName = cleanCustomerText(
        body.name || body.customerName,
        100
    );

    const phone = cleanCustomerText(
        body.phone,
        30
    );

    const governorate = cleanCustomerText(
        body.governorate,
        80
    );

    const area = cleanCustomerText(
        body.area,
        100
    );

    const address = cleanCustomerText(
        body.address,
        300
    );

    const note = cleanCustomerText(
        body.note,
        500
    );

    if (
        !customerName ||
        !phone ||
        !governorate ||
        !address
    ) {
        return json({
            error: "Customer name, phone, governorate and address are required"
        }, 400);
    }

    if (!Array.isArray(body.items) || body.items.length === 0) {
        return json({
            error: "Order must contain at least one product"
        }, 400);
    }

    if (body.items.length > 20) {
        return json({
            error: "Too many products in one order"
        }, 400);
    }

    const requestedItems = [];
    const requestedTotals = new Map();

    for (const item of body.items) {
        const productId = cleanCustomerText(
            item?.productId,
            150
        );

        const quantity = Number(item?.quantity);

        if (
            !productId ||
            !Number.isInteger(quantity) ||
            quantity < 1 ||
            quantity > 999
        ) {
            return json({
                error: "Invalid product or quantity"
            }, 400);
        }

        requestedTotals.set(productId, (requestedTotals.get(productId) || 0) + quantity);

        requestedItems.push({
            productId,
            quantity,
            color: cleanCustomerText(item?.color, 60),
            size: cleanCustomerText(item?.size, 40)
        });
    }

    /* GET CURRENT PRODUCT DATA FROM FIRESTORE */

    const verifiedItems = [];

    for (const requested of requestedItems) {
        const product = await getProductForOrder(
            requested.productId,
            owner.uid,
            env
        );

        if (!product) {
            return json({
                error: "A product is unavailable or no longer exists",
                productId: requested.productId
            }, 409);
        }

        if ((requestedTotals.get(requested.productId) || requested.quantity) > product.stock) {
            return json({
                error: "Requested quantity is not available",
                productId: product.id
            }, 409);
        }

        const productColors = readFirestoreValue(product.fields.colors) || [];
        const productSizes = readFirestoreValue(product.fields.sizes) || [];
        const selectedColor = requested.color;
        const selectedSize = requested.size;
        if ((productColors.length && !productColors.some(c => c.name === selectedColor)) ||
            (!productColors.length && selectedColor) ||
            (productSizes.length && !productSizes.includes(selectedSize)) ||
            (!productSizes.length && selectedSize)) {
            return json({ error: "Selected color or size is not available for this product", productId: product.id }, 409);
        }

        const subtotal = product.price * requested.quantity;

        if (!Number.isFinite(subtotal)) {
            return json({
                error: "Invalid product total"
            }, 400);
        }

        verifiedItems.push({
            productId: product.id,
            name: product.name,
            quantity: requested.quantity,
            unitPrice: product.price,
            price: product.price,
            color: selectedColor,
            size: selectedSize,
            subtotal
        });
    }

    /* SERVER-CALCULATED TOTALS */

    const productsTotal = verifiedItems.reduce(
        (sum, item) => sum + item.subtotal,
        0
    );

    const totalQuantity = verifiedItems.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    /* GET SHIPPING RATE */

    const shippingRates = owner.store.shippingRates || {};

    if (
        !Object.prototype.hasOwnProperty.call(
            shippingRates,
            governorate
        )
    ) {
        return json({
            error: "Shipping is not available for this governorate",
            governorate
        }, 400);
    }

    const shipping = Number(shippingRates[governorate]);

    if (!Number.isFinite(shipping) || shipping < 0) {
        return json({
            error: "Invalid shipping rate"
        }, 400);
    }

    const total = productsTotal + shipping;

    if (
        !Number.isFinite(productsTotal) ||
        !Number.isFinite(total)
    ) {
        return json({
            error: "Could not calculate order total"
        }, 400);
    }

    /* CREATE ORDER DATA */

    const orderId =
        `NX-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;

    const now = new Date().toISOString();

    const order = {
        id: orderId,
        userId: owner.uid,

        customerName,
        phone,
        governorate,
        area,
        address,

        product: verifiedItems
            .map(item => item.name)
            .join("، "),

        quantity: totalQuantity,

        price: totalQuantity > 0
            ? productsTotal / totalQuantity
            : 0,

        items: verifiedItems,

        shipping,
        productsTotal,
        total,

        note,
        status: "new",
        source: options.source || "customer-link",
        ...(options.reviewedByUid ? { assistantReview: { reviewed: true, reviewedByUid: options.reviewedByUid, reviewedAt: now } } : {}),
        createdAt: now
    };

    
    const assistantRequestId = options.source === "whatsapp-assistant" ? String(options.requestId || "").trim() : "";
    if (options.source === "whatsapp-assistant" && !/^[A-Za-z0-9_-]{8,100}$/.test(assistantRequestId)) {
        return json({ error: "A valid WhatsApp requestId is required for safe retries" }, 400);
    }
    const assistantRequestPath = assistantRequestId
        ? `assistantWhatsAppRequests/${owner.uid}_${assistantRequestId}`
        : null;
    const assistantAuditId = assistantRequestId
        ? `assistant-whatsapp-${owner.uid}-${assistantRequestId}`
        : null;
    if (assistantRequestPath) {
        const previousRequest = await getFirestoreDocument(assistantRequestPath, env);
        if (previousRequest) {
            const previousOrderId = readFirestoreValue(previousRequest.fields?.orderId);
            return json({ success: true, duplicate: true, orderId: previousOrderId, id: previousOrderId }, 200);
        }
    }

/* ATOMIC ORDER + INVENTORY UPDATE */

let transaction;

try {
    transaction = await beginFirestoreTransaction(env);

    const writes = [];

    const inventoryTotals = new Map();
    for (const item of verifiedItems) {
        inventoryTotals.set(item.productId, (inventoryTotals.get(item.productId) || 0) + item.quantity);
    }

    for (const [productId, totalForProduct] of inventoryTotals.entries()) {
        const product = await getProductForOrder(productId, owner.uid, env, transaction);
        const productColors = readFirestoreValue(product?.fields.colors) || [];
        const productSizes = readFirestoreValue(product?.fields.sizes) || [];
        const matchingLines = verifiedItems.filter(item => item.productId === productId);

        if (!product || product.stock < totalForProduct ||
            matchingLines.some(item => item.unitPrice !== product.price ||
                (productColors.length && !productColors.some(c => c.name === item.color)) ||
                (!productColors.length && !!item.color) ||
                (productSizes.length && !productSizes.includes(item.size)) ||
                (!productSizes.length && !!item.size))) {
            await rollbackFirestoreTransaction(transaction, env);
            return json({
                error: "Product changed or quantity is unavailable. Please refresh the cart.",
                productId
            }, 409);
        }

        const rawCost = readFirestoreValue(product.fields.costPrice);
        const parsedCost = Number(rawCost);
        const costUnit = rawCost === null || rawCost === undefined || rawCost === "" ||
            !Number.isFinite(parsedCost) || parsedCost < 0 ? null : parsedCost;
        matchingLines.forEach(item => { item.costUnit = costUnit; });

        const newStock = product.stock - totalForProduct;
        writes.push({
            update: {
                name: product.documentName,
                fields: {
                    stock: toFirestoreValue(newStock),
                    active: toFirestoreValue(newStock > 0)
                }
            },
            updateMask: { fieldPaths: ["stock", "active"] }
        });
    }

    const orderDocumentName =
        `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/orders/${orderId}`;

    writes.push({
        update: {
            name: orderDocumentName,
            fields: toFirestoreFields(order)
        },
        currentDocument: {
            exists: false
        }
    });
    if (assistantRequestPath && assistantAuditId) {
        const requestDocumentName = `${firestoreBase(env)}/${assistantRequestPath}`;
        const auditDocumentName = `${firestoreBase(env)}/ownerAuditLogs/${assistantAuditId}`;
        writes.push({
            update: {
                name: requestDocumentName,
                fields: toFirestoreFields({
                    requestId: assistantRequestId, orderId, actorUid: owner.uid,
                    tenantUid: owner.uid, createdAt: now
                })
            },
            currentDocument: { exists: false }
        });
        writes.push({
            update: {
                name: auditDocumentName,
                fields: toFirestoreFields({
                    id: assistantAuditId, action: "whatsapp_order_created",
                    actorUid: owner.uid, tenantUid: owner.uid, orderId,
                    requestId: assistantRequestId, source: "whatsapp-assistant", createdAt: now
                })
            },
            currentDocument: { exists: false }
        });
    }

    const saveResponse = await firestoreRequest(
        ":commit",
        env,
        {
            method: "POST",
            body: JSON.stringify({
                transaction,
                writes
            })
        }
    );

    if (!saveResponse.ok) {
        const errorText = await saveResponse.text();

        console.error(
            "Order and inventory commit failed:",
            saveResponse.status,
            errorText
        );

        await rollbackFirestoreTransaction(transaction, env);

        if (assistantRequestPath) {
            try {
                const committedRequest = await getFirestoreDocument(assistantRequestPath, env);
                if (committedRequest) {
                    const committedOrderId = readFirestoreValue(committedRequest.fields?.orderId);
                    return json({ success: true, duplicate: true, orderId: committedOrderId, id: committedOrderId }, 200);
                }
            } catch (lookupError) {
                console.error("WhatsApp idempotency read after conflict failed:", lookupError);
            }
        }

        return json({
            error: "Could not save order or update inventory"
        }, 500);
    }

} catch (error) {
    console.error("Customer order transaction failed:", error);

    await rollbackFirestoreTransaction(transaction, env);

    return json({
        error: "Could not process customer order"
    }, 500);
}

return json({
    success: true,
    message: "Order received successfully",
    orderId,
    id: orderId,
    order: {
        id: orderId,
        orderId,
        status: "new",
        productsTotal,
        shipping,
        total,
        createdAt: now
    }
}, 201);
}



/* SUPPORT CENTER - MERCHANT TICKETS AND OWNER MANAGEMENT */
function supportTicketFromDocument(document) {
    const fields = document?.fields || {};
    return {
        id: document?.name?.split("/").pop() || "",
        userId: readFirestoreValue(fields.userId) || "",
        merchantName: readFirestoreValue(fields.merchantName) || "",
        merchantEmail: readFirestoreValue(fields.merchantEmail) || "",
        subject: readFirestoreValue(fields.subject) || "",
        category: readFirestoreValue(fields.category) || "general",
        message: readFirestoreValue(fields.message) || "",
        status: readFirestoreValue(fields.status) || "new",
        ownerReply: readFirestoreValue(fields.ownerReply) || "",
        createdAt: readFirestoreValue(fields.createdAt) || null,
        updatedAt: readFirestoreValue(fields.updatedAt) || null
    };
}

async function writeSupportRecord(collection, record, env) {
    const name = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${collection}/${record.id}`;
    const response = await firestoreRequest(":commit", env, {
        method: "POST",
        body: JSON.stringify({
            writes: [{
                update: { name, fields: toFirestoreFields(record) },
                currentDocument: { exists: false }
            }]
        })
    });
    if (!response.ok) {
        console.error("Support record write failed:", response.status, await response.text());
        throw new Error("تعذر حفظ بيانات الدعم");
    }
}

async function listSupportRecords(collection, env, uid = null) {
    const structuredQuery = {
        from: [{ collectionId: collection }],
        limit: collection === "supportTickets" ? 200 : 100
    };

    // Keep merchant isolation in Firestore, but sort in the API to avoid
    // requiring a composite index for userId + createdAt.
    if (uid) {
        structuredQuery.where = {
            fieldFilter: {
                field: { fieldPath: "userId" },
                op: "EQUAL",
                value: { stringValue: uid }
            }
        };
        structuredQuery.limit = 50;
    }

    const response = await firestoreRequest(":runQuery", env, {
        method: "POST",
        body: JSON.stringify({ structuredQuery })
    });
    if (!response.ok) {
        console.error("Support records read failed:", response.status, await response.text());
        throw new Error("Support records read failed");
    }

    const rows = await response.json();
    const documents = rows
        .filter(row => row.document)
        .map(row => row.document);

    documents.sort((a, b) => {
        const aCreated = String(readFirestoreValue(a.fields?.createdAt) || "");
        const bCreated = String(readFirestoreValue(b.fields?.createdAt) || "");
        return bCreated.localeCompare(aCreated);
    });

    return documents;
}

async function createMerchantSupportTicket(request, user, account, env) {
    const raw = await request.text();
    if (raw.length > 10000) return json({ error: "حجم الطلب أكبر من المسموح" }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "بيانات غير صالحة" }, 400); }
    const subject = cleanCustomerText(body?.subject, 120);
    const message = cleanCustomerText(body?.message, 5000);
    const allowed = ["technical", "orders", "products", "billing", "account", "suggestion", "other"];
    const category = allowed.includes(body?.category) ? body.category : "other";
    if (subject.length < 4 || message.length < 15) {
        return json({ error: "اكتب عنواناً واضحاً وتفاصيل لا تقل عن 15 حرفاً" }, 400);
    }
    const now = new Date().toISOString();
    const ticket = {
        id: crypto.randomUUID(),
        userId: user.uid,
        merchantName: String(account.name || "").slice(0, 100),
        merchantEmail: String(user.email || account.email || "").slice(0, 160),
        subject,
        category,
        message,
        status: "new",
        ownerReply: "",
        createdAt: now,
        updatedAt: now
    };
    await writeSupportRecord("supportTickets", ticket, env);
    return json({ success: true, ticket }, 201);
}

async function createMerchantSupportFeedback(request, user, env) {
    const raw = await request.text();
    if (raw.length > 5000) return json({ error: "حجم الطلب أكبر من المسموح" }, 413);
    let body;
    try { body = JSON.parse(raw); } catch { return json({ error: "بيانات غير صالحة" }, 400); }
    const rating = Number(body?.rating);
    const message = cleanCustomerText(body?.message, 1200);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
        return json({ error: "التقييم يجب أن يكون من 1 إلى 5" }, 400);
    }
    const record = {
        id: crypto.randomUUID(),
        userId: user.uid,
        rating,
        message,
        createdAt: new Date().toISOString()
    };
    await writeSupportRecord("supportFeedback", record, env);
    return json({ success: true, feedback: { id: record.id, rating, message, createdAt: record.createdAt } }, 201);
}

async function updateOwnerSupportTicket(body, owner, env) {
    const id = String(body?.id || "");
    const status = String(body?.status || "");
    const ownerReply = cleanCustomerText(body?.ownerReply, 3000);
    if (!/^[A-Za-z0-9-]{20,80}$/.test(id) || !["new", "in_progress", "resolved"].includes(status)) {
        return json({ error: "بيانات التذكرة غير صحيحة" }, 400);
    }

    const current = await getFirestoreDocument(`supportTickets/${encodeURIComponent(id)}`, env);
    if (!current) return json({ error: "التذكرة غير موجودة" }, 404);

    const now = new Date().toISOString();
    const auditId = `support-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const auditName = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/ownerAuditLogs/${auditId}`;

    // Commit the ticket update and its audit record together: neither succeeds alone.
    const response = await firestoreRequest(":commit", env, {
        method: "POST",
        body: JSON.stringify({
            writes: [
                {
                    update: {
                        name: current.name,
                        fields: {
                            status: stringField(status),
                            ownerReply: stringField(ownerReply),
                            updatedAt: stringField(now)
                        }
                    },
                    updateMask: { fieldPaths: ["status", "ownerReply", "updatedAt"] },
                    currentDocument: current.updateTime ? { updateTime: current.updateTime } : { exists: true }
                },
                {
                    update: {
                        name: auditName,
                        fields: toFirestoreFields({
                            id: auditId,
                            action: "support_ticket_updated",
                            ticketId: id,
                            newStatus: status,
                            actorEmail: owner.email,
                            createdAt: now
                        })
                    },
                    currentDocument: { exists: false }
                }
            ]
        })
    });

    if (!response.ok) {
        console.error("Owner support ticket/audit commit failed:", response.status, await response.text());
        return json({ error: "تعذر حفظ تحديث التذكرة وسجل الإدارة" }, 502);
    }

    return json({ success: true, id, status, ownerReply, updatedAt: now });
}


/* ASSISTANT V2 — EXPLICIT, TENANT-SCOPED STATUS CHANGE WITH ATOMIC AUDIT */
async function executeAssistantStatusChange(body, user, env) {
    const recordType = body?.recordType;
    const targetStatus = String(body?.targetStatus || "").trim().toLowerCase();
    const ids = Array.isArray(body?.recordIds) ? body.recordIds : [];
    const requestId = String(body?.requestId || "").trim();

    if (!["order", "invoice"].includes(recordType) ||
        !/^[A-Za-z0-9_-]{8,100}$/.test(requestId) ||
        ids.length < 1 || ids.length > 100 ||
        ids.some(id => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,180}$/.test(id)) ||
        new Set(ids).size !== ids.length) {
        return json({ error: "Invalid record type, request ID, or record IDs" }, 400);
    }

    const allowed = recordType === "invoice"
        ? ["paid", "unpaid", "pending"]
        : ["new", "processing", "shipped", "delivered"];
    if (!allowed.includes(targetStatus)) {
        return json({ error: "Requested status is not allowed" }, 400);
    }

    const collection = recordType === "invoice" ? "invoices" : "orders";
    const auditId = "assistant-" + user.uid + "-" + requestId;
    const auditPath = "ownerAuditLogs/" + encodeURIComponent(auditId);
    const existingAudit = await getFirestoreDocument(auditPath, env);
    if (existingAudit) {
        return json({ error: "Request already processed", requestId }, 409);
    }

    const docs = [];
    for (const id of ids) {
        const doc = await getFirestoreDocument(collection + "/" + encodeURIComponent(id), env);
        if (!doc) return json({ error: "A requested record was not found", recordId: id }, 404);
        const fields = doc.fields || {};
        if (readFirestoreValue(fields.userId) !== user.uid) {
            return json({ error: "A requested record is outside this merchant account" }, 403);
        }
        const oldStatus = String(readFirestoreValue(fields.status) || "").toLowerCase();
        if (oldStatus === targetStatus) continue;
        const transitions = recordType === "invoice"
            ? { pending: ["paid", "unpaid"], unpaid: ["paid", "pending"], paid: ["unpaid"] }
            : { new: ["processing"], processing: ["shipped"], shipped: ["delivered"] };
        if (!(transitions[oldStatus] || []).includes(targetStatus)) {
            return json({ error: "Unsupported status transition", recordId: id, currentStatus: oldStatus }, 409);
        }
        docs.push({ id, doc, oldStatus });
    }

    if (!docs.length) return json({ success: true, affectedCount: 0, alreadyInDesiredState: ids.length });

    const now = new Date().toISOString();
    const auditName = firestoreBase(env) + "/" + auditPath;
    const writes = docs.map(({ doc }) => ({
        update: { name: doc.name, fields: { status: stringField(targetStatus), updatedAt: stringField(now) } },
        updateMask: { fieldPaths: ["status", "updatedAt"] },
        currentDocument: doc.updateTime ? { updateTime: doc.updateTime } : { exists: true }
    }));
    writes.push({
        update: {
            name: auditName,
            fields: toFirestoreFields({
                id: auditId, action: "assistant_status_changed", actorUid: user.uid,
                tenantUid: user.uid, recordType, recordIds: docs.map(x => x.id),
                previousStatuses: docs.map(x => ({ id: x.id, status: x.oldStatus })),
                newStatus: targetStatus, affectedCount: docs.length, requestId, createdAt: now
            })
        },
        currentDocument: { exists: false }
    });

    const commit = await firestoreRequest(":commit", env, {
        method: "POST", body: JSON.stringify({ writes })
    });
    if (!commit.ok) {
        console.error("Assistant status/audit commit failed:", commit.status, await commit.text());
        return json({ error: "Status update was not confirmed; refresh records before retrying" }, 502);
    }

    for (const { id } of docs) {
        const saved = await getFirestoreDocument(collection + "/" + encodeURIComponent(id), env);
        if (!saved || readFirestoreValue(saved.fields?.userId) !== user.uid ||
            readFirestoreValue(saved.fields?.status) !== targetStatus) {
            return json({ error: "Commit sent but persisted-state verification failed; inspect records before retrying", requestId }, 502);
        }
    }
    const savedAudit = await getFirestoreDocument(auditPath, env);
    if (!savedAudit ||
        readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
        readFirestoreValue(savedAudit.fields?.tenantUid) !== user.uid ||
        readFirestoreValue(savedAudit.fields?.requestId) !== requestId ||
        readFirestoreValue(savedAudit.fields?.newStatus) !== targetStatus) {
        return json({ error: "Status was committed but audit persistence could not be verified; inspect the audit record before retrying", requestId }, 502);
    }
    return json({ success: true, affectedCount: docs.length, status: targetStatus, requestId, auditId, auditVerified: true });
}

/* OWNER CONTROL CENTER - SERVER-SIDE ADMIN AUTH */
const OWNER_EMAIL = "riifabrizio106@gmail.com";

async function verifyOwner(request, env) {
    const user = await verifyFirebaseUser(request, env);
    // Owner access is bound to this exact Firebase Auth email.
    // Do not require emailVerified: the owner account is provisioned separately
    // and may not have a verified-email flag in Firebase Authentication.
    if (!user || String(user.email || "").trim().toLowerCase() !== OWNER_EMAIL) {
        return null;
    }
    return user;
}

async function listOwnerAccounts(env) {
    const response = await firestoreRequest(":runQuery", env, {
        method: "POST",
        body: JSON.stringify({
            structuredQuery: {
                from: [{ collectionId: "users" }],
                orderBy: [{ field: { fieldPath: "createdAt" }, direction: "DESCENDING" }],
                limit: 100
            }
        })
    });
    if (!response.ok) throw new Error("Owner account list failed");
    const rows = await response.json();
    return rows.filter(row => row.document).map(row => {
        const fields = row.document.fields || {};
        return {
            uid: row.document.name.split("/").pop(),
            name: readFirestoreValue(fields.name) || "",
            email: readFirestoreValue(fields.email) || "",
            status: readFirestoreValue(fields.status) || "pending",
            createdAt: readFirestoreValue(fields.createdAt) || null
        };
    });
}

async function updateOwnerAccountStatus(uid, status, owner, env) {
    if (!/^[A-Za-z0-9_-]{10,150}$/.test(uid) || !["active", "suspended"].includes(status)) {
        return json({ error: "بيانات التعديل غير صحيحة" }, 400);
    }

    const current = await getFirestoreDocument(`users/${encodeURIComponent(uid)}`, env);
    if (!current) return json({ error: "الحساب غير موجود" }, 404);

    const fields = current.fields || {};
    const targetEmail = readFirestoreValue(fields.email) || "";
    const previousStatus = readFirestoreValue(fields.status) || "pending";
    const now = new Date().toISOString();
    const auditId = `owner-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const auditName = `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/ownerAuditLogs/${auditId}`;

    // Account status and its audit record are committed atomically.
    const response = await firestoreRequest(":commit", env, {
        method: "POST",
        body: JSON.stringify({
            writes: [
                {
                    update: {
                        name: current.name,
                        fields: {
                            status: stringField(status),
                            activatedAt: status === "active"
                                ? { timestampValue: now }
                                : { nullValue: null }
                        }
                    },
                    updateMask: { fieldPaths: ["status", "activatedAt"] },
                    currentDocument: current.updateTime ? { updateTime: current.updateTime } : { exists: true }
                },
                {
                    update: {
                        name: auditName,
                        fields: toFirestoreFields({
                            action: "account_status_changed",
                            targetUid: uid,
                            targetEmail,
                            previousStatus,
                            newStatus: status,
                            actorEmail: owner.email,
                            createdAt: now
                        })
                    },
                    currentDocument: { exists: false }
                }
            ]
        })
    });

    if (!response.ok) {
        console.error("Owner account/audit commit failed:", response.status, await response.text());
        return json({ error: "تعذر تحديث حالة الحساب وتسجيل العملية" }, 502);
    }

    return json({ success: true, uid, status });
}


/* ASSISTANT SMART ACTIONS — TENANT-SCOPED ATOMIC STATUS UPDATE */
function normalizeEgyptLocationName(value) {
    return String(value || "").normalize("NFKC")
        .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
        .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
        .replace(/[ـ\s]+/g, " ").trim().toLowerCase();
}

function egyptLocationSearchVariants(value) {
    const normalized = normalizeEgyptLocationName(value);
    if (!normalized) return [];
    const variants = new Set([normalized]);
    const bare = normalized.replace(/^(?:محافظه|مدينه|مركز|قسم|قريه|نجع|عزبه|حي|حى)\s+/u, "").trim();
    if (bare && bare !== normalized) variants.add(bare);
    for (const candidate of [...variants]) {
        const noArticle = candidate.replace(/^ال(?=[\p{L}])/u, "");
        if (noArticle && noArticle !== candidate) variants.add(noArticle);
        const noAlef = candidate.replace(/^ا(?=[\p{L}])/u, "");
        if (noAlef && noAlef !== candidate) variants.add(noAlef);
    }
    return [...variants].filter(item => item.length >= 2 && item.length <= 100);
}

function normalizeAssistantName(value) {
    return String(value || "").normalize("NFKC")
        .replace(/[\u064B-\u065F\u0670]/g, "")
        .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
        .replace(/\s+/g, " ").trim().toLowerCase();
}

function normalizeAssistantStatus(value, recordType) {
    const status = normalizeAssistantName(value).replace(/[ـ]/g, "");
    if (recordType === "order") {
        if (["new", "جديد", "جديده", "طلب جديد"].includes(status)) return "new";
        if (["pending", "معلق", "معلقه", "قيد الانتظار"].includes(status)) return "pending";
        if (["processing", "قيد التنفيذ", "جاري التنفيذ", "تحت التنفيذ", "قيد التجهيز", "جاري التجهيز"].includes(status)) return "processing";
        if (["completed", "مكتمل", "مكتمله", "تم التسليم", "تم التنفيذ"].includes(status)) return "completed";
    } else {
        if (["paid", "مدفوع", "مدفوعه", "مسدد", "مسدده", "تم الدفع"].includes(status)) return "paid";
        if (["unpaid", "غير مدفوع", "غير مدفوعه", "غير مسدد", "غير مسدده", "لم تدفع"].includes(status)) return "unpaid";
        if (["pending", "معلق", "معلقه", "قيد الانتظار"].includes(status)) return "pending";
    }
    return status;
}

function assistantCustomerName(fields) {
    const customer = readFirestoreValue(fields?.customer);
    const profile = readFirestoreValue(fields?.customerInfo) || readFirestoreValue(fields?.customerData);
    const candidates = [
        readFirestoreValue(fields?.customerName),
        typeof customer === "string" ? customer : customer?.customerName,
        customer?.name,
        customer?.fullName,
        profile?.customerName,
        profile?.name,
        profile?.fullName,
        readFirestoreValue(fields?.name)
    ];
    return candidates.find(value => typeof value === "string" && value.trim()) || "";
}

async function executeAssistantStatusUpdate(request, env, user) {
    let body;
    try { body = await request.json(); } catch { return json({ ok: false, reason: "invalid_json" }, 400); }
    const collection = body?.recordType === "invoice" ? "invoices" : body?.recordType === "order" ? "orders" : "";
    const status = String(body?.status || "");
    const allowed = collection === "invoices" ? ["paid", "unpaid", "pending"]
        : collection === "orders" ? ["new", "pending", "processing", "completed"] : [];
    const key = String(body?.idempotencyKey || "");
    if (!collection || !allowed.includes(status) || !/^[A-Za-z0-9_-]{16,100}$/.test(key)) {
        return json({ ok: false, reason: "invalid_action" }, 400);
    }
    const customerName = String(body?.customerName || "").trim();
    const governorate = String(body?.governorate || "").trim();
    const currentStatus = String(body?.currentStatus || "").trim();
    const recordNumber = String(body?.recordNumber || "").trim().toLowerCase();
    if (customerName.length > 100 || governorate.length > 60 ||
        (recordNumber && !/^(?:nx|ord|order)[-_][a-z0-9-]{4,76}$/.test(recordNumber))) {
        return json({ ok: false, reason: "invalid_filter" }, 400);
    }

    const account = await getMerchantAccount(user.uid, env);
    if (!account || account.status !== "active") return json({ ok: false, reason: "merchant_not_active" }, 403);

    const auditId = "smart_" + user.uid + "_" + key;
    const auditPath = "assistantActionLogs/" + encodeURIComponent(auditId);
    const previous = await getFirestoreDocument(auditPath, env);
    if (previous) {
        const fields = previous.fields || {};
        if (readFirestoreValue(fields.userId) !== user.uid ||
            readFirestoreValue(fields.actionType) !== collection + "_status_bulk_update" ||
            readFirestoreValue(fields.status) !== status ||
            (readFirestoreValue(fields.customerName) || "") !== customerName ||
            (readFirestoreValue(fields.governorate) || "") !== governorate ||
            (readFirestoreValue(fields.currentStatus) || "") !== currentStatus ||
            (readFirestoreValue(fields.recordNumber) || "") !== recordNumber) {
            return json({ ok: false, reason: "idempotency_conflict" }, 409);
        }
        const replayIds = readFirestoreValue(fields.recordIds) || [];
        if (!Array.isArray(replayIds) || replayIds.length > 50) {
            return json({ ok: false, reason: "idempotency_replay_state_mismatch" }, 409);
        }
        const replayDocs = await Promise.all(replayIds.map(id => getFirestoreDocument(collection + "/" + encodeURIComponent(String(id)), env)));
        const replayVerified = replayDocs.every(doc =>
            doc &&
            readFirestoreValue(doc.fields?.userId) === user.uid &&
            readFirestoreValue(doc.fields?.status) === status
        );
        if (!replayVerified) return json({ ok: false, reason: "idempotency_replay_state_mismatch" }, 409);
        return json({ ok: true, replayed: true, changed: Number(readFirestoreValue(fields.changedCount) || 0), matched: Number(readFirestoreValue(fields.matchedCount) || 0), skipped: Number(readFirestoreValue(fields.skippedCount) || 0), status, auditLogged: true, verified: true });
    }

    const query = {
        structuredQuery: {
            from: [{ collectionId: collection }],
            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: stringField(user.uid) } },
            limit: 501
        }
    };
    const queryResponse = await firestoreRequest(":runQuery", env, { method: "POST", body: JSON.stringify(query) });
    if (!queryResponse.ok) throw new Error("Assistant action query failed");
    const rows = (await queryResponse.json()).filter(row => row.document).map(row => row.document);
    if (rows.length > 500) return json({ ok: false, reason: "scope_too_large_refine_filters" }, 413);

    let targets = rows.filter(doc => {
        const fields = doc.fields || {};
        if (recordNumber) {
            const identifiers = [
                doc.name.split("/").pop(),
                readFirestoreValue(fields.id),
                readFirestoreValue(fields.orderNumber),
                readFirestoreValue(fields.invoiceNumber),
                readFirestoreValue(fields.number),
                readFirestoreValue(fields.code)
            ].filter(value => value !== null && value !== undefined && String(value).trim())
                .map(value => String(value).trim().toLowerCase());
            if (!identifiers.includes(recordNumber)) return false;
        }
        if (governorate) {
            // Customer orders may store the governorate at the top level or
            // inside the nested customer/address maps. Match normalized aliases
            // without relying on a specific customer's record shape.
            const customer = readFirestoreValue(fields.customer);
            const address = readFirestoreValue(fields.address);
            const candidates = [
                readFirestoreValue(fields.governorate),
                readFirestoreValue(fields.customerGovernorate),
                readFirestoreValue(fields.city),
                customer && typeof customer === "object" ? customer.governorate : null,
                customer && typeof customer === "object" ? customer.customerGovernorate : null,
                customer && typeof customer === "object" ? customer.city : null,
                customer && typeof customer === "object" && customer.address && typeof customer.address === "object" ? customer.address.governorate : null,
                customer && typeof customer === "object" && customer.address && typeof customer.address === "object" ? customer.address.city : null,
                address && typeof address === "object" ? address.governorate : null,
                address && typeof address === "object" ? address.customerGovernorate : null,
                address && typeof address === "object" ? address.city : null
            ].filter(value => typeof value === "string" && value.trim());
            const wanted = new Set(egyptLocationSearchVariants(governorate));
            const matchesGovernorate = candidates.some(value =>
                egyptLocationSearchVariants(value).some(variant => wanted.has(variant))
            );
            if (!matchesGovernorate) return false;
        }
        const defaultStatus = collection === "orders" ? "new" : "pending";
        if (currentStatus && normalizeAssistantStatus(readFirestoreValue(fields.status) || defaultStatus, collection === "orders" ? "order" : "invoice") !== currentStatus) return false;
        const storedCustomerName = assistantCustomerName(fields);
        if (customerName && normalizeAssistantName(storedCustomerName) !== normalizeAssistantName(customerName)) return false;
        return true;
    });
    if (!targets.length) return json({ ok: false, reason: "no_matching_records" }, 404);
    const matchedTargets = targets.slice();
    if (customerName && targets.length > 1) {
        const customerIdentities = new Set(targets.map(doc => {
            const fields = doc.fields || {};
            const customer = readFirestoreValue(fields.customer);
            return normalizeAssistantName(
                readFirestoreValue(fields.phone) ||
                readFirestoreValue(fields.customerPhone) ||
                readFirestoreValue(fields.customerId) ||
                customer?.phone ||
                customer?.customerPhone ||
                customer?.id || ""
            );
        }).filter(Boolean));
        if (customerIdentities.size !== 1) {
            return json({ ok: false, reason: "ambiguous_customer" }, 409);
        }
    }
    const defaultStatus = collection === "orders" ? "new" : "pending";
    const transitions = { new: ["processing"], processing: ["completed"], completed: [], pending: ["processing"] };
    let skipped = 0;
    if (collection === "orders" && !currentStatus) {
        const eligible = targets.filter(doc => {
            const from = String(readFirestoreValue(doc.fields?.status) || "new");
            return from === status || Boolean(transitions[from]?.includes(status));
        });
        skipped = targets.length - eligible.length;
        targets = eligible;
    }
    if (targets.length > 50) return json({ ok: false, reason: "batch_limit_exceeded", limit: 50 }, 413);
    const changed = targets.filter(doc => String(readFirestoreValue(doc.fields?.status) || defaultStatus) !== status);
    if (collection === "orders" && currentStatus) {
        for (const doc of changed) {
            const from = String(readFirestoreValue(doc.fields?.status) || "new");
            if (!transitions[from]?.includes(status)) {
                return json({ ok: false, reason: "status_transition_not_allowed", currentStatus: from }, 409);
            }
        }
    }
    if (!changed.length) return json({ ok: true, changed: 0, matched: matchedTargets.length, skipped, status, auditLogged: false });

    // One atomic Firestore commit: all status updates and the immutable audit record.
    const now = new Date().toISOString();
    const writes = changed.map(doc => ({
        update: {
            name: doc.name,
            fields: { status: stringField(status), updatedAt: { timestampValue: now } }
        },
        updateMask: { fieldPaths: ["status", "updatedAt"] },
        currentDocument: { updateTime: doc.updateTime }
    }));
    writes.push({
        update: {
            name: `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/${auditPath}`,
            fields: toFirestoreFields({
                userId: user.uid,
                actorUid: user.uid,
                actorType: "merchant",
                actionType: collection + "_status_bulk_update",
                recordType: collection === "invoices" ? "invoice" : "order",
                operation: "set_status",
                status,
                customerName: customerName || null,
                governorate: governorate || null,
                currentStatus: currentStatus || null,
                recordNumber: recordNumber || null,
                matchedCount: matchedTargets.length,
                changedCount: changed.length,
                skippedCount: skipped,
                recordIds: changed.map(doc => doc.name.split("/").pop()),
                beforeAfter: changed.map(doc => ({
                    recordId: doc.name.split("/").pop(),
                    beforeStatus: String(readFirestoreValue(doc.fields?.status) || defaultStatus),
                    afterStatus: status
                })),
                result: "success",
                failureReason: null,
                idempotencyKey: key,
                createdAt: now
            })
        },
        currentDocument: { exists: false }
    });
    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
    if (!commit.ok) {
        const detail = await commit.text();
        if (detail.includes("ALREADY_EXISTS")) return json({ ok: false, reason: "idempotency_conflict" }, 409);
        if (detail.includes("FAILED_PRECONDITION") || detail.includes("ABORTED")) return json({ ok: false, reason: "concurrent_update_retry" }, 409);
        console.error("Assistant action commit failed:", commit.status, detail);
        return json({ ok: false, reason: "atomic_commit_failed" }, 502);
    }

    // Read every changed record back from Firestore; an audit document alone
    // does not prove that the requested business records reached the target state.
    const persistedRecords = await Promise.all(changed.map(doc =>
        getFirestoreDocument(collection + "/" + encodeURIComponent(doc.name.split("/").pop()), env)
    ));
    const recordsVerified = persistedRecords.length === changed.length &&
        persistedRecords.every(doc =>
            doc &&
            readFirestoreValue(doc.fields?.userId) === user.uid &&
            readFirestoreValue(doc.fields?.status) === status
        );
    if (!recordsVerified) {
        return json({ ok: false, reason: "verification_mismatch", committed: true }, 502);
    }

    const auditCheck = await getFirestoreDocument(auditPath, env);
    if (!auditCheck ||
        readFirestoreValue(auditCheck.fields?.userId) !== user.uid ||
        readFirestoreValue(auditCheck.fields?.actorUid) !== user.uid ||
        readFirestoreValue(auditCheck.fields?.actionType) !== collection + "_status_bulk_update" ||
        readFirestoreValue(auditCheck.fields?.result) !== "success" ||
        Number(readFirestoreValue(auditCheck.fields?.changedCount) || 0) !== changed.length ||
        !Array.isArray(readFirestoreValue(auditCheck.fields?.beforeAfter)) ||
        readFirestoreValue(auditCheck.fields?.beforeAfter).length !== changed.length) {
        return json({ ok: false, reason: "audit_verification_failed", committed: true }, 502);
    }
    return json({ ok: true, changed: changed.length, matched: matchedTargets.length, skipped, status, auditLogged: true, verified: true });
}

/* OWNER-ONLY ONE-TIME IMPORT OF THE PINNED EGYPT ADMINISTRATIVE DATASET */
async function seedEgyptLocations(owner, env) {
    const base = "https://raw.githubusercontent.com/Zeyad-Mohamed1/egypt-governorates-cities-villages/v1.1.0/data/";
    const files = [
        { file: "governorates.json", level: "governorate", expected: 27 },
        { file: "cities.json", level: "city", expected: 259 },
        { file: "centers.json", level: "center", expected: 418 },
        { file: "localities.json", level: "locality", expected: 5773 }
    ];
    const responses = await Promise.all(files.map(async item => {
        const response = await fetch(base + item.file, { headers: { "Accept": "application/json" } });
        if (!response.ok) throw new Error("Egypt locations source unavailable: " + item.file);
        const rows = await response.json();
        if (!Array.isArray(rows) || rows.length !== item.expected) {
            throw new Error("Egypt locations dataset validation failed: " + item.file);
        }
        return { ...item, rows };
    }));

    const prepared = [];
    for (const group of responses) {
        for (const row of group.rows) {
            const code = String(row.code || "");
            const nameAr = String(row.name_ar || "").trim();
            if (!/^[A-Z0-9]{4,16}$/.test(code) || !nameAr) {
                throw new Error("Invalid administrative location row");
            }
            prepared.push({
                code,
                level: group.level,
                sourceId: Number(row.id) || null,
                nameAr,
                nameEn: String(row.name_en || ""),
                searchName: normalizeEgyptLocationName(nameAr),
                governorateCode: String(row.governorate_code || row.code || ""),
                centerCode: String(row.center_code || ""),
                type: String(row.type || group.level),
                status: String(row.status || "active"),
                source: String(row.source || "dataset"),
                datasetVersion: "egypt-admin-v1.1.0",
                datasetVerified: false,
                latitude: row.latitude !== null && row.latitude !== undefined && row.latitude !== "" && Number.isFinite(Number(row.latitude)) ? Number(row.latitude) : null,
                longitude: row.longitude !== null && row.longitude !== undefined && row.longitude !== "" && Number.isFinite(Number(row.longitude)) ? Number(row.longitude) : null
            });
        }
    }

    let written = 0;
    for (let offset = 0; offset < prepared.length; offset += 400) {
        const chunk = prepared.slice(offset, offset + 400);
        const writes = chunk.map(row => ({
            update: {
                name: firestoreDocumentName("egyptLocations/" + row.code, env),
                fields: toFirestoreFields(row)
            },
            updateMask: { fieldPaths: Object.keys(row) }
        }));
        const response = await firestoreRequest(":commit", env, {
            method: "POST",
            body: JSON.stringify({ writes })
        });
        if (!response.ok) {
            console.error("Egypt locations batch failed:", offset, response.status, await response.text());
            throw new Error("Egypt locations import stopped at batch " + Math.floor(offset / 400 + 1));
        }
        written += chunk.length;
    }

    const meta = {
        datasetVersion: "egypt-admin-v1.1.0",
        source: "Zeyad-Mohamed1/egypt-governorates-cities-villages",
        sourceIsOfficial: false,
        datasetVerified: false,
        counts: { governorates: 27, cities: 259, centers: 418, localities: 5773, total: written },
        importedBy: owner.email,
        importedAt: new Date().toISOString()
    };
    const metaResponse = await firestoreRequest(":commit", env, {
        method: "POST",
        body: JSON.stringify({
            writes: [{
                update: {
                    name: firestoreDocumentName("systemData/egyptLocations", env),
                    fields: toFirestoreFields(meta)
                },
                updateMask: { fieldPaths: Object.keys(meta) }
            }]
        })
    });
    if (!metaResponse.ok) throw new Error("Egypt locations import metadata could not be saved");
    return meta;
}

/* =====================================
STORE API ROUTES
===================================== */

export default {
    async fetch(request, env) {
        const url = new URL(request.url);
        const path = url.pathname;

        if (request.method === "OPTIONS") {
            return new Response(null, {
                headers: corsHeaders
            });
        }

        try {


            /* AUTHENTICATED MERCHANT SMART ACTIONS */
            if (path === "/merchant/assistant/status-update") {
                if (request.method !== "POST") return json({ ok: false, reason: "method_not_allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ ok: false, reason: "unauthorized" }, 401);
                return await executeAssistantStatusUpdate(request, env, user);
            }

            /* TENANT-AUTHENTICATED FIRESTORE REFERENCE LISTS FOR THE WHATSAPP PARSER */
            if (path === "/merchant/assistant/locations/references") {
                if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Invalid or missing login" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") return json({ error: "Active merchant account required" }, 403);

                const queryLevel = async level => {
                    const response = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({
                            structuredQuery: {
                                from: [{ collectionId: "egyptLocations" }],
                                where: { fieldFilter: {
                                    field: { fieldPath: "level" },
                                    op: "EQUAL",
                                    value: { stringValue: level }
                                } },
                                limit: 1000
                            }
                        })
                    });
                    if (!response.ok) throw new Error("Egypt location reference list could not be loaded: " + level);
                    const rows = await response.json();
                    return rows.filter(row => row.document).map(row => {
                        const fields = row.document.fields || {};
                        return {
                            code: readFirestoreValue(fields.code) || row.document.name.split("/").pop(),
                            name: readFirestoreValue(fields.nameAr) || "",
                            nameEn: readFirestoreValue(fields.nameEn) || "",
                            governorateCode: readFirestoreValue(fields.governorateCode) || "",
                            status: readFirestoreValue(fields.status) || "active"
                        };
                    }).filter(row => row.name && row.status === "active");
                };

                const [governorateRows, cityRows] = await Promise.all([
                    queryLevel("governorate"),
                    queryLevel("city")
                ]);
                const governoratesByCode = new Map(governorateRows.map(row => [row.code, row.name]));
                const governorates = governorateRows.map(row => ({
                    name: row.name,
                    aliases: row.nameEn ? [row.nameEn] : []
                }));
                const cities = cityRows.map(row => ({
                    name: row.name,
                    aliases: row.nameEn ? [row.nameEn] : [],
                    governorate: governoratesByCode.get(row.governorateCode) || null
                }));
                return json({
                    success: true,
                    governorates,
                    cities,
                    counts: { governorates: governorates.length, cities: cities.length },
                    datasetVersion: "egypt-admin-v1.1.0",
                    datasetVerified: false
                });
            }

            /* TENANT-AUTHENTICATED SEARCH OVER THE SHARED EGYPT LOCATION REFERENCE */
            if (path === "/merchant/assistant/locations/search") {
                if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Invalid or missing login" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") return json({ error: "Active merchant account required" }, 403);
                const variants = egyptLocationSearchVariants(url.searchParams.get("q") || "");
                if (!variants.length) return json({ success: true, locations: [], suggestions: [] });
                const lookups = await Promise.all(variants.map(async query => {
                    const response = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({
                            structuredQuery: {
                                from: [{ collectionId: "egyptLocations" }],
                                where: { fieldFilter: {
                                    field: { fieldPath: "searchName" },
                                    op: "EQUAL",
                                    value: { stringValue: query }
                                } },
                                limit: 100
                            }
                        })
                    });
                    if (!response.ok) throw new Error("Egypt location lookup failed");
                    return response.json();
                }));
                const byCode = new Map();
                for (const rows of lookups) for (const row of rows) {
                    if (!row.document) continue;
                    const fields = row.document.fields || {};
                    const location = {
                        code: readFirestoreValue(fields.code) || row.document.name.split("/").pop(),
                        level: readFirestoreValue(fields.level) || "",
                        nameAr: readFirestoreValue(fields.nameAr) || "",
                        nameEn: readFirestoreValue(fields.nameEn) || "",
                        governorateCode: readFirestoreValue(fields.governorateCode) || "",
                        centerCode: readFirestoreValue(fields.centerCode) || "",
                        type: readFirestoreValue(fields.type) || "",
                        status: readFirestoreValue(fields.status) || "",
                        datasetVerified: readFirestoreValue(fields.datasetVerified) === true
                    };
                    byCode.set(location.code, location);
                }
                const locations = [...byCode.values()];
                return json({
                    success: true, locations, count: locations.length,
                    exactMatchOnly: true, normalizedVariants: variants.length,
                    ambiguous: locations.length > 1,
                    autoResolveAllowed: locations.length === 1
                });
            }

            /* OWNER-ONLY IMPORT: EGYPT ADMINISTRATIVE LOCATION REFERENCE */
            if (path === "/owner/seed-egypt-locations") {
                if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
                const owner = await verifyOwner(request, env);
                if (!owner) return json({ error: "Owner access denied" }, 403);
                let body;
                try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
                if (body?.confirm !== "IMPORT_EGYPT_LOCATIONS_V1") return json({ error: "Explicit import confirmation required" }, 400);
                const result = await seedEgyptLocations(owner, env);
                return json({ success: true, imported: result.counts, datasetVersion: result.datasetVersion, sourceIsOfficial: false, datasetVerified: false });
            }

            /* OWNER CONTROL CENTER - ADMIN ONLY */
            if (path === "/owner/accounts") {
                if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
                const owner = await verifyOwner(request, env);
                if (!owner) return json({ error: "Owner access denied" }, 403);
                return json({ success: true, accounts: await listOwnerAccounts(env) });
            }

            if (path === "/owner/account-status") {
                if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
                const owner = await verifyOwner(request, env);
                if (!owner) return json({ error: "Owner access denied" }, 403);
                let body;
                try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
                return await updateOwnerAccountStatus(String(body?.uid || ""), String(body?.status || ""), owner, env);
            }


            /* SUPPORT CENTER - OWNER TICKET MANAGEMENT */
            if (path === "/owner/support/tickets") {
                if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
                const owner = await verifyOwner(request, env);
                if (!owner) return json({ error: "Owner access denied" }, 403);
                const documents = await listSupportRecords("supportTickets", env);
                return json({ success: true, tickets: documents.map(supportTicketFromDocument) });
            }

            if (path === "/owner/support/feedback") {
                if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
                const owner = await verifyOwner(request, env);
                if (!owner) return json({ error: "Owner access denied" }, 403);
                const documents = await listSupportRecords("supportFeedback", env);
                const feedback = documents.map(document => {
                    const fields = document.fields || {};
                    return {
                        id: document.name.split("/").pop(),
                        userId: readFirestoreValue(fields.userId) || "",
                        rating: Number(readFirestoreValue(fields.rating) || 0),
                        message: readFirestoreValue(fields.message) || "",
                        createdAt: readFirestoreValue(fields.createdAt) || null
                    };
                });
                return json({ success: true, feedback });
            }

            if (path === "/owner/support/ticket-update") {
                if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
                const owner = await verifyOwner(request, env);
                if (!owner) return json({ error: "Owner access denied" }, 403);
                let body;
                try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
                return await updateOwnerSupportTicket(body, owner, env);
            }


            /* ASSISTANT V2 — SMART ACTIONS STATUS UPDATE */
            if (path === "/merchant/assistant-v2/status") {
                if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Unauthorized" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") return json({ error: "Active merchant account required" }, 403);
                let body;
                try { body = await request.json(); } catch { return json({ error: "Invalid JSON" }, 400); }
                return await executeAssistantStatusChange(body, user, env);
            }

            /* ROOT */

            if (path === "/") {
                return json({
                    service: "NEXORA STORE API",
                    version: "2.5.4",
                    status: "online"
                });
            }

            /* HEALTH CHECK */

            if (path === "/health") {
                const response = await firestoreRequest(
                    "users?pageSize=1",
                    env
                );

                if (!response.ok) {
                    throw new Error("Firestore unavailable");
                }

                return json({
                    status: "online",
                    firebase: "connected",
                    firestore: "accessible"
                });
            }

            /* SAVE MERCHANT STORE */

            if (path === "/merchant/store") {
                if (request.method !== "POST") {
                    return json({
                        error: "Method not allowed"
                    }, 405);
                }

                const user = await verifyFirebaseUser(
                    request,
                    env
                );

                if (!user) {
                    return json({
                        error: "Unauthorized"
                    }, 401);
                }

                const account = await getMerchantAccount(
                    user.uid,
                    env
                );

                if (!account || account.status !== "active") {
                    return json({
                        error: "Merchant account is not active"
                    }, 403);
                }

                let body;

                try {
                    body = await request.json();

                    if (
                        !body ||
                        typeof body !== "object" ||
                        Array.isArray(body)
                    ) {
                        return json({
                            error: "Invalid store data"
                        }, 400);
                    }
                } catch {
                    return json({
                        error: "Invalid JSON body"
                    }, 400);
                }

                const storeName = cleanCustomerText(
                    body.storeName,
                    80
                );

                const welcomeMessage = cleanCustomerText(
                    body.welcomeMessage,
                    300
                );

                /* SHIPPING RATES VALIDATION */

                const shippingRates = body.shippingRates || {};

                const allowedGovernorates = [
                    "القاهرة",
                    "الجيزة",
                    "الإسكندرية",
                    "القليوبية",
                    "الشرقية",
                    "الدقهلية",
                    "الغربية",
                    "المنوفية",
                    "البحيرة",
                    "كفر الشيخ",
                    "دمياط",
                    "بورسعيد",
                    "الإسماعيلية",
                    "السويس",
                    "شمال سيناء",
                    "جنوب سيناء",
                    "بني سويف",
                    "الفيوم",
                    "المنيا",
                    "أسيوط",
                    "سوهاج",
                    "قنا",
                    "الأقصر",
                    "أسوان",
                    "البحر الأحمر",
                    "الوادي الجديد",
                    "مطروح"
                ];

                if (
                    typeof shippingRates !== "object" ||
                    shippingRates === null ||
                    Array.isArray(shippingRates)
                ) {
                    return json({
                        error: "Invalid shipping rates"
                    }, 400);
                }

                for (const [governorate, price] of Object.entries(
                    shippingRates
                )) {
                    if (
                        !allowedGovernorates.includes(governorate) ||
                        typeof price !== "number" ||
                        !Number.isFinite(price) ||
                        price < 0
                    ) {
                        return json({
                            error: "Invalid shipping rate",
                            governorate
                        }, 400);
                    }
                }

                const requestedSlug = String(
                    body.slug || ""
                ).trim().toLowerCase();

                if (!storeName) {
                    return json({
                        error: "Invalid store information"
                    }, 400);
                }

                if (!isValidSlug(requestedSlug)) {
                    return json({
                        error: "Invalid store slug. Use 3-40 English letters, numbers or hyphens."
                    }, 400);
                }

                const existingStore = await getMerchantStore(
                    user.uid,
                    env
                );

                if (
                    existingStore &&
                    existingStore.slug !== requestedSlug
                ) {
                    return json({
                        error: "Store slug cannot be changed after creation",
                        slug: existingStore.slug
                    }, 409);
                }

                const now = new Date().toISOString();

                const storeDocumentName =
                    `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/merchantStores/${user.uid}`;

                /* SAVE ALL STORE SETTINGS */

                const storeFields = {
                    uid: stringField(user.uid),
                    slug: stringField(requestedSlug),
                    storeName: stringField(storeName),
                    welcomeMessage: stringField(welcomeMessage),
                    coverImage: stringField(cleanCustomerText(body.coverImage, 1500)),

                    shippingRates: stringField(
                        JSON.stringify(shippingRates)
                    ),

                    createdAt: stringField(
                        existingStore?.createdAt || now
                    ),

                    updatedAt: stringField(now)
                };

                const writes = [
                    {
                        update: {
                            name: storeDocumentName,
                            fields: storeFields
                        }
                    }
                ];

                /* RESERVE UNIQUE SLUG ON FIRST CREATION */

                if (!existingStore) {
                    const slugDocumentName =
                        `projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/storeSlugs/${requestedSlug}`;

                    
writes.push({
    update: {
        name: slugDocumentName,
        fields: {
            uid: stringField(user.uid),
            slug: stringField(requestedSlug),
            createdAt: stringField(now)
        }
    },
    currentDocument: {
        exists: false
    }
});

                }

                const commitResponse = await firestoreRequest(
                    ":commit",
                    env,
                    {
                        method: "POST",
                        body: JSON.stringify({ writes })
                    }
                );

                if (!commitResponse.ok) {
                    const errorText = await commitResponse.text();

                    console.error(
                        "Store commit failed:",
                        errorText
                    );

                    if (
                        !existingStore &&
                        errorText.includes("ALREADY_EXISTS")
                    ) {
                        return json({
                            error: "This store link is already taken"
                        }, 409);
                    }

                    return json({
                        error: "Could not save store settings"
                    }, 500);
                }

                return json({
                    success: true,
                    message: "Store settings saved",
                    store: {
                        slug: requestedSlug,
                        storeName,
                        welcomeMessage,
                        coverImage: cleanCustomerText(body.coverImage, 1500),
                        shippingRates,

                        url: `https://nexora-storefront.am9227862.workers.dev/store/${requestedSlug}`
                    }
                });
            }

            /* ASSISTANT V2 — AUTHENTICATED, HUMAN-REVIEWED WHATSAPP ORDER */
            if (path === "/merchant/assistant-v2/whatsapp/orders") {
                if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Invalid or missing login" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") {
                    return json({ error: "Active merchant account required" }, 403);
                }

                const contentLength = Number(request.headers.get("Content-Length") || 0);
                if (contentLength > 32000) return json({ error: "Request is too large" }, 413);

                let body;
                try {
                    const raw = await request.text();
                    if (raw.length > 32000) return json({ error: "Request is too large" }, 413);
                    body = JSON.parse(raw);
                } catch {
                    return json({ error: "Invalid JSON body" }, 400);
                }

                if (!body || typeof body !== "object" || Array.isArray(body) ||
                    body.confirmed !== true || !body.review || body.review.confirmed !== true) {
                    return json({ error: "Explicit human review and confirmation are required" }, 400);
                }
                if (typeof body.requestId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(body.requestId)) {
                    return json({ error: "A valid requestId is required to prevent duplicate WhatsApp orders" }, 400);
                }

                // Reviewer identity is always taken from the verified Firebase token.
                // Client-supplied reviewer IDs are ignored.
                const store = await getMerchantStore(user.uid, env);
                if (!store || !store.slug) return json({ error: "Merchant store is not configured" }, 409);

                const orderPayload = {
                    name: body.customerName,
                    phone: body.phone,
                    governorate: body.governorate,
                    area: body.area,
                    address: body.address,
                    note: body.note,
                    items: body.items
                };

                const syntheticRequest = new Request(request.url, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(orderPayload)
                });

                return await createCustomerOrder(syntheticRequest, store.slug, env, {
                    source: "whatsapp-assistant",
                    reviewedByUid: user.uid,
                    requestId: body.requestId
                });
            }

            /* PUBLIC CUSTOMER ORDER SUBMISSION */

            const customerOrderMatch = path.match(
                /^\/store\/([a-z0-9-]+)\/orders$/
            );

            if (customerOrderMatch) {
                if (request.method !== "POST") {
                    return json({
                        error: "Method not allowed"
                    }, 405);
                }

                return await createCustomerOrder(
                    request,
                    customerOrderMatch[1],
                    env
                );
            }

            /* PUBLIC STORE INFORMATION */

            const publicStoreMatch = path.match(
                /^\/store\/([a-z0-9-]+)$/
            );

            if (publicStoreMatch) {
                if (request.method !== "GET") {
                    return json({
                        error: "Method not allowed"
                    }, 405);
                }

                const slug = publicStoreMatch[1];

                const owner = await getPublicStoreOwner(
                    slug,
                    env
                );

                if (!owner) {
                    return json({
                        error: "Store not found or unavailable"
                    }, 404);
                }

                const merchantProducts = await getMerchantProducts(
                    owner.uid,
                    env
                );

                return json({
                    success: true,

                    store: {
                        name: owner.store.storeName,
                        welcomeMessage: owner.store.welcomeMessage,
                        coverImage: owner.store.coverImage || "",
                        slug: owner.store.slug,
                        shippingRates:
                            owner.store.shippingRates || {}
                    },

                    products: merchantProducts
                });
            }


            /* SUPPORT CENTER - AUTHENTICATED MERCHANT */
            if (path === "/merchant/support/tickets" || path === "/merchant/support/feedback") {
                if (!["GET", "POST"].includes(request.method)) return json({ error: "Method not allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Invalid or missing login" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") return json({ error: "Active merchant account required" }, 403);

                if (path === "/merchant/support/feedback") {
                    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
                    return await createMerchantSupportFeedback(request, user, env);
                }
                if (request.method === "POST") return await createMerchantSupportTicket(request, user, account, env);
                const documents = await listSupportRecords("supportTickets", env, user.uid);
                return json({ success: true, tickets: documents.map(supportTicketFromDocument) });
            }

            /* MERCHANT AUTHENTICATION */


            /* FIRESTORE-GROUNDED ASSISTANT CONTEXT — READ ONLY */
            
            /* SMART ACTIONS — SERVER-SIDE READ, PREVIEW, CONFIRM, WRITE, VERIFY */
            if (path === "/merchant/assistant/command") {
                if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Invalid or missing login" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") return json({ error: "Active merchant account required" }, 403);
                let body;
                try {
                    const raw = await request.text();
                    if (raw.length > 80000) return json({ error: "Request is too large" }, 413);
                    body = JSON.parse(raw);
                } catch {
                    return json({ error: "Invalid JSON body" }, 400);
                }
                const action = String(body?.action || "");
                const requestId = String(body?.requestId || "");
                if (!/^[A-Za-z0-9_-]{8,100}$/.test(requestId) ||
                    !["list_products", "update_product_price", "update_product_stock", "create_product", "delete_product", "delete_record", "update_record", "delete_records", "create_expense", "update_expense", "save_rule", "list_rules"].includes(action)) {
                    return json({ error: "Unsupported or invalid command" }, 400);
                }
                const auditId = "assistant-" + user.uid + "-" + requestId;
                const auditPath = "assistantActionLogs/" + encodeURIComponent(auditId);
                if (await getFirestoreDocument(auditPath, env)) {
                    return json({ error: "request_already_processed", requestId }, 409);
                }
                const confirmed = body.confirmed === true;
                const now = new Date().toISOString();


                if (action === "list_rules") {
                    const response = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({ structuredQuery: {
                            from: [{ collectionId: "assistantBusinessMemory" }],
                            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: stringField(user.uid) } },
                            limit: 101
                        } })
                    });
                    if (!response.ok) return json({ error: "Could not read merchant operating rules" }, 502);
                    const rows = (await response.json()).filter(row => row.document).map(row => row.document);
                    const rules = rows.slice(0, 100).map(doc => ({
                        id: doc.name.split("/").pop(),
                        rule: String(readFirestoreValue(doc.fields?.rule) || ""),
                        createdAt: readFirestoreValue(doc.fields?.createdAt) || null
                    }));
                    return json({ success: true, rules, truncated: rows.length > 100 });
                }

                if (action === "save_rule") {
                    const rule = String(body.rule || "").trim();
                    if (!rule || rule.length > 500) return json({ error: "Invalid operating rule" }, 400);
                    const query = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({ structuredQuery: {
                            from: [{ collectionId: "assistantBusinessMemory" }],
                            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: stringField(user.uid) } },
                            limit: 101
                        } })
                    });
                    if (!query.ok) return json({ error: "Could not validate operating rule" }, 502);
                    const existing = (await query.json()).filter(row => row.document).map(row => row.document);
                    if (existing.length > 100) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const duplicate = existing.find(doc => normalizeAssistantName(readFirestoreValue(doc.fields?.rule)) === normalizeAssistantName(rule));
                    if (duplicate) return json({ success: true, unchanged: true, rule: readFirestoreValue(duplicate.fields?.rule) });
                    const ruleId = "assistant-rule-" + user.uid + "-" + requestId;
                    const rulePath = "assistantBusinessMemory/" + encodeURIComponent(ruleId);
                    const writes = [
                        { update: { name: firestoreDocumentName(rulePath, env), fields: toFirestoreFields({
                            id: ruleId, userId: user.uid, rule, createdAt: now, updatedAt: now
                        }) }, currentDocument: { exists: false } },
                        { update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                            id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                            requestId, actionType: "assistant_memory_rule_create", ruleId, rule, createdAt: now
                        }) }, currentDocument: { exists: false } }
                    ];
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) return json({ error: "Operating rule was not confirmed; inspect memory before retrying", requestId }, 502);
                    const [savedRule, savedAudit] = await Promise.all([
                        getFirestoreDocument(rulePath, env), getFirestoreDocument(auditPath, env)
                    ]);
                    if (!savedRule || readFirestoreValue(savedRule.fields?.userId) !== user.uid ||
                        readFirestoreValue(savedRule.fields?.rule) !== rule ||
                        !savedAudit || readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(savedAudit.fields?.requestId) !== requestId) {
                        return json({ error: "Operating rule saved but verification failed; inspect memory before retrying", requestId }, 502);
                    }
                    return json({ success: true, verified: true, created: true, ruleId, rule, requestId });
                }

                if (action === "list_products") {
                    const snapshot = await getMerchantAssistantCollection("products", user.uid, env);
                    const products = snapshot.records.map(product => ({
                        id: product.id,
                        name: String(product.name || ""),
                        price: Number.isFinite(Number(product.price)) ? Number(product.price) : null,
                        stock: Number.isFinite(Number(product.stock)) ? Number(product.stock) : null,
                        active: product.active === true,
                        sku: String(product.sku || ""),
                        category: String(product.category || "")
                    }));
                    return json({ success: true, products, returnedCount: products.length, truncated: snapshot.truncated });
                }


                if (action === "delete_record") {
                    const collection = String(body.collection || "");
                    const recordNumber = String(body.recordNumber || "").trim();
                    if (!["orders", "invoices"].includes(collection) || !recordNumber || recordNumber.length > 80) {
                        return json({ error: "invalid_record_delete_scope" }, 400);
                    }
                    const query = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({ structuredQuery: {
                            from: [{ collectionId: collection }],
                            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: stringField(user.uid) } },
                            limit: 501
                        } })
                    });
                    if (!query.ok) return json({ error: "Could not read records for deletion preview" }, 502);
                    const rows = (await query.json()).filter(row => row.document).map(row => row.document);
                    if (rows.length > 500) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const matches = rows.filter(doc => {
                        const fields = doc.fields || {};
                        if (readFirestoreValue(fields.userId) !== user.uid) return false;
                        const values = [doc.name.split("/").pop(), readFirestoreValue(fields.id),
                            readFirestoreValue(fields.orderNumber), readFirestoreValue(fields.invoiceNumber),
                            readFirestoreValue(fields.number), readFirestoreValue(fields.code)]
                            .filter(value => value != null).map(value => String(value).toLowerCase());
                        return values.includes(recordNumber.toLowerCase());
                    });
                    if (!matches.length) return json({ error: "no_matching_record" }, 404);
                    if (matches.length !== 1) return json({ error: "ambiguous_record_number", candidates: matches.slice(0, 5).map(doc => doc.name.split("/").pop()) }, 409);
                    const doc = matches[0];
                    const recordId = doc.name.split("/").pop();
                    const label = String(readFirestoreValue(doc.fields?.customerName) ||
                        readFirestoreValue(doc.fields?.name) || recordId).slice(0, 120);
                    const previewVersion = { id: recordId, updateTime: doc.updateTime || null };
                    if (!confirmed) return json({ success: true, requiresConfirmation: true, collection, recordId, label, previewVersion });
                    const expected = body.previewVersion;
                    if (!expected || String(expected.id) !== recordId ||
                        (expected.updateTime || null) !== (doc.updateTime || null)) {
                        return json({ error: "record_changed_since_preview", requiresNewPreview: true }, 409);
                    }
                    let transaction = null;
                    let restoredProductUnits = 0;
                    let restoredProductsCount = 0;
                    const expectedProductStocks = [];
                    try {
                        transaction = await beginFirestoreTransaction(env);
                        const transactionalOrderResponse = await firestoreRequest(
                            collection + "/" + encodeURIComponent(recordId) + "?transaction=" + encodeURIComponent(transaction), env
                        );
                        if (!transactionalOrderResponse.ok) {
                            await rollbackFirestoreTransaction(transaction, env);
                            return json({ error: "Could not re-read the target record inside the deletion transaction", requestId }, 502);
                        }
                        const transactionalOrder = await transactionalOrderResponse.json();
                        if (readFirestoreValue(transactionalOrder.fields?.userId) !== user.uid) {
                            await rollbackFirestoreTransaction(transaction, env);
                            return json({ error: "Record ownership changed; deletion was stopped", requestId }, 403);
                        }
                        if ((transactionalOrder.updateTime || null) !== (expected.updateTime || null)) {
                            await rollbackFirestoreTransaction(transaction, env);
                            return json({ error: "record_changed_since_preview", requiresNewPreview: true }, 409);
                        }

                        const writes = [];
                        if (collection === "orders") {
                            const rawItems = readFirestoreValue(transactionalOrder.fields?.items);
                            const items = Array.isArray(rawItems) ? rawItems : [];
                            const inventoryTotals = new Map();
                            for (const item of items) {
                                const productId = String(item?.productId || "").trim();
                                if (!productId) continue;
                                const quantity = Number(item?.quantity);
                                if (!Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
                                    await rollbackFirestoreTransaction(transaction, env);
                                    return json({ error: "Order contains an invalid product quantity; nothing was deleted", requestId }, 409);
                                }
                                inventoryTotals.set(productId, (inventoryTotals.get(productId) || 0) + quantity);
                            }

                            for (const [productId, quantity] of inventoryTotals.entries()) {
                                const productResponse = await firestoreRequest(
                                    "products/" + encodeURIComponent(productId) + "?transaction=" + encodeURIComponent(transaction), env
                                );
                                if (!productResponse.ok) {
                                    await rollbackFirestoreTransaction(transaction, env);
                                    return json({ error: "A linked product is missing; order deletion stopped to avoid an incomplete stock adjustment", productId, requestId }, 409);
                                }
                                const productDoc = await productResponse.json();
                                if (readFirestoreValue(productDoc.fields?.userId) !== user.uid) {
                                    await rollbackFirestoreTransaction(transaction, env);
                                    return json({ error: "A linked product does not belong to this merchant; deletion was stopped", productId, requestId }, 403);
                                }
                                const oldStock = Number(readFirestoreValue(productDoc.fields?.stock));
                                if (!Number.isInteger(oldStock) || oldStock < 0 || oldStock + quantity > 100000000) {
                                    await rollbackFirestoreTransaction(transaction, env);
                                    return json({ error: "A linked product has an invalid stock value; nothing was deleted", productId, requestId }, 409);
                                }
                                const newStock = oldStock + quantity;
                                const productWasAutoHiddenByEmptyStock =
                                    oldStock === 0 &&
                                    readFirestoreValue(transactionalOrder.fields?.source) !== "manual";
                                writes.push({
                                    update: {
                                        name: productDoc.name,
                                        fields: toFirestoreFields({
                                            stock: newStock,
                                            ...(productWasAutoHiddenByEmptyStock ? { active: true } : {}),
                                            updatedAt: now
                                        })
                                    },
                                    updateMask: { fieldPaths: productWasAutoHiddenByEmptyStock
                                        ? ["stock", "active", "updatedAt"]
                                        : ["stock", "updatedAt"] },
                                    currentDocument: productDoc.updateTime ? { updateTime: productDoc.updateTime } : { exists: true }
                                });
                                expectedProductStocks.push({ productId, stock: newStock });
                                restoredProductUnits += quantity;
                                restoredProductsCount++;
                            }
                        }

                        writes.push(
                            { delete: transactionalOrder.name, currentDocument: transactionalOrder.updateTime ? { updateTime: transactionalOrder.updateTime } : { exists: true } },
                            { update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                                id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                                requestId, actionType: "assistant_record_delete", collection, recordId,
                                recordLabel: label, recordNumber, restoredProductUnits, restoredProductsCount, createdAt: now
                            }) }, currentDocument: { exists: false } }
                        );
                        const commit = await firestoreRequest(":commit", env, {
                            method: "POST",
                            body: JSON.stringify({ transaction, writes })
                        });
                        if (!commit.ok) {
                            await rollbackFirestoreTransaction(transaction, env);
                            return json({ error: "Record deletion and linked stock restoration were not committed; inspect before retrying", requestId }, 502);
                        }
                    } catch (error) {
                        await rollbackFirestoreTransaction(transaction, env);
                        console.error("Assistant record deletion transaction failed:", error);
                        return json({ error: "Record deletion transaction failed; no success was reported", requestId }, 502);
                    }

                    const [remaining, audit, productChecks] = await Promise.all([
                        getFirestoreDocument(collection + "/" + encodeURIComponent(recordId), env),
                        getFirestoreDocument(auditPath, env),
                        Promise.all(expectedProductStocks.map(async expectedProduct => {
                            const saved = await getFirestoreDocument("products/" + encodeURIComponent(expectedProduct.productId), env);
                            return !!saved &&
                                readFirestoreValue(saved.fields?.userId) === user.uid &&
                                Number(readFirestoreValue(saved.fields?.stock)) === expectedProduct.stock;
                        }))
                    ]);
                    if (remaining || !audit ||
                        readFirestoreValue(audit.fields?.userId) !== user.uid ||
                        readFirestoreValue(audit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(audit.fields?.requestId) !== requestId ||
                        readFirestoreValue(audit.fields?.actionType) !== "assistant_record_delete" ||
                        readFirestoreValue(audit.fields?.collection) !== collection ||
                        readFirestoreValue(audit.fields?.recordId) !== recordId ||
                        Number(readFirestoreValue(audit.fields?.restoredProductUnits) || 0) !== restoredProductUnits ||
                        Number(readFirestoreValue(audit.fields?.restoredProductsCount) || 0) !== restoredProductsCount ||
                        productChecks.some(ok => !ok)) {
                        return json({ error: "Deletion or linked stock verification failed; inspect the record and products before retrying", requestId }, 502);
                    }
                    return json({
                        success: true, verified: true, deleted: true, collection, recordId,
                        recordLabel: label, restoredProductUnits, restoredProductsCount, requestId
                    });
                }

                if (action === "update_record") {
                    const rawCollection = String(body.collection || "").trim().toLowerCase();
                    const collection = ({ order: "orders", orders: "orders", طلب: "orders", الطلبات: "orders",
                        invoice: "invoices", invoices: "invoices", فاتورة: "invoices", الفواتير: "invoices" })[rawCollection] || rawCollection;
                    const recordNumber = String(body.recordNumber || "").trim().toLowerCase();
                    const rawField = String(body.field || "").trim();
                    const fieldAliases = {
                        "رقم الهاتف": "phone", "رقم هاتف": "phone", "الهاتف": "phone",
                        "التليفون": "phone", "التلفون": "phone", "phoneNumber": "phone",
                        "اسم العميل": "customerName", "اسم": "customerName",
                        "المحافظة": "governorate", "المحافظه": "governorate",
                        "المنطقة": "area", "المنطقه": "area", "العنوان": "address",
                        "ملاحظة": "note", "ملاحظه": "note", "ملاحظات": "note"
                    };
                    const field = fieldAliases[rawField] || rawField;
                    const allowedFields = {
                        customerName: { label: "اسم العميل", max: 100 },
                        phone: { label: "رقم الهاتف", max: 30 },
                        governorate: { label: "المحافظة", max: 60 },
                        area: { label: "المنطقة", max: 100 },
                        address: { label: "العنوان", max: 500 },
                        note: { label: "الملاحظة", max: 1000 }
                    };
                    const spec = allowedFields[field];
                    let newValue = String(body.newValue ?? "").trim();
                    if (field === "phone") {
                        newValue = newValue.replace(/[٠-٩]/g, digit => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
                            .replace(/[۰-۹]/g, digit => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)));
                    }
                    const validation = {
                        collectionValid: ["orders", "invoices"].includes(collection),
                        recordNumberPresent: Boolean(recordNumber),
                        recordNumberLengthValid: recordNumber.length <= 80,
                        fieldValid: Boolean(spec),
                        valuePresent: Boolean(newValue),
                        valueLengthValid: Boolean(spec) && newValue.length <= spec.max,
                        normalizedCollection: collection,
                        normalizedField: field
                    };
                    if (!validation.collectionValid || !validation.recordNumberPresent ||
                        !validation.recordNumberLengthValid || !validation.fieldValid ||
                        !validation.valuePresent || !validation.valueLengthValid) {
                        return json({ error: "invalid_record_update_scope_or_value", validation }, 400);
                    }
                    if (field === "phone") {
                        const digits = newValue.replace(/\D/g, "");
                        if (digits.length < 7 || digits.length > 15) return json({ error: "invalid_phone_number" }, 400);
                    }
                    const query = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({ structuredQuery: {
                            from: [{ collectionId: collection }],
                            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: stringField(user.uid) } },
                            limit: 501
                        } })
                    });
                    if (!query.ok) return json({ error: "Could not read records for update preview" }, 502);
                    const rows = (await query.json()).filter(row => row.document).map(row => row.document);
                    if (rows.length > 500) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const matches = rows.filter(doc => {
                        const fields = doc.fields || {};
                        if (readFirestoreValue(fields.userId) !== user.uid) return false;
                        const values = [doc.name.split("/").pop(), readFirestoreValue(fields.id),
                            readFirestoreValue(fields.orderNumber), readFirestoreValue(fields.invoiceNumber),
                            readFirestoreValue(fields.number), readFirestoreValue(fields.code)]
                            .filter(value => value != null).map(value => String(value).toLowerCase());
                        return values.includes(recordNumber);
                    });
                    if (!matches.length) return json({ error: "no_matching_record" }, 404);
                    if (matches.length !== 1) return json({ error: "ambiguous_record_number", candidates: matches.slice(0, 5).map(doc => doc.name.split("/").pop()) }, 409);
                    const doc = matches[0];
                    const recordId = doc.name.split("/").pop();
                    const previousValue = readFirestoreValue(doc.fields?.[field]) ?? "";
                    const label = String(readFirestoreValue(doc.fields?.customerName) ||
                        readFirestoreValue(doc.fields?.name) || recordId).slice(0, 120);
                    const previewVersion = { id: recordId, updateTime: doc.updateTime || null };
                    if (!confirmed) return json({ success: true, requiresConfirmation: true, collection, recordId,
                        label, field, fieldLabel: spec.label, previousValue, newValue, previewVersion });
                    const expected = body.previewVersion;
                    if (!expected || String(expected.id) !== recordId ||
                        (expected.updateTime || null) !== (doc.updateTime || null)) {
                        return json({ error: "record_changed_since_preview", requiresNewPreview: true }, 409);
                    }
                    const writes = [
                        { update: { name: doc.name, fields: toFirestoreFields({ [field]: newValue, updatedAt: now }) },
                            updateMask: { fieldPaths: [field, "updatedAt"] },
                            currentDocument: doc.updateTime ? { updateTime: doc.updateTime } : { exists: true } },
                        { update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                            id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                            requestId, actionType: "assistant_record_update", collection, recordId,
                            recordLabel: label, recordNumber, field, previousValue, newValue, createdAt: now
                        }) }, currentDocument: { exists: false } }
                    ];
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) return json({ error: "Record update commit failed; inspect before retrying", requestId }, 502);
                    const [saved, audit] = await Promise.all([
                        getFirestoreDocument(collection + "/" + encodeURIComponent(recordId), env),
                        getFirestoreDocument(auditPath, env)
                    ]);
                    if (!saved || readFirestoreValue(saved.fields?.userId) !== user.uid ||
                        readFirestoreValue(saved.fields?.[field]) !== newValue ||
                        readFirestoreValue(saved.fields?.updatedAt) !== now ||
                        !audit || readFirestoreValue(audit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(audit.fields?.requestId) !== requestId ||
                        readFirestoreValue(audit.fields?.recordId) !== recordId) {
                        return json({ error: "Record update sent but verification failed; inspect before retrying", requestId }, 502);
                    }
                    return json({ success: true, verified: true, updatedRecord: true, collection, recordId,
                        recordLabel: label, field, fieldLabel: spec.label, previousValue, newValue, requestId });
                }

                if (action === "delete_records") {
                    const collection = String(body.collection || "");
                    const allowedCollections = ["invoices", "orders", "products", "expenses"];
                    if (!allowedCollections.includes(collection)) return json({ error: "unsupported_collection" }, 400);
                    const query = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({ structuredQuery: {
                            from: [{ collectionId: collection }],
                            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: stringField(user.uid) } },
                            limit: 101
                        } })
                    });
                    if (!query.ok) return json({ error: "Could not read records for deletion preview" }, 502);
                    const rows = (await query.json()).filter(row => row.document).map(row => row.document);
                    if (rows.length > 100) return json({ error: "delete_scope_too_large_refine_filters", limit: 100 }, 413);
                    const records = rows.filter(doc => readFirestoreValue(doc.fields?.userId) === user.uid)
                        .map(doc => ({ id: doc.name.split("/").pop(), updateTime: doc.updateTime || null,
                            label: String(readFirestoreValue(doc.fields?.customerName) ||
                                readFirestoreValue(doc.fields?.name) ||
                                readFirestoreValue(doc.fields?.title) ||
                                readFirestoreValue(doc.fields?.orderNumber) ||
                                readFirestoreValue(doc.fields?.invoiceNumber) || doc.name.split("/").pop()).slice(0, 120) }));
                    if (!records.length) return json({ success: true, unchanged: true, matched: 0, collection });
                    if (!confirmed) return json({ success: true, requiresConfirmation: true, action, collection,
                        matched: records.length, records: records.slice(0, 30), recordIds: records.map(r => r.id),
                        previewVersions: records.map(r => ({ id: r.id, updateTime: r.updateTime })) });
                    const expected = Array.isArray(body.previewVersions) ? body.previewVersions : [];
                    if (!expected.length || expected.length !== records.length ||
                        expected.some(item => !records.some(current => current.id === String(item?.id) &&
                            (current.updateTime || null) === (item?.updateTime || null)))) {
                        return json({ error: "records_changed_since_preview", requiresNewPreview: true }, 409);
                    }
                    const writes = records.map(record => ({
                        delete: firestoreDocumentName(collection + "/" + encodeURIComponent(record.id), env),
                        currentDocument: record.updateTime ? { updateTime: record.updateTime } : { exists: true }
                    }));
                    writes.push({
                        update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                            id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                            requestId, actionType: "assistant_records_bulk_delete", collection,
                            deletedCount: records.length, recordIds: records.map(r => r.id),
                            recordLabels: records.slice(0, 30).map(r => r.label), createdAt: now
                        }) },
                        currentDocument: { exists: false }
                    });
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) return json({ error: "Deletion commit failed; inspect records before retrying", requestId }, 502);
                    const [remaining, audit] = await Promise.all([
                        Promise.all(records.map(r => getFirestoreDocument(collection + "/" + encodeURIComponent(r.id), env))),
                        getFirestoreDocument(auditPath, env)
                    ]);
                    if (remaining.some(Boolean) || !audit ||
                        readFirestoreValue(audit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(audit.fields?.requestId) !== requestId ||
                        Number(readFirestoreValue(audit.fields?.deletedCount) || 0) !== records.length) {
                        return json({ error: "Deletion sent but verification failed; inspect records", requestId }, 502);
                    }
                    return json({ success: true, verified: true, deleted: true, collection, deletedCount: records.length, requestId });
                }

                if (action === "create_product") {
                    const productName = String(body.productName || "").trim();
                    const price = Number(body.price);
                    const stock = Number(body.stock);
                    const category = String(body.category || "").trim().slice(0, 80);
                    if (!productName || productName.length > 120 || !Number.isFinite(price) || price < 0 ||
                        !Number.isInteger(stock) || stock < 0) {
                        return json({ error: "Invalid product name, price, or stock" }, 400);
                    }
                    const existing = await getMerchantAssistantCollection("products", user.uid, env);
                    if (existing.truncated) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const sameName = existing.records.filter(p => normalizeAssistantName(p.name) === normalizeAssistantName(productName));
                    if (sameName.length) return json({ error: "product_name_already_exists", candidates: sameName.slice(0, 5).map(p => p.name) }, 409);
                    if (!confirmed) return json({ success: true, requiresConfirmation: true, requestId, action, productName, price, stock, category });
                    const productId = "assistant-product-" + user.uid + "-" + requestId;
                    const productPath = "products/" + encodeURIComponent(productId);
                    const fields = {
                        id: productId, userId: user.uid, name: productName, description: "",
                        price, costPrice: null, stock, category, active: stock > 0,
                        featured: false, images: [], colors: [], sizes: [], createdAt: now, updatedAt: now
                    };
                    const writes = [
                        { update: { name: firestoreDocumentName(productPath, env), fields: toFirestoreFields(fields) }, currentDocument: { exists: false } },
                        { update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                            id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                            requestId, actionType: "assistant_product_create", productId, productName,
                            price, stock, category, createdAt: now
                        }) }, currentDocument: { exists: false } }
                    ];
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) return json({ error: "Product creation was not confirmed; inspect the product list before retrying", requestId }, 502);
                    const [savedProduct, savedAudit] = await Promise.all([
                        getFirestoreDocument(productPath, env), getFirestoreDocument(auditPath, env)
                    ]);
                    if (!savedProduct || readFirestoreValue(savedProduct.fields?.userId) !== user.uid ||
                        readFirestoreValue(savedProduct.fields?.name) !== productName ||
                        Number(readFirestoreValue(savedProduct.fields?.price)) !== price ||
                        Number(readFirestoreValue(savedProduct.fields?.stock)) !== stock ||
                        !savedAudit || readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(savedAudit.fields?.requestId) !== requestId) {
                        return json({ error: "Product created but verification failed; inspect records before retrying", requestId }, 502);
                    }
                    return json({ success: true, verified: true, created: true, productId, productName, price, stock, category, requestId });
                }

                if (action === "delete_product") {
                    const productName = String(body.productName || "").trim();
                    if (!productName || productName.length > 120) return json({ error: "Invalid product name" }, 400);
                    const snapshot = await getMerchantAssistantCollection("products", user.uid, env);
                    if (snapshot.truncated) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const matches = snapshot.records.filter(p => normalizeAssistantName(p.name) === normalizeAssistantName(productName));
                    if (!matches.length) return json({ error: "no_matching_product" }, 404);
                    if (matches.length > 1) return json({ error: "ambiguous_product", candidates: matches.slice(0, 5).map(p => p.name) }, 409);
                    const product = matches[0];
                    const productPath = "products/" + encodeURIComponent(product.id);
                    const current = await getFirestoreDocument(productPath, env);
                    if (!current || readFirestoreValue(current.fields?.userId) !== user.uid) return json({ error: "no_matching_product" }, 404);
                    if (!confirmed) return json({
                        success: true, requiresConfirmation: true, requestId, action,
                        productId: product.id, productName: String(readFirestoreValue(current.fields?.name) || productName),
                        productUpdateTime: current.updateTime || null
                    });
                    if ((body.productUpdateTime || null) !== (current.updateTime || null)) {
                        return json({ error: "product_changed_since_preview" }, 409);
                    }
                    const writes = [
                        { delete: current.name, currentDocument: current.updateTime ? { updateTime: current.updateTime } : { exists: true } },
                        { update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                            id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                            requestId, actionType: "assistant_product_delete", productId: product.id,
                            productName: String(readFirestoreValue(current.fields?.name) || productName),
                            previousPrice: readFirestoreValue(current.fields?.price) ?? null,
                            previousStock: readFirestoreValue(current.fields?.stock) ?? null,
                            createdAt: now
                        }) }, currentDocument: { exists: false } }
                    ];
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) return json({ error: "Product deletion was not confirmed; inspect the product before retrying", requestId }, 502);
                    const [deletedProduct, savedAudit] = await Promise.all([
                        getFirestoreDocument(productPath, env), getFirestoreDocument(auditPath, env)
                    ]);
                    if (deletedProduct || !savedAudit || readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(savedAudit.fields?.requestId) !== requestId) {
                        return json({ error: "Deletion sent but verification failed; inspect records before retrying", requestId }, 502);
                    }
                    return json({ success: true, verified: true, deleted: true, productId: product.id, productName, requestId });
                }

                if (action === "update_product_price" || action === "update_product_stock") {
                    const productName = String(body.productName || "").trim();
                    const value = Number(body.value);
                    const field = action === "update_product_price" ? "price" : "stock";
                    if (!productName || productName.length > 120 || !Number.isFinite(value) || value < 0 ||
                        (field === "stock" && !Number.isInteger(value))) {
                        return json({ error: "Invalid product name or value" }, 400);
                    }
                    const query = await firestoreRequest(":runQuery", env, {
                        method: "POST",
                        body: JSON.stringify({ structuredQuery: {
                            from: [{ collectionId: "products" }],
                            where: { fieldFilter: { field: { fieldPath: "userId" }, op: "EQUAL", value: { stringValue: user.uid } } },
                            limit: 501
                        } })
                    });
                    if (!query.ok) return json({ error: "Could not read merchant products" }, 502);
                    const rows = await query.json();
                    const documents = rows.filter(row => row?.document).map(row => row.document);
                    if (documents.length > 500) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const normalizeName = value => String(value || "").normalize("NFKC")
                        .replace(/[\\u064B-\\u065F\\u0670]/g, "")
                        .replace(/[أإآ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه")
                        .replace(/\\s+/g, " ").trim().toLowerCase();
                    const matches = documents.filter(document => {
                        const fields = document.fields || {};
                        return readFirestoreValue(fields.userId) === user.uid &&
                            normalizeName(readFirestoreValue(fields.name)) === normalizeName(productName);
                    });
                    if (!matches.length) return json({ error: "no_matching_product" }, 404);
                    if (matches.length > 1) {
                        return json({ error: "ambiguous_product", candidates: matches.slice(0, 5).map(doc => readFirestoreValue(doc.fields?.name) || "منتج") }, 409);
                    }
                    const product = matches[0];
                    const savedName = readFirestoreValue(product.fields?.name) || productName;
                    const rawPreviousValue = product.fields?.[field] === undefined ? null : readFirestoreValue(product.fields[field]);
                    const previousValue = rawPreviousValue === null ? null : Number(rawPreviousValue);
                    if (previousValue !== null && !Number.isFinite(previousValue)) return json({ error: "Current product value is not numeric; manual review is required" }, 409);
                    if (previousValue === value) return json({ success: true, unchanged: true, productName: savedName, currentValue: value });
                    if (confirmed) {
                        const expectedPreviousValue = body.expectedPreviousValue === null ? null : Number(body.expectedPreviousValue);
                        if (expectedPreviousValue !== previousValue) {
                            return json({ error: "product_changed_since_preview" }, 409);
                        }
                    }
                    if (!confirmed) {
                        return json({
                            success: true, requiresConfirmation: true, requestId, action,
                            productName: savedName, field, previousValue, newValue: value
                        });
                    }
                    const writes = [
                        {
                            update: { name: product.name, fields: { [field]: toFirestoreValue(value), updatedAt: stringField(now) } },
                            updateMask: { fieldPaths: [field, "updatedAt"] },
                            currentDocument: product.updateTime ? { updateTime: product.updateTime } : { exists: true }
                        },
                        {
                            update: {
                                name: firestoreDocumentName(auditPath, env),
                                fields: toFirestoreFields({
                                    id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                                    requestId, actionType: field === "price" ? "assistant_product_price_update" : "assistant_product_stock_update",
                                    productId: product.name.split("/").pop(), productName: savedName,
                                    previousValue, newValue: value, createdAt: now
                                })
                            },
                            currentDocument: { exists: false }
                        }
                    ];
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) {
                        let firestoreError = "";
                        try { firestoreError = (await commit.clone().text()).slice(0, 3000); } catch {}
                        console.error("SMART_ACTION_PRODUCT_COMMIT_FAILED", JSON.stringify({
                            requestId, action, status: commit.status, firestoreError
                        }));
                        return json({ error: "Product update was not confirmed; inspect the product before retrying", requestId, firestoreStatus: commit.status }, 502);
                    }
                    const [savedProduct, savedAudit] = await Promise.all([
                        getFirestoreDocument("products/" + encodeURIComponent(product.name.split("/").pop()), env),
                        getFirestoreDocument(auditPath, env)
                    ]);
                    if (!savedProduct || readFirestoreValue(savedProduct.fields?.userId) !== user.uid ||
                        Number(readFirestoreValue(savedProduct.fields?.[field])) !== value ||
                        !savedAudit || readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(savedAudit.fields?.tenantUid) !== user.uid ||
                        readFirestoreValue(savedAudit.fields?.requestId) !== requestId) {
                        return json({ error: "Commit sent but product or audit verification failed; inspect records before retrying", requestId }, 502);
                    }
                    return json({ success: true, verified: true, changed: true, productName: savedName, field, previousValue, newValue: value, requestId });
                }


                if (action === "update_expense") {
                    const expenseTitle = String(body.expenseTitle || "").trim();
                    const amount = Number(body.amount);
                    if (!expenseTitle || expenseTitle.length > 120 || !Number.isFinite(amount) || amount <= 0) {
                        return json({ error: "Invalid expense title or amount" }, 400);
                    }
                    const snapshot = await getMerchantAssistantCollection("expenses", user.uid, env);
                    if (snapshot.truncated) return json({ error: "scope_too_large_refine_filters" }, 409);
                    const matches = snapshot.records.filter(item => normalizeAssistantName(item.title) === normalizeAssistantName(expenseTitle));
                    if (!matches.length) return json({ error: "no_matching_expense" }, 404);
                    if (matches.length > 1) return json({ error: "ambiguous_expense", candidates: matches.slice(0, 5).map(item => item.title) }, 409);
                    const expense = matches[0];
                    const expensePath = "expenses/" + encodeURIComponent(expense.id);
                    const current = await getFirestoreDocument(expensePath, env);
                    if (!current || readFirestoreValue(current.fields?.userId) !== user.uid) return json({ error: "no_matching_expense" }, 404);
                    const previousValue = Number(readFirestoreValue(current.fields?.amount));
                    if (!Number.isFinite(previousValue)) return json({ error: "expense_amount_not_numeric" }, 409);
                    if (previousValue === amount) return json({ success: true, unchanged: true, expenseTitle, currentValue: amount });
                    if (!confirmed) return json({
                        success: true, requiresConfirmation: true, requestId, action, expenseTitle,
                        previousValue, newValue: amount, expenseUpdateTime: current.updateTime || null
                    });
                    if ((body.expectedPreviousValue == null ? null : Number(body.expectedPreviousValue)) !== previousValue ||
                        (body.expenseUpdateTime || null) !== (current.updateTime || null)) {
                        return json({ error: "expense_changed_since_preview" }, 409);
                    }
                    const writes = [
                        { update: { name: current.name, fields: { amount: toFirestoreValue(amount), updatedAt: stringField(now) } },
                          updateMask: { fieldPaths: ["amount", "updatedAt"] },
                          currentDocument: current.updateTime ? { updateTime: current.updateTime } : { exists: true } },
                        { update: { name: firestoreDocumentName(auditPath, env), fields: toFirestoreFields({
                            id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                            requestId, actionType: "assistant_expense_update", expenseId: expense.id,
                            title: expenseTitle, previousValue, newValue: amount, createdAt: now
                        }) }, currentDocument: { exists: false } }
                    ];
                    const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                    if (!commit.ok) return json({ error: "Expense update was not confirmed; inspect expenses before retrying", requestId }, 502);
                    const [savedExpense, savedAudit] = await Promise.all([
                        getFirestoreDocument(expensePath, env), getFirestoreDocument(auditPath, env)
                    ]);
                    if (!savedExpense || readFirestoreValue(savedExpense.fields?.userId) !== user.uid ||
                        Number(readFirestoreValue(savedExpense.fields?.amount)) !== amount ||
                        !savedAudit || readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
                        readFirestoreValue(savedAudit.fields?.requestId) !== requestId) {
                        return json({ error: "Expense update sent but verification failed; inspect records before retrying", requestId }, 502);
                    }
                    return json({ success: true, verified: true, updated: true, expenseTitle, previousValue, newValue: amount, requestId });
                }

                const title = String(body.title || "").trim();
                const amount = Number(body.amount);
                if (!title || title.length > 120 || !Number.isFinite(amount) || amount <= 0) {
                    return json({ error: "Invalid expense title or amount" }, 400);
                }
                if (!confirmed) return json({ success: true, requiresConfirmation: true, requestId, action, title, amount });
                const expenseId = "assistant-" + user.uid + "-" + requestId;
                const expensePath = "expenses/" + encodeURIComponent(expenseId);
                if (await getFirestoreDocument(expensePath, env)) return json({ error: "request_already_processed", requestId }, 409);
                const date = new Intl.DateTimeFormat("en-CA", {
                    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit"
                }).format(new Date());
                const writes = [
                    {
                        update: {
                            name: firestoreDocumentName(expensePath, env),
                            fields: toFirestoreFields({ id: expenseId, userId: user.uid, title, amount, date, category: "other", createdAt: now })
                        },
                        currentDocument: { exists: false }
                    },
                    {
                        update: {
                            name: firestoreDocumentName(auditPath, env),
                            fields: toFirestoreFields({
                                id: auditId, userId: user.uid, actorUid: user.uid, tenantUid: user.uid,
                                requestId, actionType: "assistant_expense_create", expenseId, title, amount, createdAt: now
                            })
                        },
                        currentDocument: { exists: false }
                    }
                ];
                const commit = await firestoreRequest(":commit", env, { method: "POST", body: JSON.stringify({ writes }) });
                if (!commit.ok) {
                    let firestoreError = "";
                    try { firestoreError = (await commit.clone().text()).slice(0, 3000); } catch {}
                    console.error("SMART_ACTION_EXPENSE_COMMIT_FAILED", JSON.stringify({
                        requestId, action, status: commit.status, firestoreError
                    }));
                    return json({ error: "Expense creation was not confirmed; inspect expenses before retrying", requestId, firestoreStatus: commit.status }, 502);
                }
                const [savedExpense, savedAudit] = await Promise.all([
                    getFirestoreDocument(expensePath, env),
                    getFirestoreDocument(auditPath, env)
                ]);
                if (!savedExpense || readFirestoreValue(savedExpense.fields?.userId) !== user.uid ||
                    readFirestoreValue(savedExpense.fields?.title) !== title ||
                    Number(readFirestoreValue(savedExpense.fields?.amount)) !== amount ||
                    !savedAudit || readFirestoreValue(savedAudit.fields?.actorUid) !== user.uid ||
                    readFirestoreValue(savedAudit.fields?.tenantUid) !== user.uid ||
                    readFirestoreValue(savedAudit.fields?.requestId) !== requestId) {
                    return json({ error: "Commit sent but expense or audit verification failed; inspect records before retrying", requestId }, 502);
                }
                return json({ success: true, verified: true, created: true, expenseId, title, amount, date, requestId });
            }

if (path === "/merchant/assistant/context") {
                if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
                const user = await verifyFirebaseUser(request, env);
                if (!user) return json({ error: "Invalid or missing login" }, 401);
                const account = await getMerchantAccount(user.uid, env);
                if (!account || account.status !== "active") return json({ error: "Active merchant account required" }, 403);
                const [products, orders, invoices, expenses, store] = await Promise.all([
                    getMerchantAssistantCollection("products", user.uid, env),
                    getMerchantAssistantCollection("orders", user.uid, env),
                    getMerchantAssistantCollection("invoices", user.uid, env),
                    getMerchantAssistantCollection("expenses", user.uid, env),
                    getMerchantStore(user.uid, env)
                ]);
                return json({
                    success: true, source: "firestore", tenantUid: user.uid, generatedAt: new Date().toISOString(),
                    completeness: { productsTruncated: products.truncated, ordersTruncated: orders.truncated, invoicesTruncated: invoices.truncated, expensesTruncated: expenses.truncated },
                    counts: { productsReturned: products.returnedCount, ordersReturned: orders.returnedCount, invoicesReturned: invoices.returnedCount, expensesReturned: expenses.returnedCount },
                    store: store ? { name: store.storeName, slug: store.slug, shippingRates: store.shippingRates || {} } : null,
                    products: products.records, orders: orders.records, invoices: invoices.records, expenses: expenses.records
                });
            }

if (path === "/merchant/me") {
    if (request.method !== "GET") {
        return json({
            error: "Method not allowed"
        }, 405);
    }

    const user = await verifyFirebaseUser(
        request,
        env
    );

    if (!user) {
        return json({
            error: "Invalid or missing login"
        }, 401);
    }

    const account = await getMerchantAccount(
        user.uid,
        env
    );

    if (!account) {
        return json({
            error: "Merchant account not found"
        }, 404);
    }

    if (account.status !== "active") {
        return json({
            error: "Merchant account is not active",
            status: account.status
        }, 403);
    }

    const store = await getMerchantStore(
        user.uid,
        env
    );

    return json({
        authenticated: true,
        merchant: account,
        store: store || null
    });
}
            /* ROUTE NOT FOUND */

            return json({
                error: "Route not found"
            }, 404);

        } catch (error) {
            console.error(
                "NEXORA STORE API:",
                error.message
            );

            return json({
                error: "Internal server error"
            }, 500);
        }
    }
};
