/* =====================================
   NEXORA AI
   AUTHENTICATION + ACCOUNT APPROVAL
   NX-AI-AUTH-002
===================================== */

(function () {
    "use strict";

    const auth = window.nexoraAuth;

    const db = (
        typeof firebase !== "undefined" &&
        firebase.apps &&
        firebase.apps.length
    ) ? firebase.firestore() : null;

    const authScreen = document.getElementById("authScreen");
    const dashboard = document.getElementById("dashboardLayout");

    const header = document.querySelector(".main-header");
    const footer = document.querySelector(".main-footer");
    const orderModal = document.getElementById("addOrderModal");

    const loginForm = document.getElementById("authLoginForm");
    const registerForm = document.getElementById("authRegisterForm");

    const loginEmail = document.getElementById("loginEmail");
    const loginPassword = document.getElementById("loginPassword");

    const registerName = document.getElementById("registerName");
    const registerEmail = document.getElementById("registerEmail");
    const registerPassword = document.getElementById("registerPassword");

    const loginButton = document.getElementById("loginButton");
    const registerButton = document.getElementById("registerButton");

    const forgotPasswordButton =
        document.getElementById("forgotPasswordButton");

    const showRegisterButton =
        document.getElementById("showRegisterButton");

    const showLoginButton =
        document.getElementById("showLoginButton");

    const authMessage = document.getElementById("authMessage");

    let authCheckVersion = 0;
    let registrationInProgress = false;
    const authPersistenceReady = auth && firebase.auth.Auth
        ? auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(function (error) {
            console.error("Firebase LOCAL persistence setup error:", error);
            showAuthMessage("تعذر تثبيت جلسة الدخول محليًا. تحقق من إعدادات المتصفح.");
            return false;
        })
        : Promise.resolve(false);

    if (!auth || !db) {
        console.error("NEXORA AI: Firebase not ready.");

        if (authMessage) {
            authMessage.textContent =
                "تعذر الاتصال بخدمات Firebase. راجع الإعدادات.";
        }

        return;
    }

    // =====================================
    // 1. MESSAGES
    // =====================================

    function showAuthMessage(message) {
        if (authMessage) {
            authMessage.textContent = message || "";
        }
    }

    // =====================================
    // 2. SHOW / HIDE APP
    // =====================================

    function updateAppScreen(user) {
        const loggedIn = Boolean(user);

        if (authScreen) {
            authScreen.style.display = loggedIn ? "none" : "flex";
        }

        if (dashboard) {
            dashboard.style.display = loggedIn ? "" : "none";
        }

        if (header) {
            header.style.display = loggedIn ? "" : "none";
        }

        if (footer) {
            footer.style.display = loggedIn ? "" : "none";
        }

        if (orderModal) {
            orderModal.style.display = loggedIn ? "" : "none";

            if (!loggedIn) {
                orderModal.classList.remove("open");
            }
        }

        if (loggedIn && typeof window.showPage === "function") {
            window.showPage("home");
        }
    }

    // =====================================
    // 3. ORDERS AUTH SYNC
    // =====================================

    async function notifyOrdersAuthState(user) {
        if (
            typeof window.handleNexoraAuthState !== "function"
        ) {
            return;
        }

        try {
            await window.handleNexoraAuthState(user);
        } catch (error) {
            console.error("Orders auth sync error:", error);
        }
    }

    // =====================================
    // 4. CHECK ACCOUNT APPROVAL
    // =====================================

    async function checkAccountStatus(user) {
        const version = ++authCheckVersion;

        if (!user) {
            updateAppScreen(null);
            await notifyOrdersAuthState(null);
            return;
        }

        try {
            updateAppScreen(null);
            showAuthMessage("جارٍ التحقق من اعتماد الحساب...");

            const userDoc = await db
                .collection("users")
                .doc(user.uid)
                .get();

            if (
                version !== authCheckVersion ||
                !auth.currentUser ||
                auth.currentUser.uid !== user.uid
            ) {
                return;
            }

            if (!userDoc.exists) {
                await blockAccount(
                    "الحساب غير مسجل للمراجعة. يرجى التواصل مع الإدارة."
                );
                return;
            }

            const account = userDoc.data() || {};

            if (account.status !== "active") {
                if (account.status === "suspended") {
                    await blockAccount(
                        "هذا الحساب موقوف. يرجى التواصل مع الإدارة."
                    );
                } else {
                    await blockAccount(
                        "حسابك قيد المراجعة. انتظر موافقة الإدارة."
                    );
                }

                return;
            }

            updateAppScreen(user);
            showAuthMessage("");

            await notifyOrdersAuthState(user);

            console.log(
                "NEXORA AI: Approved account:",
                user.uid
            );

        } catch (error) {
            console.error("Account approval check error:", error);

            await blockAccount(
                "تعذر التحقق من حالة الحساب. تحقق من الإنترنت."
            );
        }
    }

    // =====================================
    // 5. BLOCK ACCOUNT
    // =====================================

    async function blockAccount(message) {
        updateAppScreen(null);
        await notifyOrdersAuthState(null);

        try {
            if (auth.currentUser) {
                await auth.signOut();
            }
        } catch (error) {
            console.error("Sign out error:", error);
        }

        showAuthMessage(message);
    }

    // =====================================
    // 6. SWITCH FORMS
    // =====================================

    if (showRegisterButton) {
        showRegisterButton.addEventListener("click", function () {
            if (loginForm) loginForm.style.display = "none";
            if (registerForm) registerForm.style.display = "block";

            showAuthMessage("");
        });
    }

    if (showLoginButton) {
        showLoginButton.addEventListener("click", function () {
            if (registerForm) registerForm.style.display = "none";
            if (loginForm) loginForm.style.display = "block";

            showAuthMessage("");
        });
    }

    // =====================================
    // 7. LOGIN
    // =====================================

    if (loginButton) {
        loginButton.addEventListener("click", async function () {
            const email = loginEmail.value.trim();
            const password = loginPassword.value;

            if (!email || !password) {
                showAuthMessage(
                    "أدخل البريد الإلكتروني وكلمة المرور."
                );
                return;
            }

            loginButton.disabled = true;
            showAuthMessage("جارٍ تسجيل الدخول...");

            try {
                await authPersistenceReady;
                await auth.signInWithEmailAndPassword(
                    email,
                    password
                );

                // فحص الموافقة يتم داخل onAuthStateChanged

            } catch (error) {
                console.error("Login error:", error);

                const messages = {
                    "auth/invalid-email":
                        "البريد الإلكتروني غير صحيح.",

                    "auth/user-not-found":
                        "لا يوجد حساب بهذا البريد.",

                    "auth/wrong-password":
                        "كلمة المرور غير صحيحة.",

                    "auth/invalid-credential":
                        "البريد أو كلمة المرور غير صحيحة.",

                    "auth/too-many-requests":
                        "محاولات كثيرة. حاول لاحقًا.",

                    "auth/network-request-failed":
                        "تحقق من اتصال الإنترنت."
                };

                showAuthMessage(
                    messages[error.code] ||
                    "تعذر تسجيل الدخول."
                );

            } finally {
                loginButton.disabled = false;
            }
        });
    }

    // =====================================
    // 8. REGISTER
    // =====================================

    if (registerButton) {
        registerButton.addEventListener("click", async function () {
            const name = registerName.value.trim();
            const email = registerEmail.value.trim();
            const password = registerPassword.value;

            if (!name || !email || !password) {
                showAuthMessage("أكمل جميع البيانات أولًا.");
                return;
            }

            if (password.length < 6) {
                showAuthMessage(
                    "كلمة المرور يجب ألا تقل عن 6 أحرف."
                );
                return;
            }

            registerButton.disabled = true;
            showAuthMessage("جارٍ إنشاء الحساب...");

            let createdUser = null;
            registrationInProgress = true;

            try {
                const result =
                    await auth.createUserWithEmailAndPassword(
                        email,
                        password
                    );

                createdUser = result.user;

                try {
                    await createdUser.updateProfile({
                        displayName: name
                    });
                } catch (profileError) {
                    console.warn(
                        "Profile update warning:",
                        profileError
                    );
                }

                // إنشاء سجل الحساب بحالة انتظار فقط
                await db.collection("users")
                    .doc(createdUser.uid)
                    .set({
                        uid: createdUser.uid,
                        name: name,
                        email: email,
                        status: "pending",

                        createdAt:
                            firebase.firestore.FieldValue
                                .serverTimestamp(),

                        activatedAt: null
                    });

                showAuthMessage(
                    "تم إنشاء الحساب. حسابك الآن قيد مراجعة الإدارة."
                );

                await auth.signOut();

            } catch (error) {
                console.error("Registration error:", error);

                if (
                    createdUser &&
                    auth.currentUser &&
                    auth.currentUser.uid === createdUser.uid
                ) {
                    try {
                        await auth.signOut();
                    } catch (_) {}
                }

                const messages = {
                    "auth/email-already-in-use":
                        "هذا البريد الإلكتروني مسجل بالفعل.",

                    "auth/invalid-email":
                        "البريد الإلكتروني غير صحيح.",

                    "auth/weak-password":
                        "كلمة المرور ضعيفة.",

                    "auth/network-request-failed":
                        "تحقق من اتصال الإنترنت.",

                    "permission-denied":
                        "تعذر تسجيل طلب الموافقة. راجع قواعد Firestore."
                };

                showAuthMessage(
                    messages[error.code] ||
                    "تعذر إنشاء الحساب."
                );

            } finally {
                registrationInProgress = false;
                registerButton.disabled = false;
            }
        });
    }

    // =====================================
    // 9. FORGOT PASSWORD
    // =====================================

    if (forgotPasswordButton) {
        forgotPasswordButton.addEventListener("click", async function () {
            const email = loginEmail.value.trim();

            if (!email) {
                showAuthMessage(
                    "اكتب بريدك الإلكتروني أولًا."
                );

                loginEmail.focus();
                return;
            }

            forgotPasswordButton.disabled = true;

            showAuthMessage(
                "جارٍ إرسال رابط استعادة كلمة المرور..."
            );

            try {
                await auth.sendPasswordResetEmail(email);

                showAuthMessage(
                    "تم إرسال رابط إعادة تعيين كلمة المرور."
                );

            } catch (error) {
                console.error("Password reset error:", error);

                showAuthMessage(
                    "تعذر إرسال رابط الاستعادة. حاول مرة أخرى."
                );

            } finally {
                forgotPasswordButton.disabled = false;
            }
        });
    }

    // =====================================
    // 10. AUTH STATE
    // =====================================

    authPersistenceReady.then(function () {
        auth.onAuthStateChanged(function (user) {
            // لا تفحص الجلسة أثناء إنشاء الحساب؛ مستند pending يُحفظ أولًا.
            if (user && registrationInProgress) return;
            checkAccountStatus(user);
        });
    });

})();