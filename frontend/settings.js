(function () {
  const LEGACY_KEYS = [
    "nexora_all_settings_v1",
    "merchant_order_settings_v1",
    "storeName",
    "companyName",
    "storePhone",
    "currency",
    "storeLogo",
    "mainProduct"
  ];

  let activeUid = null;
  let lastSeenUid = null;

  function detectCurrentUid() {
    try {
      // The app initializes Firebase Auth as window.nexoraAuth in firebase-config.js.
      // Never infer the active tenant from stale localStorage auth records.
      const currentUser = window.nexoraAuth && window.nexoraAuth.currentUser;
      if (currentUser && currentUser.uid) {
        return currentUser.uid;
      }
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith("firebase:authUser:")) {
          const raw = localStorage.getItem(k);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && parsed.uid) return parsed.uid;
          }
        }
      }
    } catch (_) {}
    return null;
  }

  function clearLegacyKeys() {
    try {
      LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
    } catch (_) {}
  }

  function getSettingsKey(uid) {
    return uid ? `nexora_settings_${uid}` : "nexora_settings_guest";
  }

  function getOrderSettingsKey(uid) {
    return uid ? `nexora_order_settings_${uid}` : "nexora_order_settings_guest";
  }

  function syncUserScope() {
    const uid = detectCurrentUid();
    if (uid !== lastSeenUid) {
      clearLegacyKeys();
      if (!uid) {
        try {
          localStorage.removeItem("nexora_settings_guest");
          localStorage.removeItem("nexora_order_settings_guest");
        } catch (_) {}
      }
      lastSeenUid = uid;
    }
    activeUid = uid;
    return uid;
  }

  function readJsonSafe(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function getElements() {
    return {
      storeName: document.getElementById("cfg-store-name"),
      storePhone: document.getElementById("cfg-store-phone"),
      currency: document.getElementById("cfg-currency"),
      storeLogo: document.getElementById("cfg-store-logo"),
      mainProduct: document.getElementById("cfg-main-product"),
      defaultShipping: document.getElementById("cfg-default-shipping"),
      defaultNote: document.getElementById("cfg-default-note"),
      excelFilename: document.getElementById("cfg-excel-filename"),
      perPage: document.getElementById("cfg-per-page"),
      showShipping: document.getElementById("cfg-show-shipping"),
      soundAlerts: document.getElementById("cfg-sound-alerts"),
      saveBtn: document.getElementById("cfg-save-btn"),
      resetBtn: document.getElementById("cfg-reset-btn"),
      statusMsg: document.getElementById("cfg-status-msg")
    };
  }

  function showStatus(statusEl, text, isError) {
    if (!statusEl) return;
    statusEl.textContent = text;
    statusEl.style.color = isError ? "#fca5a5" : "#86efac";
    clearTimeout(statusEl._timer);
    statusEl._timer = setTimeout(() => {
      if (statusEl.textContent === text) statusEl.textContent = "";
    }, 3000);
  }

  function applyDefaultsToInputs(els) {
    if (els.storeName) els.storeName.value = "";
    if (els.storePhone) els.storePhone.value = "";
    if (els.currency) els.currency.value = "ج.م";
    if (els.storeLogo) els.storeLogo.value = "";
    if (els.mainProduct) els.mainProduct.value = "";
    if (els.defaultShipping) els.defaultShipping.value = "";
    if (els.defaultNote) els.defaultNote.value = "";
    if (els.excelFilename) els.excelFilename.value = "nexora-invoices.xlsx";
    if (els.perPage) els.perPage.value = "3";
    if (els.showShipping) els.showShipping.checked = true;
    if (els.soundAlerts) els.soundAlerts.checked = true;
  }

  function loadAllSettings() {
    const uid = syncUserScope();
    const els = getElements();
    if (!els.storeName && !els.mainProduct && !els.defaultShipping) return;

    applyDefaultsToInputs(els);
    if (!uid) return;

    const allCfg = readJsonSafe(getSettingsKey(uid));
    const orderSettings = readJsonSafe(getOrderSettingsKey(uid));

    if (els.storeName && allCfg.storeName !== undefined) {
      els.storeName.value = allCfg.storeName || "";
    }
    if (els.storePhone && allCfg.storePhone !== undefined) {
      els.storePhone.value = allCfg.storePhone || "";
    }
    if (els.currency && allCfg.currency !== undefined) {
      els.currency.value = allCfg.currency || "ج.م";
    }
    if (els.storeLogo && allCfg.storeLogo !== undefined) {
      els.storeLogo.value = allCfg.storeLogo || "";
    }
    if (els.mainProduct) {
      els.mainProduct.value =
        allCfg.mainProduct ?? orderSettings.defaultPrimaryName ?? "";
    }
    if (els.defaultShipping) {
      const shipVal = allCfg.defaultShipping ?? orderSettings.defaultShippingFee;
      els.defaultShipping.value =
        shipVal === undefined || shipVal === null ? "" : String(shipVal);
    }
    if (els.defaultNote && allCfg.defaultNote !== undefined) {
      els.defaultNote.value = allCfg.defaultNote || "";
    }
    if (els.excelFilename && allCfg.excelFilename !== undefined) {
      els.excelFilename.value = allCfg.excelFilename || "nexora-invoices.xlsx";
    }
    if (els.perPage && allCfg.perPage !== undefined) {
      els.perPage.value = String(allCfg.perPage || 3);
    }
    if (els.showShipping && allCfg.showShipping !== undefined) {
      els.showShipping.checked = allCfg.showShipping !== false;
    }
    if (els.soundAlerts && allCfg.soundAlerts !== undefined) {
      els.soundAlerts.checked = allCfg.soundAlerts !== false;
    }
  }

  function saveAllSettings() {
    const uid = syncUserScope();
    const els = getElements();

    if (!uid) {
      showStatus(els.statusMsg, "سجّل دخول أولاً لحفظ الإعدادات", true);
      return;
    }

    const storeVal = (els.storeName?.value || "").trim();
    const phoneVal = (els.storePhone?.value || "").trim();
    const currVal = (els.currency?.value || "ج.م").trim() || "ج.م";
    const logoVal = (els.storeLogo?.value || "").trim();
    const prodVal = (els.mainProduct?.value || "").trim();
    const shipVal = Number(els.defaultShipping?.value) || 0;
    const noteVal = (els.defaultNote?.value || "").trim();
    const excelVal =
      (els.excelFilename?.value || "nexora-invoices.xlsx").trim() ||
      "nexora-invoices.xlsx";
    const perPageVal = Number(els.perPage?.value) || 3;

    const payload = {
      uid,
      storeName: storeVal,
      storePhone: phoneVal,
      currency: currVal,
      storeLogo: logoVal,
      mainProduct: prodVal,
      defaultShipping: shipVal,
      defaultNote: noteVal,
      excelFilename: excelVal,
      perPage: perPageVal,
      showShipping: els.showShipping ? !!els.showShipping.checked : true,
      soundAlerts: els.soundAlerts ? !!els.soundAlerts.checked : true,
      updatedAt: Date.now()
    };

    try {
      clearLegacyKeys();
      localStorage.setItem(getSettingsKey(uid), JSON.stringify(payload));

      const orderSettings = readJsonSafe(getOrderSettingsKey(uid));
      orderSettings.defaultPrimaryName = prodVal;
      orderSettings.defaultShippingFee = shipVal;
      localStorage.setItem(
        getOrderSettingsKey(uid),
        JSON.stringify(orderSettings)
      );

      document
        .querySelectorAll("[data-store-name], .store-name, #headerStoreName, #topStoreName")
        .forEach((el) => {
          if (storeVal) el.textContent = storeVal;
        });

      const profileNameEl = document.getElementById("storeProfileNameInput");
      if (profileNameEl && storeVal) {
        profileNameEl.value = storeVal;
        profileNameEl.dispatchEvent(new Event("input", { bubbles: true }));
      }

      showStatus(els.statusMsg, "تم حفظ جميع الإعدادات بنجاح ✓", false);
    } catch (err) {
      console.error("Error saving settings:", err);
      showStatus(els.statusMsg, "تعذر الحفظ، تحقق من مساحة التخزين", true);
    }
  }

  function resetAllSettings() {
    const uid = syncUserScope();
    const els = getElements();
    try {
      clearLegacyKeys();
      if (uid) {
        localStorage.removeItem(getSettingsKey(uid));
        localStorage.removeItem(getOrderSettingsKey(uid));
      }
      applyDefaultsToInputs(els);
      showStatus(els.statusMsg, "تمت استعادة الإعدادات الافتراضية", false);
    } catch (err) {
      console.error("Error resetting settings:", err);
    }
  }

  function bindEvents() {
    document.addEventListener("click", (e) => {
      const target = e.target;
      if (!target) return;

      if (target.id === "cfg-save-btn" || target.closest("#cfg-save-btn")) {
        e.preventDefault();
        saveAllSettings();
        return;
      }

      if (target.id === "cfg-reset-btn" || target.closest("#cfg-reset-btn")) {
        e.preventDefault();
        resetAllSettings();
        return;
      }

      if (
        target.closest('a[href="#settings"]') ||
        target.closest('[data-section="settings"]')
      ) {
        setTimeout(loadAllSettings, 50);
      }
    });

    window.addEventListener("storage", () => {
      loadAllSettings();
    });
  }

  window.NexoraSettings = {
    load: loadAllSettings,
    save: saveAllSettings,
    reset: resetAllSettings,
    getAll: () => readJsonSafe(getSettingsKey(syncUserScope()))
  };

  // Re-scope and refresh settings when Firebase finishes restoring or changing the session.
  if (window.nexoraAuth && typeof window.nexoraAuth.onAuthStateChanged === "function") {
    window.nexoraAuth.onAuthStateChanged(() => loadAllSettings());
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      loadAllSettings();
      bindEvents();
    });
  } else {
    loadAllSettings();
    bindEvents();
  }
})();
