/**
 * Nexora Store Profile Module
 * مربوط بـ ./firebase-config.js (Firebase v13.4.0 Modular)
 * لحفظ بيانات المتجر (الاسم، اللوجو، الهاتف، العنوان) في Firestore + localStorage
 * وتوفيرها لنظام طباعة الفواتير عبر window.NexoraStoreProfile.getProfile().
 */
import { auth, db } from "./firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import {
  doc,
  setDoc,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";

const STORAGE_KEY_PREFIX = "nexora_store_profile_v1_";
const LEGACY_FALLBACK_KEY = "nexora_store_profile_last_v1";
const FIRESTORE_COLLECTION = "storeProfiles";

const DEFAULT_PROFILE = {
  storeName: "",
  logoDataUrl: "",
  phone: "",
  address: "",
  updatedAt: null,
};

let currentProfile = { ...DEFAULT_PROFILE };
let currentUser = null;
let unsubscribeFirestore = null;
let isInitialized = false;

function normalizeProfile(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    storeName: String(src.storeName || "").trim(),
    logoDataUrl: String(src.logoDataUrl || "").trim(),
    phone: String(src.phone || "").trim(),
    address: String(src.address || "").trim(),
    updatedAt: src.updatedAt || null,
  };
}

function hasAnyProfileData(profile) {
  const p = normalizeProfile(profile);
  return Boolean(p.storeName || p.logoDataUrl || p.phone || p.address);
}

function getCacheKey(uid) {
  return `${STORAGE_KEY_PREFIX}${uid}`;
}

function clearLegacyAndGuestCache() {
  try {
    localStorage.removeItem(LEGACY_FALLBACK_KEY);
    localStorage.removeItem(`${STORAGE_KEY_PREFIX}guest`);
  } catch (_) {
    // تجاهل أخطاء التخزين المحلي
  }
}

