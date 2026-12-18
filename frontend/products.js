
(function () {

    "use strict";

    // =====================================
    // NEXORA PRODUCTS MODULE
    // Permanent Cloudinary Images
    // =====================================

    const IMAGE_SERVICE_URL =
        "https://nexora-image-service.am9227862.workers.dev";

    const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

    let products = [];
    let selectedImages = [];
    let selectedProductColors = [];
    let editingProductId = null;
    let isSaving = false;

    const rootId = "nexoraProductsSection";

    function getRoot() {
        return document.getElementById(rootId);
    }

    function getCurrentUser() {
        return window.nexoraAuth?.currentUser || null;
    }

    function getProductById(id) {
        return products.find(function (product) {
            return product.id === id;
        });
    }

    function escapeHTML(value) {
        return String(value ?? "").replace(/[&<>"']/g, function (char) {
            return {
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#039;"
            }[char];
        });
    }

    // =====================================
    // IMAGE DATA COMPATIBILITY
    // Supports old string URLs and new objects
    // =====================================

    function getImages(product) {
        if (!Array.isArray(product?.images)) {
            return [];
        }

        return product.images.map(function (image) {

            if (typeof image === "string") {
                return {
                    url: image,
                    publicId: null
                };
            }

            if (image && typeof image.url === "string") {
                return {
                    url: image.url,
                    publicId: image.publicId || null
                };
            }

            return null;

        }).filter(Boolean);
    }

    function releaseTemporaryImages() {
        selectedImages.forEach(function (item) {

            if (item.url && item.url.startsWith("blob:")) {
                URL.revokeObjectURL(item.url);
            }

        });

        selectedImages = [];
    }

    // =====================================
    // FIREBASE TOKEN
    // =====================================

    async function getFirebaseToken() {

        const user = getCurrentUser();

        if (!user) {
            throw new Error("يجب تسجيل الدخول أولاً.");
        }

        return await user.getIdToken();
    }

    // =====================================
    // IMAGE SERVICE REQUEST
    // =====================================

    async function imageServiceRequest(path, options) {

        const token = await getFirebaseToken();

        const response = await fetch(
            IMAGE_SERVICE_URL + path,
            {
                ...options,
                headers: {
                    ...(options?.headers || {}),
                    Authorization: "Bearer " + token
                }
            }
        );

        let result = {};

        try {
            result = await response.json();
        } catch (error) {
            throw new Error("استجابة خدمة الصور غير مفهومة.");
        }

        if (!response.ok || result.success !== true) {
            throw new Error(
                result.error || "تعذر تنفيذ عملية الصور."
            );
        }

        return result;
    }

    // =====================================
    // UPLOAD IMAGE
    // =====================================

    async function uploadProductImage(file) {

        if (!file || !file.type.startsWith("image/")) {
            throw new Error("ملف الصورة غير صالح.");
        }

        if (file.size > MAX_IMAGE_SIZE) {
            throw new Error(
                "حجم الصورة أكبر من 8 ميجابايت."
            );
        }

        const formData = new FormData();

        formData.append("file", file);

        const result = await imageServiceRequest(
            "/upload",
            {
                method: "POST",
                body: formData
            }
        );

        if (!result.secure_url || !result.public_id) {
            throw new Error(
                "تم رفع الصورة لكن بياناتها غير مكتملة."
            );
        }

        return {
            url: result.secure_url,
            publicId: result.public_id
        };
    }

    // =====================================
    // DELETE IMAGE FROM CLOUDINARY
    // =====================================

    async function deleteStoredImage(publicId) {

        if (!publicId) {
            return true;
        }

        await imageServiceRequest(
            "/delete",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    public_id: publicId
                })
            }
        );

        return true;
    }

    // =====================================
    // DELETE MULTIPLE IMAGES SAFELY
    // =====================================

    async function deleteStoredImages(images) {

        const ids = [
            ...new Set(
                images
                    .map(function (image) {
                        return image?.publicId;
                    })
                    .filter(Boolean)
            )
        ];

        const failed = [];

        for (const publicId of ids) {

            try {

                await deleteStoredImage(publicId);

            } catch (error) {

                console.error(
                    "NEXORA Image Delete:",
                    publicId,
                    error
                );

                failed.push(publicId);
            }
        }

        return failed;
    }

    // =====================================
    // LOAD PRODUCTS PAGE
    // =====================================

    async function render() {

        const root = getRoot();

        if (!root) return;

        try {

            const response = await fetch("products.html");

            if (!response.ok) {
                throw new Error("تعذر تحميل صفحة المنتجات");
            }

            root.innerHTML = await response.text();

            attachEvents();

            await loadProducts();

            renderProducts();

        } catch (error) {

            console.error("NEXORA Products:", error);

            root.innerHTML = `
                <div class="products-empty-state">
                    <h3>تعذر تحميل قسم المنتجات</h3>
                    <p>تأكد من وجود ملف products.html</p>
                </div>
            `;
        }
    }

    // =====================================
    // LOAD PRODUCTS FROM FIRESTORE
    // =====================================

    async function loadProducts() {

        const user = getCurrentUser();

        if (!user) {
            products = [];
            alert("يجب تسجيل الدخول أولاً.");
            return false;
        }

        try {

            const snapshot = await window.nexoraDb
                .collection("products")
                .where("userId", "==", user.uid)
                .get();

            products = snapshot.docs.map(function (doc) {

                return {
                    id: doc.id,
                    ...doc.data()
                };

            });

            return true;

        } catch (error) {

            console.error("NEXORA Load Products:", error);

            alert("تعذر تحميل المنتجات من قاعدة البيانات.");
            return false;
        }
    }

    // =====================================
    // OPEN AND CLOSE MODAL
    // =====================================

    function openModal() {

        const modal = document.getElementById("productModal");

        if (modal) {
            modal.classList.add("active");
        }
    }

    function closeModal() {

        const modal = document.getElementById("productModal");

        if (modal) {
            modal.classList.remove("active");
        }

        resetForm();
    }

    function resetForm() {

        const form = document.getElementById("productForm");

        if (form) {
            form.reset();
        }

        releaseTemporaryImages();

        editingProductId = null;

        const productId = document.getElementById("productId");
        if (productId) productId.value = "";

        const preview = document.getElementById("productImagesPreview");
        if (preview) preview.innerHTML = "";

        const title = document.getElementById("productModalTitle");
        if (title) title.textContent = "إضافة منتج جديد";

        const saveButton = document.getElementById("saveProductBtn");
        if (saveButton) saveButton.textContent = "حفظ المنتج";

        const active = document.getElementById("productActive");
        if (active) active.checked = true;
        selectedProductColors = [];
        renderProductColors();
        const colorNameInput = document.getElementById("productColorName");
        if (colorNameInput) colorNameInput.value = "";
        document.getElementById("productSizes").value = "";
    }

    // =====================================
    // PRODUCT COLORS: Arabic name + visual picker
    // =====================================

    function renderProductColors() {
        const list = document.getElementById("productColorsList");
        if (!list) return;
        list.innerHTML = selectedProductColors.map(function (color, index) {
            return `
                <span style="display:inline-flex;align-items:center;gap:7px;padding:6px 9px;border:1px solid #344158;border-radius:20px;color:#fff;font-size:12px">
                    <i style="width:16px;height:16px;border-radius:50%;background:${escapeHTML(color.hex)};border:1px solid #aab3c2;display:inline-block"></i>
                    <span>${escapeHTML(color.name)}</span>
                    <button type="button" data-remove-product-color="${index}" aria-label="حذف اللون" style="border:0;background:transparent;color:#ff9292;font-size:17px;padding:0 2px">×</button>
                </span>
            `;
        }).join("");
    }

    function addProductColor() {
        const nameInput = document.getElementById("productColorName");
        const hexInput = document.getElementById("productColorHex");
        const name = (nameInput?.value || "").trim();
        const hex = (hexInput?.value || "").trim();
        if (!name) {
            alert("اكتب اسم اللون أولاً.");
            return;
        }
        if (!/^#[0-9a-fA-F]{6}$/.test(hex)) {
            alert("اختر درجة لون صحيحة.");
            return;
        }
        if (selectedProductColors.some(c => c.name === name)) {
            alert("هذا اللون مضاف بالفعل.");
            return;
        }
        selectedProductColors.push({ name: name, hex: hex });
        renderProductColors();
        nameInput.value = "";
    }

    // =====================================
    // IMAGE PREVIEW
    // =====================================

    function previewImages() {

        const input = document.getElementById("productImages");

        if (!input || !input.files) return;

        Array.from(input.files).forEach(function (file) {

            if (!file.type.startsWith("image/")) {
                alert("تم تجاهل ملف ليس صورة.");
                return;
            }

            if (file.size > MAX_IMAGE_SIZE) {
                alert("تم تجاهل صورة أكبر من 8 ميجابايت.");
                return;
            }

            const url = URL.createObjectURL(file);

            selectedImages.push({
                file: file,
                url: url,
                publicId: null,
                existing: false
            });

        });

        input.value = "";

        renderImagePreview();
    }

    function renderImagePreview() {

        const preview = document.getElementById("productImagesPreview");

        if (!preview) return;

        if (!selectedImages.length) {
            preview.innerHTML = "";
            return;
        }

        preview.innerHTML = selectedImages.map(function (item, index) {

            return `
                <div class="product-image-preview-item">

                    <img
                        src="${escapeHTML(item.url)}"
                        alt="صورة المنتج"
                    >

                    <button
                        type="button"
                        data-remove-image="${index}"
                        aria-label="حذف الصورة"
                    >×</button>

                    <div class="product-image-order">

                        <button
                            type="button"
                            data-move-image-up="${index}"
                            ${index === 0 ? "disabled" : ""}
                        >↑</button>

                        <button
                            type="button"
                            data-move-image-down="${index}"
                            ${index === selectedImages.length - 1 ? "disabled" : ""}
                        >↓</button>

                    </div>

                    ${item.existing
                        ? '<span class="product-image-saved">محفوظة</span>'
                        : '<span class="product-image-temporary">جاهزة للرفع</span>'
                    }

                </div>
            `;

        }).join("");
    }

    function moveImage(index, direction) {

        const newIndex = index + direction;

        if (
            newIndex < 0 ||
            newIndex >= selectedImages.length
        ) {
            return;
        }

        const movedItem = selectedImages.splice(index, 1)[0];

        selectedImages.splice(newIndex, 0, movedItem);

        renderImagePreview();
    }

    // =====================================
    // OPEN PRODUCT FOR EDITING
    // =====================================

    function editProduct(productId) {

        const product = getProductById(productId);

        if (!product) return;

        resetForm();

        editingProductId = productId;

        document.getElementById("productId").value = productId;
        document.getElementById("productName").value = product.name || "";
        document.getElementById("productDescription").value = product.description || "";
        document.getElementById("productPrice").value = Number(product.price) || 0;
        document.getElementById("productCostPrice").value = product.costPrice === null || product.costPrice === undefined || product.costPrice === "" ? "" : product.costPrice;
        document.getElementById("productStock").value = Number(product.stock) || 0;
        document.getElementById("productCategory").value = product.category || "";
        document.getElementById("productFeatured").checked = product.featured === true;
        document.getElementById("productActive").checked = product.active !== false;
        selectedProductColors = (Array.isArray(product.colors) ? product.colors : []).map(function (color) {
            return color && color.name && /^#[0-9a-fA-F]{6}$/.test(color.hex || "")
                ? { name: String(color.name), hex: color.hex }
                : null;
        }).filter(Boolean);
        renderProductColors();
        document.getElementById("productSizes").value = (Array.isArray(product.sizes) ? product.sizes : []).join(", ");

        selectedImages = getImages(product).map(function (image) {

            return {
                file: null,
                url: image.url,
                publicId: image.publicId,
                existing: true
            };

        });

        const title = document.getElementById("productModalTitle");

        if (title) {
            title.textContent = "تعديل المنتج";
        }

        const saveButton = document.getElementById("saveProductBtn");

        if (saveButton) {
            saveButton.textContent = "حفظ التعديلات";
        }

        renderImagePreview();

        openModal();
    }

    // =====================================
    // SAVE PRODUCT
    // الجزء الثاني يكمل من هنا
    // =====================================

    async function saveProduct(event) {

        event.preventDefault();

        if (isSaving) return;

        const user = getCurrentUser();
        const wasEditing = Boolean(editingProductId);
        const currentProductId = editingProductId;

        if (!user) {
            alert("يجب تسجيل الدخول أولاً.");
            return;
        }

        const name = document.getElementById("productName").value.trim();
        const description = document.getElementById("productDescription").value.trim();
        const price = Number(document.getElementById("productPrice").value);
        const costPriceInput = document.getElementById("productCostPrice").value.trim();
        const costPrice = costPriceInput === "" ? null : Number(costPriceInput);
        const stock = Number(document.getElementById("productStock").value);
        const category = document.getElementById("productCategory").value.trim();

        const active = document.getElementById("productActive").checked;
        const featured = document.getElementById("productFeatured").checked;
        const colors = selectedProductColors.map(color => ({ name: color.name, hex: color.hex }));
        const sizesRaw = document.getElementById("productSizes").value.trim();
        const sizes = sizesRaw ? [...new Set(sizesRaw.split(",").map(x => x.trim()).filter(Boolean))].slice(0, 30) : [];

        if (!name) {
            alert("اكتب اسم المنتج.");
            return;
        }

        if (!Number.isFinite(price) || price < 0) {
            alert("اكتب سعرًا صحيحًا.");
            return;
        }

        if (costPrice !== null && (!Number.isFinite(costPrice) || costPrice < 0)) {
            alert("اكتب تكلفة شراء صحيحة للمنتج.");
            return;
        }

        if (!Number.isInteger(stock) || stock < 0) {
            alert("اكتب كمية صحيحة للمخزون.");
            return;
        }

        const saveButton = document.getElementById("saveProductBtn");

        const uploadedImages = [];
        let databaseSaved = false;

        try {

            isSaving = true;

            if (saveButton) {
                saveButton.disabled = true;
                saveButton.textContent = "جاري حفظ المنتج والصور...";
            }

            const existingProduct = currentProductId
                ? getProductById(currentProductId)
                : null;

            if (currentProductId && !existingProduct) {
                throw new Error("المنتج المطلوب تعديله غير موجود.");
            }

            const oldImages = existingProduct
                ? getImages(existingProduct)
                : [];

            // =====================================
            // UPLOAD NEW IMAGES IN THEIR ORDER
            // =====================================

            const finalImages = [];

            for (const item of selectedImages) {

                if (item.existing === true) {

                    finalImages.push({
                        url: item.url,
                        publicId: item.publicId || null
                    });

                } else if (item.file) {

                    const uploaded = await uploadProductImage(item.file);

                    uploadedImages.push(uploaded);

                    finalImages.push(uploaded);
                }
            }

            // =====================================
            // PRODUCT DATA
            // =====================================

            const productData = {
                userId: user.uid,
                name: name,
                description: description,
                price: price,
                costPrice: costPrice,
                stock: stock,
                category: category,
                active: active && stock > 0,
                featured: featured,
                images: finalImages,
                colors: colors,
                sizes: sizes,
                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
            };

            const productsRef = window.nexoraDb.collection("products");
            const batch = window.nexoraDb.batch();

            let productRef;

            if (currentProductId) {

                productRef = productsRef.doc(currentProductId);

                batch.update(productRef, productData);

            } else {

                productRef = productsRef.doc();

                productData.createdAt =
                    firebase.firestore.FieldValue.serverTimestamp();

                batch.set(productRef, productData);
            }

            // =====================================
            // FEATURED PRODUCT
            // =====================================

            if (featured) {

                products.forEach(function (product) {

                    if (
                        product.featured === true &&
                        product.id !== currentProductId
                    ) {

                        batch.update(
                            productsRef.doc(product.id),
                            {
                                featured: false,
                                updatedAt: firebase.firestore.FieldValue.serverTimestamp()
                            }
                        );
                    }
                });
            }

            // =====================================
            // SAVE TO FIRESTORE
            // =====================================

            await batch.commit();

            databaseSaved = true;

            // =====================================
            // UPDATE LOCAL PRODUCTS
            // =====================================

            if (currentProductId) {

                products = products.map(function (product) {

                    if (product.id !== currentProductId) {

                        if (featured && product.featured) {
                            return {
                                ...product,
                                featured: false
                            };
                        }

                        return product;
                    }

                    return {
                        ...product,
                        ...productData,
                        id: currentProductId
                    };
                });

            } else {

                products.forEach(function (product) {

                    if (featured) {
                        product.featured = false;
                    }
                });

                products.push({
                    ...productData,
                    id: productRef.id
                });
            }

            // =====================================
            // FIND REMOVED OLD IMAGES
            // =====================================

            const retainedPublicIds = new Set(
                finalImages
                    .map(function (image) {
                        return image.publicId;
                    })
                    .filter(Boolean)
            );

            const retainedUrls = new Set(
                finalImages.map(function (image) {
                    return image.url;
                })
            );

            const removedImages = oldImages.filter(function (image) {

                const stillExists = image.publicId
                    ? retainedPublicIds.has(image.publicId)
                    : retainedUrls.has(image.url);

                return !stillExists;
            });

            const hasTemporaryImages = uploadedImages.length > 0;

            closeModal();

            renderProducts();

            // =====================================
            // DELETE REMOVED IMAGES
            // Only after Firestore save succeeds
            // =====================================

            const failedDeletes = await deleteStoredImages(removedImages);

            if (failedDeletes.length > 0) {

                alert(
                    "تم حفظ المنتج والصور بنجاح.\n\n" +
                    "لكن تعذر حذف بعض الصور القديمة من التخزين. " +
                    "بيانات المنتج محفوظة، ويمكن مراجعة الصور المتبقية لاحقًا."
                );

            } else if (hasTemporaryImages) {

                alert(
                    "تم حفظ المنتج والصور بنجاح.\n" +
                    "الصور أصبحت محفوظة بشكل دائم."
                );

            } else {

                alert(
                    wasEditing
                        ? "تم حفظ تعديلات المنتج بنجاح."
                        : "تم حفظ المنتج بنجاح."
                );
            }

        } catch (error) {

            console.error("NEXORA Save Product:", error);

            // If Firestore failed after uploads,
            // try to remove newly uploaded images.
            if (!databaseSaved && uploadedImages.length > 0) {

                await deleteStoredImages(uploadedImages);
            }

            alert(
                "تعذر حفظ المنتج أو الصور.\n\n" +
                (error.message || "حدث خطأ غير معروف.")
            );

        } finally {

            isSaving = false;

            if (saveButton) {
                saveButton.disabled = false;
                saveButton.textContent = wasEditing
                    ? "حفظ التعديلات"
                    : "حفظ المنتج";
            }
        }
    }

    // =====================================
    // RENDER PRODUCTS
    // =====================================

    function renderProducts() {

        const list = document.getElementById("productsList");

        if (!list) return;

        const search = (
            document.getElementById("productsSearch")?.value || ""
        ).trim().toLowerCase();

        const availability = document.getElementById(
            "productsAvailabilityFilter"
        )?.value || "all";

        const categoryFilter = document.getElementById(
            "productsCategoryFilter"
        )?.value || "all";

        updateStatistics();
        updateCategories();

        const filtered = products.filter(function (product) {

            const productName = String(product.name || "").toLowerCase();

            const matchesSearch = productName.includes(search);

            const isAvailable =
                product.active === true && Number(product.stock) > 0;

            const matchesAvailability =
                availability === "all" ||
                (availability === "available" && isAvailable) ||
                (availability === "unavailable" && !isAvailable);

            const matchesCategory =
                categoryFilter === "all" ||
                product.category === categoryFilter;

            return matchesSearch && matchesAvailability && matchesCategory;
        });

        if (filtered.length === 0) {

            list.innerHTML = `
                <div class="products-empty-state">
                    <div class="products-empty-icon">🛍️</div>

                    <h3>
                        ${products.length ? "لا توجد نتائج" : "لسه مفيش منتجات"}
                    </h3>

                    <p>
                        ${
                            products.length
                                ? "جرّب تغيير البحث أو التصفية."
                                : "ابدأ بإضافة أول منتج لمتجرك."
                        }
                    </p>

                    ${
                        products.length
                            ? ""
                            : `
                                <button type="button" id="emptyAddProductBtn">
                                    إضافة أول منتج
                                </button>
                            `
                    }
                </div>
            `;

            return;
        }

        list.innerHTML = filtered.map(function (product) {

            const images = getImages(product);

            const image = images.length
                ? `
                    <img
                        src="${escapeHTML(images[0].url)}"
                        alt="${escapeHTML(product.name)}"
                        class="product-card-image"
                    >
                `
                : `
                    <div class="product-card-no-image">
                        🛍️
                    </div>
                `;

            const isAvailable =
                product.active === true && Number(product.stock) > 0;

            return `
                <div class="product-stat-card product-card">

                    <div class="product-card-image-wrap">
                        ${image}
                    </div>

                    <div class="product-card-title-row">

                        <strong class="product-card-name">
                            ${escapeHTML(product.name)}
                        </strong>

                        ${
                            product.featured
                                ? '<span class="product-featured-badge">★ مميز</span>'
                                : ""
                        }

                    </div>

                    <div class="product-card-price">
                        ${Number(product.price || 0).toFixed(2)} جنيه
                    </div>

                    <div class="product-card-stock">
                        المخزون: ${Number(product.stock || 0)}
                    </div>

                    <div class="product-card-availability ${
                        isAvailable ? "is-available" : "is-unavailable"
                    }">
                        ${isAvailable ? "متاح" : "غير متاح"}
                    </div>

                    <div class="product-card-actions">

                        <button
                            type="button"
                            class="product-edit-btn"
                            data-edit-product="${escapeHTML(product.id)}"
                        >
                            تعديل
                        </button>

                        <button
                            type="button"
                            class="product-delete-btn"
                            data-delete-product="${escapeHTML(product.id)}"
                        >
                            حذف
                        </button>

                    </div>

                </div>
            `;

        }).join("");
    }

    // =====================================
    // STATISTICS
    // =====================================

    function updateStatistics() {

        const total = products.length;

        const available = products.filter(function (product) {
            return product.active === true && Number(product.stock) > 0;
        }).length;

        const unavailable = total - available;

        const featured = products.find(function (product) {
            return product.featured === true;
        });

        const totalElement = document.getElementById("productsTotalCount");
        const availableElement = document.getElementById("productsAvailableCount");
        const unavailableElement = document.getElementById("productsUnavailableCount");
        const featuredElement = document.getElementById("featuredProductName");

        if (totalElement) totalElement.textContent = total;
        if (availableElement) availableElement.textContent = available;
        if (unavailableElement) unavailableElement.textContent = unavailable;

        if (featuredElement) {
            featuredElement.textContent = featured ? featured.name : "لا يوجد";
        }
    }

    // =====================================
    // CATEGORY FILTER
    // =====================================

    function updateCategories() {

        const select = document.getElementById("productsCategoryFilter");

        if (!select) return;

        const currentValue = select.value;

        const categories = [...new Set(
            products
                .map(function (product) {
                    return String(product.category || "").trim();
                })
                .filter(Boolean)
        )];

        select.innerHTML = `
            <option value="all">كل التصنيفات</option>
        `;

        categories.forEach(function (category) {

            const option = document.createElement("option");

            option.value = category;
            option.textContent = category;

            select.appendChild(option);
        });

        if (categories.includes(currentValue)) {
            select.value = currentValue;
        }
    }

    // =====================================
    // DELETE PRODUCT FROM FIRESTORE
    // =====================================

    async function deleteProduct(productId) {

        const product = getProductById(productId);

        if (!product) return;

        const confirmed = confirm(
            "هل أنت متأكد من حذف المنتج نهائيًا من قاعدة البيانات؟"
        );

        if (!confirmed) return;

        try {

            const user = getCurrentUser();

            if (!user || product.userId !== user.uid) {
                alert("لا يمكن حذف هذا المنتج.");
                return;
            }

            await window.nexoraDb
                .collection("products")
                .doc(productId)
                .delete();

            products = products.filter(function (item) {
                return item.id !== productId;
            });

            renderProducts();

            // Delete stored images after product deletion.
            const failedDeletes = await deleteStoredImages(
                getImages(product)
            );

            if (failedDeletes.length > 0) {

                alert(
                    "تم حذف المنتج من قاعدة البيانات، " +
                    "لكن تعذر حذف بعض صوره من التخزين."
                );

            } else {

                alert("تم حذف المنتج وصوره بنجاح.");
            }

        } catch (error) {

            console.error("NEXORA Delete Product:", error);

            alert(
                "تعذر حذف المنتج.\n" +
                (error.message || "حدث خطأ غير معروف.")
            );
        }
    }

    // =====================================
    // IMAGE VIEWER
    // =====================================

    function openImageViewer(imageUrl) {

        let viewer = document.getElementById("productImageViewer");

        if (!viewer) {

            viewer = document.createElement("div");

            viewer.id = "productImageViewer";

            viewer.style.cssText = `
                position:fixed;
                inset:0;
                z-index:100000;
                background:rgba(0,0,0,.94);
                display:flex;
                align-items:center;
                justify-content:center;
                padding:20px;
                cursor:zoom-out;
            `;

            viewer.innerHTML = `
                <img
                    id="productImageViewerImg"
                    style="
                        max-width:100%;
                        max-height:90vh;
                        width:auto;
                        height:auto;
                        object-fit:contain;
                        border-radius:10px;
                    "
                >
            `;

            document.body.appendChild(viewer);

            viewer.addEventListener("click", function () {
                viewer.remove();
            });
        }

        const viewerImage = document.getElementById("productImageViewerImg");

        if (viewerImage) {
            viewerImage.src = imageUrl;
        }
    }

    // =====================================
    // EVENTS
    // =====================================

    function attachEvents() {

        const root = getRoot();

        if (!root || root.dataset.productsEventsAttached === "yes") {
            return;
        }

        root.dataset.productsEventsAttached = "yes";

        root.addEventListener("click", function (event) {

            const clickedImage = event.target.closest(
                "#productsList .product-card-image"
            );

            if (clickedImage) {
                openImageViewer(clickedImage.src);
                return;
            }

            if (
                event.target.closest("#addProductBtn") ||
                event.target.closest("#emptyAddProductBtn")
            ) {
                resetForm();
                openModal();
                return;
            }

            if (
                event.target.closest("#closeProductModal") ||
                event.target.closest("#cancelProductBtn")
            ) {
                closeModal();
                return;
            }

            if (event.target.closest("#addProductColor")) {
                addProductColor();
                return;
            }

            const removeColorButton = event.target.closest("[data-remove-product-color]");
            if (removeColorButton) {
                selectedProductColors.splice(Number(removeColorButton.dataset.removeProductColor), 1);
                renderProductColors();
                return;
            }

            const removeImageButton = event.target.closest(
                "[data-remove-image]"
            );

            if (removeImageButton) {

                const index = Number(removeImageButton.dataset.removeImage);

                const removed = selectedImages.splice(index, 1)[0];

                if (
                    removed &&
                    removed.url &&
                    removed.url.startsWith("blob:")
                ) {
                    URL.revokeObjectURL(removed.url);
                }

                renderImagePreview();
                return;
            }

            const moveUpButton = event.target.closest(
                "[data-move-image-up]"
            );

            if (moveUpButton) {
                moveImage(Number(moveUpButton.dataset.moveImageUp), -1);
                return;
            }

            const moveDownButton = event.target.closest(
                "[data-move-image-down]"
            );

            if (moveDownButton) {
                moveImage(Number(moveDownButton.dataset.moveImageDown), 1);
                return;
            }

            const editButton = event.target.closest(
                "[data-edit-product]"
            );

            if (editButton) {
                editProduct(editButton.dataset.editProduct);
                return;
            }

            const deleteButton = event.target.closest(
                "[data-delete-product]"
            );

            if (deleteButton) {
                deleteProduct(deleteButton.dataset.deleteProduct);
                return;
            }

        });
                // SEARCH
        root.addEventListener("input", function (event) {

            if (event.target.id === "productsSearch") {
                renderProducts();
            }

        });

        // FILTERS AND IMAGE INPUT
        root.addEventListener("change", function (event) {

            if (
                event.target.id === "productsAvailabilityFilter" ||
                event.target.id === "productsCategoryFilter"
            ) {
                renderProducts();
            }

            if (event.target.id === "productImages") {
                previewImages();
            }

        });

        // SAVE PRODUCT FORM
        root.addEventListener("submit", function (event) {

            if (event.target.id === "productForm") {
                saveProduct(event);
            }

        });

    }

    // =====================================
    // PUBLIC API
    // =====================================

    window.NEXORA_PRODUCTS = {
        getAll: function () { return products.slice(); },
        render: render,

        reload: async function () {
            const loaded = await loadProducts();
            renderProducts();
            return loaded === true;
        }
    };

})();