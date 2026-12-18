
/* =====================================
   NEXORA AI
   FIREBASE CONFIG
   NX-AI-004 - FIXED
===================================== */

const firebaseConfig = {
    apiKey: "YOUR_FIREBASE_WEB_API_KEY",
    authDomain: "nexora-ai-644b1.firebaseapp.com",
    projectId: "nexora-ai-644b1",
    storageBucket: "nexora-ai-644b1.firebasestorage.app",
    messagingSenderId: "657983091971",
    appId: "1:657983091971:web:60a221c7948a76d7b4e536",
    measurementId: "G-YDSGL5L3E9"
};

window.NEXORA_FIREBASE_CONFIG = firebaseConfig;

// Production Store API used by Smart Actions and authenticated merchant data reads.
window.NEXORA_STORE_API_BASE = "https://nexora-store-api.am9227862.workers.dev";

try {
    if (typeof firebase === "undefined") {
        throw new Error("Firebase SDK لم يتم تحميله");
    }

    // استخدام التطبيق الموجود أو إنشاء تطبيق جديد
    const firebaseApp = firebase.apps.length
        ? firebase.app()
        : firebase.initializeApp(firebaseConfig);

    // تجهيز الخدمات في الحالتين
    window.nexoraDb = firebaseApp.firestore();
    window.nexoraAuth = firebaseApp.auth();
window.nexoraStorage = firebaseApp.storage();

    console.log("NEXORA AI: Firebase connected successfully");

} catch (error) {
    console.error("NEXORA AI Firebase Error:", error);
}