function readLocalCache(uid) {
  clearLegacyAndGuestCache();
  if (!uid) return null;

  try {
    const raw = localStorage.getItem(getCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const normalized = normalizeProfile(parsed);
    return hasAnyProfileData(normalized) ? normalized : null;
  } catch (_) {
    return null;
  }
}

function writeLocalCache(uid, profile) {
  clearLegacyAndGuestCache();
  if (!uid) return;

  const normalized = normalizeProfile({
    ...profile,
    updatedAt: (profile && profile.updatedAt) || new Date().toISOString(),
  });

  try {
    localStorage.setItem(getCacheKey(uid), JSON.stringify(normalized));
  } catch (_) {
    // تجاهل أخطاء التخزين المحلي
  }
}

function clearLocalCache(uid) {
  clearLegacyAndGuestCache();
  if (!uid) return;
  try {
    localStorage.removeItem(getCacheKey(uid));
  } catch (_) {
    // تجاهل أخطاء التخزين المحلي
  }
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function applyProfileToTopbar(profile) {
  const p = normalizeProfile(profile);
  const topbarStrong = document.querySelector(
    ".topbar .store-profile .profile-info strong"
  );
  if (topbarStrong) {
    topbarStrong.textContent = p.storeName || "حساب التاجر";
  }

  const avatarBox = document.querySelector(
    ".topbar .store-profile .profile-avatar"
  );
  if (avatarBox) {
    if (p.logoDataUrl) {
      avatarBox.innerHTML = `<img src="${escapeAttr(p.logoDataUrl)}" alt="${escapeAttr(
        p.storeName || "لوجو المتجر"
      )}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" />`;
    } else {
      avatarBox.innerHTML = "";
    }
  }
}

function fillFormInputs(profile) {
  const p = normalizeProfile(profile);
  const nameInput = document.getElementById("storeProfileNameInput");
  const phoneInput = document.getElementById("storeProfilePhoneInput");
  const addressInput = document.getElementById("storeProfileAddressInput");
  const logoPreview = document.getElementById("storeProfileLogoPreview");
  const removeLogoBtn = document.getElementById("storeProfileRemoveLogoBtn");

  if (nameInput) nameInput.value = p.storeName;
  if (phoneInput) phoneInput.value = p.phone;
  if (addressInput) addressInput.value = p.address;

  if (logoPreview) {
    if (p.logoDataUrl) {
      logoPreview.src = p.logoDataUrl;
      logoPreview.style.display = "block";
    } else {
      logoPreview.removeAttribute("src");
      logoPreview.style.display = "none";
    }
  }

  if (removeLogoBtn) {
    removeLogoBtn.style.display = p.logoDataUrl ? "inline-flex" : "none";
  }
}

function setStatusMessage(text, isError) {
  const statusEl = document.getElementById("storeProfileStatusMsg");
  if (!statusEl) return;
  statusEl.textContent = text || "";
  statusEl.style.color = isError ? "#f87171" : "#4ade80";
}

function updateSyncBadge(text, isOnline) {
  const badge = document.getElementById("storeProfileSyncBadge");
  if (!badge) return;
  badge.textContent = text;
  badge.style.color = isOnline ? "#4ade80" : "#facc15";
}

function ensureStoreSectionContainer() {
  let section = document.getElementById("storeProfileSection");
  if (section) return section;

  const mainContent =
    document.querySelector("main.main-content") ||
    document.querySelector(".main-content") ||
    document.body;

  section = document.createElement("section");
  section.id = "storeProfileSection";
  section.setAttribute("data-route", "#store");
  section.style.cssText =
    "margin:20px 0; padding:20px; border:1px solid #334155; border-radius:14px; background:#0f172a; color:#f8fafc;";

  section.innerHTML = `
    <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; margin-bottom:16px;">
      <div>
        <h2 style="margin:0 0 4px; font-size:20px; color:#f8fafc;">بيانات المتجر</h2>
        <p style="margin:0; font-size:13px; color:#94a3b8;">الاسم واللوجو وبيانات التواصل المرتبطة بحسابك وتظهر تلقائياً في الفواتير والـ PDF.</p>
      </div>
      <span id="storeProfileSyncBadge" style="font-size:12px; padding:5px 10px; border-radius:999px; background:#1e293b; color:#facc15; border:1px solid #334155;">
        جاري التحقق من الحساب...
      </span>
    </div>

    <form id="storeProfileForm" style="display:grid; gap:14px;">
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:12px;">
        <div>
          <label for="storeProfileNameInput" style="display:block; font-size:13px; font-weight:700; margin-bottom:6px; color:#e2e8f0;">
            اسم المتجر / الشركة *
          </label>
          <input
            id="storeProfileNameInput"
            type="text"
            required
            placeholder="مثال: الملكة"
            style="width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:14px;"
          />
        </div>

        <div>
          <label for="storeProfilePhoneInput" style="display:block; font-size:13px; font-weight:700; margin-bottom:6px; color:#e2e8f0;">
            رقم الهاتف (اختياري)
          </label>
          <input
            id="storeProfilePhoneInput"
            type="tel"
            placeholder="مثال: 010xxxxxxxx"
            style="width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:14px;"
          />
        </div>
      </div>

      <div>
        <label for="storeProfileAddressInput" style="display:block; font-size:13px; font-weight:700; margin-bottom:6px; color:#e2e8f0;">
          العنوان (اختياري)
        </label>
        <input
          id="storeProfileAddressInput"
          type="text"
          placeholder="مثال: الجيزة - البدرشين"
          style="width:100%; box-sizing:border-box; padding:10px 12px; border-radius:8px; border:1px solid #475569; background:#1e293b; color:#fff; font-size:14px;"
        />
      </div>

      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:14px; padding:12px; border-radius:10px; background:#1e293b; border:1px dashed #475569;">
        <img
          id="storeProfileLogoPreview"
          alt="لوجو المتجر"
          style="display:none; width:64px; height:64px; object-fit:contain; border-radius:10px; background:#fff; padding:4px; border:1px solid #64748b;"
        />
        <div style="flex:1 1 200px;">
          <label for="storeProfileLogoInput" style="display:block; font-size:13px; font-weight:700; margin-bottom:6px; color:#e2e8f0;">
            لوجو المتجر
          </label>
          <input
            id="storeProfileLogoInput"
            type="file"
            accept="image/*"
            style="width:100%; font-size:12px; color:#cbd5e1;"
          />
          <div style="font-size:11px; color:#94a3b8; margin-top:4px;">يُفضّل صورة مربعة أو أفقية واضحة بحجم مناسب.</div>
        </div>
        <button
          type="button"
          id="storeProfileRemoveLogoBtn"
          style="display:none; padding:8px 12px; border:none; border-radius:8px; background:#dc2626; color:#fff; font-size:12px; font-weight:700; cursor:pointer;"
        >
          إزالة اللوجو
        </button>
      </div>

      <div style="display:flex; flex-wrap:wrap; align-items:center; gap:10px;">
        <button
          type="submit"
          id="storeProfileSaveBtn"
          style="padding:10px 18px; border:none; border-radius:8px; background:#2563eb; color:#fff; font-weight:700; font-size:14px; cursor:pointer;"
        >
          حفظ بيانات المتجر
        </button>
        <span id="storeProfileStatusMsg" style="font-size:13px;"></span>
      </div>
    </form>
  `;

  const productsSection = document.getElementById("productsSection");
  if (productsSection && productsSection.parentNode) {
    productsSection.parentNode.insertBefore(section, productsSection);
  } else {
    mainContent.appendChild(section);
  }

  bindFormEvents();
  return section;
}

function compressImageToDataUrl(file, maxSize, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("تعذر قراءة ملف الصورة"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("ملف الصورة غير صالح"));
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let width = img.width;
        let height = img.height;
        if (width > height && width > maxSize) {
          height = Math.round((height * maxSize) / width);
          width = maxSize;
        } else if (height >= width && height > maxSize) {
          width = Math.round((width * maxSize) / height);
          height = maxSize;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
        resolve(canvas.toDataURL(mimeType, quality));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

async function saveProfileToFirestore(profile) {
  const activeUser = (auth && auth.currentUser) || currentUser;
  if (!activeUser || !activeUser.uid) {
    throw new Error("يجب تسجيل الدخول بحساب Firebase أولاً لحفظ بيانات المتجر.");
  }

  const docRef = doc(db, FIRESTORE_COLLECTION, activeUser.uid);
  await setDoc(
    docRef,
    {
      uid: activeUser.uid,
      storeName: profile.storeName,
      logoDataUrl: profile.logoDataUrl,
      phone: profile.phone,
      address: profile.address,
      updatedAt: profile.updatedAt,
    },
    { merge: true }
  );
}

function bindFormEvents() {
  const form = document.getElementById("storeProfileForm");
  const logoInput = document.getElementById("storeProfileLogoInput");
  const logoPreview = document.getElementById("storeProfileLogoPreview");
  const removeLogoBtn = document.getElementById("storeProfileRemoveLogoBtn");

  if (logoInput) {
    logoInput.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        setStatusMessage("جاري تجهيز اللوجو...", false);
        const dataUrl = await compressImageToDataUrl(file, 320, 0.85);
        currentProfile.logoDataUrl = dataUrl;
        if (logoPreview) {
          logoPreview.src = dataUrl;
          logoPreview.style.display = "block";
        }
        if (removeLogoBtn) {
          removeLogoBtn.style.display = "inline-flex";
        }
        setStatusMessage("تم اختيار اللوجو، اضغط «حفظ بيانات المتجر» لتثبيته.", false);
      } catch (err) {
        setStatusMessage(err.message || "حدث خطأ أثناء رفع اللوجو", true);
      }
    });
  }

  if (removeLogoBtn) {
    removeLogoBtn.addEventListener("click", () => {
      currentProfile.logoDataUrl = "";
      if (logoInput) logoInput.value = "";
      if (logoPreview) {
        logoPreview.removeAttribute("src");
        logoPreview.style.display = "none";
      }
      removeLogoBtn.style.display = "none";
      setStatusMessage("تمت إزالة اللوجو، احفظ التغييرات لتأكيد الحذف.", false);
    });
  }

  if (form && !form.dataset.bound) {
    form.dataset.bound = "true";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const nameInput = document.getElementById("storeProfileNameInput");
      const phoneInput = document.getElementById("storeProfilePhoneInput");
      const addressInput = document.getElementById("storeProfileAddressInput");
      const saveBtn = document.getElementById("storeProfileSaveBtn");

      const storeName = (nameInput ? nameInput.value : "").trim();
      if (!storeName) {
        setStatusMessage("من فضلك أدخل اسم المتجر أو الشركة.", true);
        return;
      }

      const uid =
        (auth && auth.currentUser && auth.currentUser.uid) ||
        (currentUser && currentUser.uid) ||
        null;

      if (!uid) {
        setStatusMessage("يجب تسجيل الدخول بحساب أولاً لحفظ بيانات المتجر.", true);
        return;
      }

      const updatedProfile = normalizeProfile({
        storeName,
        logoDataUrl: currentProfile.logoDataUrl || "",
        phone: (phoneInput ? phoneInput.value : "").trim(),
        address: (addressInput ? addressInput.value : "").trim(),
        updatedAt: new Date().toISOString(),
      });

      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = "جاري الحفظ...";
      }

      currentProfile = { ...updatedProfile };
      writeLocalCache(uid, currentProfile);
      applyProfileToTopbar(currentProfile);
      fillFormInputs(currentProfile);

      try {
        await saveProfileToFirestore(updatedProfile);
        updateSyncBadge("متصل ومزامن", true);
        setStatusMessage("تم حفظ بيانات المتجر وربطها بحسابك بنجاح.", false);
      } catch (err) {
        updateSyncBadge("وضع الكاش المحلي", false);
        setStatusMessage(
          (err && err.message) || "تم الحفظ محلياً وتعذر المزامنة مع Firestore",
          true
        );
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = "حفظ بيانات المتجر";
        }
      }
    });
  }
}

