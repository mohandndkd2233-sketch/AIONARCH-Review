/* =========================================
   NEXORA AI - CUSTOMER LINKS
   VERSION NX-AI-009
   AUTO LOAD STORE SETTINGS
========================================= */

(function () {

    "use strict";

    if (window.NEXORA_CUSTOMER_LINKS_LOADED) return;

    window.NEXORA_CUSTOMER_LINKS_LOADED = true;

    console.log("NEXORA CUSTOMER LINKS LOADED");

    const API_URL =
        "https://nexora-store-api.am9227862.workers.dev";

    const STOREFRONT_URL =
        "https://nexora-storefront.am9227862.workers.dev/store/";

    let customerLinksLoaded = false;
    let currentUserId = null;

    // =====================================
    // 1. BASIC HELPERS
    // =====================================

    function getCustomerLinksUser() {

        if (typeof getCurrentNexoraUser !== "function") {
            return null;
        }

        return getCurrentNexoraUser();
    }

    function getSettingsKey(userId) {

        return "NEXORA_CUSTOMER_LINKS_V1_" +
            encodeURIComponent(userId);
    }

    function getDefaultSettings() {

        return {
            storeName: "",
            welcomeMessage: "",
            slug: "",
            shippingRates: {}
        };
    }

    function loadStoreSettings(userId) {

        try {

            const saved = localStorage.getItem(
                getSettingsKey(userId)
            );

            return saved
                ? {
                    ...getDefaultSettings(),
                    ...JSON.parse(saved)
                }
                : getDefaultSettings();

        } catch (error) {

            console.error(
                "Settings load error:",
                error
            );

            return getDefaultSettings();
        }
    }

    function saveSettingsLocally(userId, settings) {

        try {

            localStorage.setItem(
                getSettingsKey(userId),
                JSON.stringify(settings)
            );

        } catch (error) {

            console.error(
                "Local settings save error:",
                error
            );
        }
    }

    function createStoreSlug(userId) {

        const safeId = String(userId)
            .toLowerCase()
            .replace(/[^a-z0-9]/g, "")
            .slice(0, 28);

        return "store-" + safeId;
    }

    function normalizeShippingRates(rates) {

        if (typeof rates === "string") {

            try {
                rates = JSON.parse(rates);
            } catch {
                return {};
            }
        }

        if (
            !rates ||
            typeof rates !== "object" ||
            Array.isArray(rates)
        ) {
            return {};
        }

        return rates;
    }

    // =====================================
    // 2. LOAD SETTINGS FROM SERVER
    // =====================================

    async function loadStoreSettingsFromServer(user) {

        const idToken = await user.getIdToken();

        const response = await fetch(
            API_URL + "/merchant/me",
            {
                method: "GET",

                headers: {
                    "Authorization": "Bearer " + idToken
                }
            }
        );

        const result = await response.json();

        if (!response.ok || !result.authenticated) {

            throw new Error(
                result.error || "تعذر تحميل إعدادات المتجر"
            );
        }

        const store = result.store;

        if (!store) {
            return null;
        }

        const settings = {

            storeName: store.storeName || "",

            welcomeMessage:
                store.welcomeMessage || "",

            coverImage: store.coverImage || "",

            slug: store.slug || "",

            shippingRates:
                normalizeShippingRates(
                    store.shippingRates
                )
        };

        saveSettingsLocally(
            user.uid,
            settings
        );

        return settings;
    }

    // =====================================
    // 3. DISPLAY SETTINGS
    // =====================================

    function displayStoreSettings(root, settings) {

        const storeName = root.querySelector(
            "#customerStoreName"
        );

        const welcomeMessage = root.querySelector(
            "#customerStoreWelcome"
        );

        const linkInput = root.querySelector(
            "#customerOrderLinkInput"
        );

        if (storeName) {
            storeName.value = settings.storeName || "";
        }

        if (welcomeMessage) {
            welcomeMessage.value = settings.welcomeMessage || "";
        }
        const coverPreview = root.querySelector("#customerStoreCoverPreview");
        if (coverPreview) {
            coverPreview.src = settings.coverImage || "";
            coverPreview.style.display = settings.coverImage ? "block" : "none";
        }

        const shippingInputs = root.querySelectorAll(
            "#customerShippingRates [data-governorate]"
        );

        shippingInputs.forEach(input => {

            const governorate = input.dataset.governorate;

            input.value =
                settings.shippingRates?.[governorate] ?? "";

        });

        if (linkInput) {

            linkInput.value = settings.slug
                ? STOREFRONT_URL + settings.slug
                : "";
        }

        const status = root.querySelector(
            "#customerLinkStatus"
        );

        if (status) {

            status.textContent = settings.slug
                ? "المتجر جاهز"
                : "قيد التجهيز";
        }
    }

    // =====================================
    // 4. SAVE STORE SETTINGS
    // =====================================

    async function saveStoreSettings() {

        const user = getCustomerLinksUser();

        if (!user || !user.uid) {

            alert("يجب تسجيل الدخول أولاً.");
            return;
        }

        const storeName = document.getElementById(
            "customerStoreName"
        );

        const welcomeMessage = document.getElementById(
            "customerStoreWelcome"
        );

        if (!storeName || !welcomeMessage) return;

        const name = storeName.value.trim();

        const welcome = welcomeMessage.value.trim();

        if (!name) {

            alert("اكتب اسم المتجر أولاً.");
            return;
        }

        const coverInput = document.getElementById("customerStoreCover");
        const savedBefore = loadStoreSettings(user.uid);
        let coverImage = savedBefore.coverImage || "";
        if (coverInput?.files?.[0]) {
            const file = coverInput.files[0];
            if (!file.type.startsWith("image/") || file.size > 8 * 1024 * 1024) {
                alert("اختر صورة صالحة لا يتجاوز حجمها 8 ميجابايت.");
                return;
            }
            try {
                const token = await user.getIdToken();
                const data = new FormData();
                data.append("file", file);
                const upload = await fetch("https://nexora-image-service.am9227862.workers.dev/upload", {
                    method: "POST", headers: { Authorization: "Bearer " + token }, body: data
                });
                const uploaded = await upload.json();
                if (!upload.ok || uploaded.success !== true || !uploaded.secure_url) {
                    throw new Error(uploaded.error || "تعذر رفع صورة الغلاف.");
                }
                coverImage = uploaded.secure_url;
            } catch (error) {
                alert(error.message || "تعذر رفع صورة الغلاف.");
                return;
            }
        }

        const shippingRates = {};

        try {

            document.querySelectorAll(
                "#customerShippingRates [data-governorate]"
            ).forEach(input => {

                const governorate = input.dataset.governorate;

                const value = input.value.trim();

                if (value !== "") {

                    const price = Number(value);

                    if (
                        !Number.isFinite(price) ||
                        price < 0
                    ) {
                        throw new Error(
                            "راجع أسعار الشحن المدخلة."
                        );
                    }

                    shippingRates[governorate] = price;
                }

            });

        } catch (error) {

            alert(error.message);
            return;
        }

        const button = document.getElementById(
            "saveCustomerStoreSettings"
        );

        if (button) {

            button.disabled = true;

            button.textContent = "جاري الحفظ...";
        }

        try {

            const savedSettings = loadStoreSettings(
                user.uid
            );

            const slug =
                savedSettings.slug ||
                createStoreSlug(user.uid);

            const idToken = await user.getIdToken();

            const response = await fetch(
                API_URL + "/merchant/store",
                {
                    method: "POST",

                    headers: {
                        "Content-Type": "application/json",

                        "Authorization": "Bearer " + idToken
                    },

                    body: JSON.stringify({

                        storeName: name,

                        welcomeMessage: welcome,

                        slug: slug,

                        shippingRates: shippingRates,
                        coverImage: coverImage

                    })
                }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {

                throw new Error(
                    result.error || "تعذر حفظ المتجر"
                );
            }

            const newSettings = {

                storeName: name,

                welcomeMessage: welcome,

                slug: slug,

                shippingRates: shippingRates,
                coverImage: coverImage
            };

            saveSettingsLocally(
                user.uid,
                newSettings
            );

            const root = document.getElementById(
                "customerLinksSection"
            );

            if (root) {

                displayStoreSettings(
                    root,
                    newSettings
                );
            }

            alert(
                "تم حفظ إعدادات المتجر بنجاح."
            );

        } catch (error) {

            console.error(
                "Store save error:",
                error
            );

            alert(
                error.message ||
                "حدث خطأ أثناء حفظ المتجر."
            );

        } finally {

            if (button) {

                button.disabled = false;

                button.textContent = "حفظ الإعدادات";
            }
        }
    }

    // =====================================
    // 5. ATTACH EVENTS
    // =====================================

    function attachCustomerLinksEvents() {

        const root = document.getElementById(
            "customerLinksSection"
        );

        if (
            !root ||
            root.dataset.eventsAttached === "yes"
        ) {
            return;
        }

        root.dataset.eventsAttached = "yes";

        const saveButton = root.querySelector(
            "#saveCustomerStoreSettings"
        );

        const copyButton = root.querySelector(
            "#copyCustomerLinkBtn"
        );

        const openButton = root.querySelector(
            "#openCustomerLinkBtn"
        );

        const linkInput = root.querySelector(
            "#customerOrderLinkInput"
        );

        if (saveButton) {

            saveButton.addEventListener(
                "click",
                saveStoreSettings
            );
        }

        // COPY STORE LINK

        if (copyButton) {

            copyButton.disabled = false;

            copyButton.addEventListener(
                "click",
                async function () {

                    const link = linkInput?.value.trim();

                    if (!link) {

                        alert(
                            "احفظ إعدادات المتجر أولاً."
                        );

                        return;
                    }

                    try {

                        await navigator.clipboard.writeText(
                            link
                        );

                        alert(
                            "تم نسخ رابط المتجر بنجاح."
                        );

                    } catch (error) {

                        alert(
                            "تعذر النسخ. انسخ الرابط يدويًا."
                        );
                    }
                }
            );
        }

        // OPEN STORE

        if (openButton) {

            openButton.disabled = false;

            openButton.addEventListener(
                "click",
                function () {

                    const link = linkInput?.value.trim();

                    if (!link) {

                        alert(
                            "احفظ إعدادات المتجر أولاً."
                        );

                        return;
                    }

                    window.open(link, "_blank");
                }
            );
        }
    }

    // =====================================
    // 6. RENDER SECTION
    // =====================================

    async function renderCustomerLinksSection() {

        const root = document.getElementById(
            "customerLinksSection"
        );

        if (!root) return;

        const user = getCustomerLinksUser();

        if (!user || !user.uid) return;

        if (currentUserId !== user.uid) {

            currentUserId = user.uid;

            customerLinksLoaded = false;
        }

        // LOAD HTML

        if (!customerLinksLoaded) {

            try {

                const response = await fetch(
                    "customer-links.html"
                );

                if (!response.ok) {

                    throw new Error(
                        "Could not load customer-links.html"
                    );
                }

                const html = await response.text();

                root.innerHTML = html;

                customerLinksLoaded = true;

            } catch (error) {

                console.error(
                    "Customer links render error:",
                    error
                );

                root.innerHTML =
                    "<p>تعذر تحميل قسم روابط العملاء.</p>";

                return;
            }
        }

        // SHOW LOCAL SETTINGS FIRST

        const localSettings = loadStoreSettings(
            user.uid
        );

        displayStoreSettings(
            root,
            localSettings
        );

        attachCustomerLinksEvents();

        // LOAD LATEST SETTINGS FROM SERVER

        const status = root.querySelector(
            "#customerLinkStatus"
        );

        try {

            if (status) {
                status.textContent = "جاري تحميل إعدادات المتجر...";
            }

            const serverSettings =
                await loadStoreSettingsFromServer(user);

            if (serverSettings) {

                displayStoreSettings(
                    root,
                    serverSettings
                );

            } else {

                displayStoreSettings(
                    root,
                    localSettings
                );
            }

        } catch (error) {

            console.error(
                "Server settings load error:",
                error
            );

            // KEEP LOCAL SETTINGS IF SERVER FAILS

            displayStoreSettings(
                root,
                localSettings
            );

            if (status) {

                status.textContent =
                    localSettings.slug
                        ? "المتجر جاهز"
                        : "تعذر تحديث الإعدادات";
            }
        }
    }

    // =====================================
    // 7. PUBLIC API
    // =====================================

    window.NEXORA_CUSTOMER_LINKS = {

        render: renderCustomerLinksSection

    };

})();