function subscribeToUserProfile(uid) {
  if (typeof unsubscribeFirestore === "function") {
    unsubscribeFirestore();
    unsubscribeFirestore = null;
  }

  // تصفير فوري قبل عرض أي شيء للحساب الجديد
  currentProfile = { ...DEFAULT_PROFILE };
  fillFormInputs(currentProfile);
  applyProfileToTopbar(currentProfile);
  setStatusMessage("", false);

  if (!uid) {
    updateSyncBadge("في انتظار تسجيل الدخول", false);
    return;
  }

  const cached = readLocalCache(uid);
  if (cached) {
    currentProfile = cached;
    applyProfileToTopbar(currentProfile);
    fillFormInputs(currentProfile);
  }

  updateSyncBadge("مرتبط بـ Firestore", true);
  const docRef = doc(db, FIRESTORE_COLLECTION, uid);

  unsubscribeFirestore = onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        const data = snap.data() || {};
        const remoteProfile = normalizeProfile(data);
        if (hasAnyProfileData(remoteProfile)) {
          currentProfile = remoteProfile;
          writeLocalCache(uid, currentProfile);
        } else {
          currentProfile = { ...DEFAULT_PROFILE };
          clearLocalCache(uid);
        }
      } else {
        // المستند غير موجود في Firestore لهذا الحساب -> لا تعرض بيانات قديمة
        currentProfile = { ...DEFAULT_PROFILE };
        clearLocalCache(uid);
      }
      applyProfileToTopbar(currentProfile);
      fillFormInputs(currentProfile);
      updateSyncBadge("متصل ومزامن", true);
    },
    () => {
      const fallback = readLocalCache(uid);
      currentProfile = fallback || { ...DEFAULT_PROFILE };
      applyProfileToTopbar(currentProfile);
      fillFormInputs(currentProfile);
      updateSyncBadge("وضع الكاش المحلي", false);
    }
  );
}

function showStoreSection() {
  const section = ensureStoreSectionContainer();

  if (typeof window.showTargetSection === "function") {
    window.showTargetSection("storeProfileSection");
  }

  if (section) {
    section.hidden = false;
    section.classList.add("active-section");
    section.style.display = "block";
  }

  fillFormInputs(currentProfile);
}

window.NexoraStoreProfile = {
  getProfile: function () {
    const uid =
      (auth && auth.currentUser && auth.currentUser.uid) ||
      (currentUser && currentUser.uid) ||
      null;
    if (!uid) return { ...DEFAULT_PROFILE };
    const source = hasAnyProfileData(currentProfile)
      ? currentProfile
      : readLocalCache(uid) || DEFAULT_PROFILE;
    return normalizeProfile(source);
  },
  openSection: showStoreSection,
};

function initStoreProfileModule() {
  if (isInitialized) return;
  isInitialized = true;

  clearLegacyAndGuestCache();
  ensureStoreSectionContainer();
  fillFormInputs(DEFAULT_PROFILE);

  onAuthStateChanged(auth, (user) => {
    currentUser = user || null;
    if (user && user.uid) {
      subscribeToUserProfile(user.uid);
    } else {
      if (typeof unsubscribeFirestore === "function") {
        unsubscribeFirestore();
        unsubscribeFirestore = null;
      }
      clearLegacyAndGuestCache();
      currentProfile = { ...DEFAULT_PROFILE };
      fillFormInputs(currentProfile);
      applyProfileToTopbar(currentProfile);
      updateSyncBadge("في انتظار تسجيل الدخول", false);
    }
  });
}

window.initStoreProfileModule = initStoreProfileModule;

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initStoreProfileModule);
} else {
  initStoreProfileModule();
}
