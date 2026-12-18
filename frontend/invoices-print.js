/**
 * invoices-print.js
 * ملف منفصل لطباعة وتحميل الفواتير:
 * - يعمل داخل نفس الصفحة (بدون الاعتماد على window.open في WebView التطبيقات)
 * - يعرض اسم الشركة واللوجو في منتصف الفاتورة بشكل واضح ومميز
 * - يضيف خانة اللون والمقاس داخل الفاتورة والأصناف
 * - يحافظ على ترتيب ثابت غير عشوائي ورقم فاتورة رقمي واضح
 * - يقسم الفواتير 3 فواتير في كل ورقة طباعة (A4)
 */
(function () {
  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function sanitizeFilenamePart(value) {
    return (
      String(value || "فواتير")
        .trim()
        .replace(/[\\/:*?"<>|]+/g, "-")
        .replace(/\s+/g, "-")
        .slice(0, 50) || "فواتير"
    );
  }

  function chunkArray(items, size) {
    const chunks = [];
    for (let i = 0; i < items.length; i += size) {
      chunks.push(items.slice(i, i + size));
    }
    return chunks;
  }

  function normalizeInvoiceNumber(order, fallbackSerial) {
    const candidates = [
      order.invoiceNumber,
      order.orderNumber,
      order.serial,
      order.id,
      order.raw?.invoiceNumber,
      order.raw?.orderNumber
    ];

    for (const cand of candidates) {
      if (cand == null) continue;
      const str = String(cand).trim();
      if (!str) continue;
      const digitsOnly = str.replace(/\D+/g, "");
      if (digitsOnly) {
        return String(Number(digitsOnly));
      }
    }

    return String(fallbackSerial);
  }

  function extractColorAndSize(rawText) {
    const text = String(rawText || "");
    let color = "";
    let size = "";

    const colorMatch = text.match(/(?:لون(?:\s*[:\-])?\s*)([^\s\-–—,|،/()]+)/i);
    if (colorMatch && colorMatch[1]) {
      color = colorMatch[1].trim();
    } else {
      const commonColors = [
        "أسود", "اسود", "أبيض", "ابيض", "أحمر", "احمر", "أزرق", "ازرق",
        "أخضر", "اخضر", "أصفر", "اصفر", "رمادي", "رصاصي", "بني", "بيج",
        "كحلي", "نبيتي", "زهري", "وردي", "موف", "بنفسجي", "برتقالي"
      ];
      for (const c of commonColors) {
        if (new RegExp(`(^|[\\s\\-–—,|،/()])(${c})([\\s\\-–—,|،/()]|$)`, "i").test(text)) {
          color = c;
          break;
        }
      }
    }

    const sizeMatch = text.match(/(?:مقاس(?:\s*[:\-])?\s*|size\s*[:\-]?\s*)([A-Za-z0-9\u0600-\u06FF+]+)/i);
    if (sizeMatch && sizeMatch[1]) {
      size = sizeMatch[1].trim();
    } else {
      const commonSizes = ["XXXL", "XXL", "XL", "XS", "S", "M", "L", "فري سايز", "free size"];
      for (const s of commonSizes) {
        const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        if (new RegExp(`(^|[\\s\\-–—,|،/()])(${escaped})([\\s\\-–—,|،/()]|$)`, "i").test(text)) {
          size = s;
          break;
        }
      }
    }

    return { color, size };
  }

  function extractQtyAndCleanName(rawName, fallbackQty) {
    const str = String(rawName || "صنف").trim();
    const parenMatch = str.match(/\((\d+)\)\s*$/);
    if (parenMatch) {
      const parsedQty = Number(parenMatch[1]);
      const cleanName = str.replace(/\(\d+\)\s*$/, "").trim();
      return {
        name: cleanName || str,
        qty: parsedQty > 0 ? parsedQty : fallbackQty
      };
    }
    return {
      name: str,
      qty: fallbackQty
    };
  }

  function formatItemsRows(order) {
    const baseQty =
      Number(
        order.quantity ??
          order.raw?.quantity ??
          order.items?.[0]?.quantity ??
          1
      ) || 1;

    const totalNum = Number(
      order.total ??
        order.pricing?.grandTotal ??
        order.grandTotal ??
        order.raw?.total ??
        NaN
    );
    const totalText = !Number.isNaN(totalNum)
      ? `${escapeHtml(totalNum)} ج.م`
      : "—";

    const orderColor = String(
      order.color ?? order.itemColor ?? order.raw?.color ?? order.raw?.itemColor ?? ""
    ).trim();
    const orderSize = String(
      order.size ?? order.itemSize ?? order.raw?.size ?? order.raw?.itemSize ?? ""
    ).trim();

    const rawProducts = order.products ?? order.raw?.products;

    if (Array.isArray(rawProducts) && rawProducts.length > 0) {
      return rawProducts
        .map((item) => {
          const rawTitle = item.name || item.title || "صنف";
          const itemBaseQty =
            Number(item.quantity ?? item.qty ?? baseQty) || 1;
          const extracted = extractQtyAndCleanName(rawTitle, itemBaseQty);
          const finalQty =
            item.quantity != null || item.qty != null
              ? itemBaseQty
              : extracted.qty;

          const parsedMeta = extractColorAndSize(
            `${rawTitle} ${item.notes || ""} ${order.notes || ""} ${order.raw?.rawMessage || ""}`
          );
          const itemColor =
            String(item.color ?? item.itemColor ?? "").trim() ||
            orderColor ||
            parsedMeta.color ||
            "—";
          const itemSize =
            String(item.size ?? item.itemSize ?? "").trim() ||
            orderSize ||
            parsedMeta.size ||
            "—";

          const explicitPrice = Number(
            item.unitPrice ??
              item.price ??
              order.unitPrice ??
              order.raw?.unitPrice ??
              NaN
          );
          const inferredPrice = !Number.isNaN(explicitPrice)
            ? explicitPrice
            : !Number.isNaN(totalNum) && finalQty > 0
              ? Number((totalNum / finalQty).toFixed(2))
              : NaN;

          const priceText = !Number.isNaN(inferredPrice)
            ? `${escapeHtml(inferredPrice)} ج.م`
            : "—";

          const subNum = Number(item.subtotal ?? NaN);
          const subText = !Number.isNaN(subNum)
            ? `${escapeHtml(subNum)} ج.م`
            : totalText;

          return `
            <tr>
              <td>${escapeHtml(extracted.name)}</td>
              <td class="num">${escapeHtml(itemColor)}</td>
              <td class="num">${escapeHtml(itemSize)}</td>
              <td class="num">${escapeHtml(finalQty)}</td>
              <td class="num">${priceText}</td>
              <td class="num">${subText}</td>
            </tr>
          `;
        })
        .join("");
    }

    const rawProductName =
      typeof rawProducts === "string" && rawProducts.trim()
        ? rawProducts.trim()
        : order.primaryOrder?.name || order.itemName || "طلب";

    const extracted = extractQtyAndCleanName(rawProductName, baseQty);
    const finalQty =
      order.quantity != null && Number(order.quantity) > 1
        ? Number(order.quantity)
        : extracted.qty;

    const parsedMeta = extractColorAndSize(
      `${rawProductName} ${order.notes || ""} ${order.raw?.notes || ""} ${order.raw?.rawMessage || ""}`
    );
    const itemColor = orderColor || parsedMeta.color || "—";
    const itemSize = orderSize || parsedMeta.size || "—";

    const explicitPrice = Number(
      order.unitPrice ?? order.raw?.unitPrice ?? order.price ?? NaN
    );
    const inferredPrice = !Number.isNaN(explicitPrice)
      ? explicitPrice
      : !Number.isNaN(totalNum) && finalQty > 0
        ? Number((totalNum / finalQty).toFixed(2))
        : NaN;

    const priceText = !Number.isNaN(inferredPrice)
      ? `${escapeHtml(inferredPrice)} ج.م`
      : "—";

    return `
      <tr>
        <td>${escapeHtml(extracted.name)}</td>
        <td class="num">${escapeHtml(itemColor)}</td>
        <td class="num">${escapeHtml(itemSize)}</td>
        <td class="num">${escapeHtml(finalQty)}</td>
        <td class="num">${priceText}</td>
        <td class="num">${totalText}</td>
      </tr>
    `;
  }

  function getActiveStoreDetails(merchantInfo = {}) {
    const profile =
      window.NexoraStoreProfile && typeof window.NexoraStoreProfile.getProfile === "function"
        ? window.NexoraStoreProfile.getProfile()
        : {};

    const resolvedName =
      String(profile.storeName || "").trim() ||
      String(merchantInfo.name || "").trim() ||
      "اسم الشركة";

    const resolvedLogo =
      String(profile.logoDataUrl || "").trim() ||
      String(merchantInfo.logoUrl || "").trim() ||
      "";

    const resolvedPhone =
      String(profile.phone || "").trim() ||
      String(merchantInfo.phone || "").trim() ||
      "";

    const resolvedAddress =
      String(profile.address || "").trim() ||
      String(merchantInfo.address || "").trim() ||
      "";

    return {
      name: resolvedName,
      logoUrl: resolvedLogo,
      phone: resolvedPhone,
      address: resolvedAddress,
    };
  }

  function renderSingleInvoice(order, storeDetails, serialNumber) {
    const safeMerchant = escapeHtml(storeDetails.name);
    const safeLogo = storeDetails.logoUrl ? String(storeDetails.logoUrl).trim() : "";

    const customerName = escapeHtml(
      order.customerName ||
        order.customer?.name ||
        order.raw?.customerName ||
        "عميل"
    );
    const customerPhone = escapeHtml(
      order.phone ||
        order.customerPhone ||
        order.customer?.phone ||
        order.raw?.phone ||
        "—"
    );
    const governorate = escapeHtml(
      order.governorate ||
        order.customer?.governorate ||
        order.raw?.governorate ||
        ""
    );
    const address = escapeHtml(
      order.address || order.customer?.address || order.raw?.address || ""
    );
    const fullAddress =
      [governorate, address].filter(Boolean).join(" - ") || "—";

    const rawTextForMeta = [
      order.itemName,
      order.primaryOrder?.name,
      typeof order.products === "string" ? order.products : "",
      order.notes,
      order.raw?.rawMessage
    ]
      .filter(Boolean)
      .join(" ");
    const detectedMeta = extractColorAndSize(rawTextForMeta);

    const summaryColor = escapeHtml(
      String(
        order.color ?? order.itemColor ?? order.raw?.color ?? detectedMeta.color ?? ""
      ).trim() || "—"
    );
    const summarySize = escapeHtml(
      String(
        order.size ?? order.itemSize ?? order.raw?.size ?? detectedMeta.size ?? ""
      ).trim() || "—"
    );

    const rawTotal =
      order.total ??
      order.pricing?.grandTotal ??
      order.grandTotal ??
      order.raw?.total ??
      "";
    const totalDisplay =
      rawTotal !== "" ? `${escapeHtml(rawTotal)} ج.م` : "—";

    const invoiceNumber = escapeHtml(normalizeInvoiceNumber(order, serialNumber));
    const itemsRows = formatItemsRows(order);

    const initials = escapeHtml(
      String(storeDetails.name || "ش")
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0] || "")
        .join("") || "ش"
    );

    const logoHtml = safeLogo
      ? `<img src="${escapeHtml(safeLogo)}" alt="Logo" class="inv-logo" />`
      : `<div class="inv-logo-placeholder">${initials}</div>`;

    return `
      <div class="invoice-card">
        <div class="inv-header-center">
          <div class="inv-brand-center">
            ${logoHtml}
            <div class="inv-merchant">${safeMerchant}</div>
          </div>
          <div class="inv-header-subbar">
            <span class="inv-sub">فاتورة رقم: <strong>${invoiceNumber}</strong></span>
            <span class="inv-total-pill">الإجمالي: <strong>${totalDisplay}</strong></span>
          </div>
        </div>

        <div class="inv-meta-grid">
          <div class="inv-meta-item">
            <span class="meta-label">العميل:</span>
            <span class="meta-val">${customerName}</span>
          </div>
          <div class="inv-meta-item">
            <span class="meta-label">الهاتف:</span>
            <span class="meta-val" dir="ltr">${customerPhone}</span>
          </div>
          <div class="inv-meta-item">
            <span class="meta-label">اللون:</span>
            <span class="meta-val">${summaryColor}</span>
          </div>
          <div class="inv-meta-item">
            <span class="meta-label">المقاس:</span>
            <span class="meta-val">${summarySize}</span>
          </div>
          <div class="inv-meta-item inv-meta-full">
            <span class="meta-label">العنوان:</span>
            <span class="meta-val">${fullAddress}</span>
          </div>
        </div>

        <table class="inv-table">
          <thead>
            <tr>
              <th>الصنف / المنتج</th>
              <th class="num">اللون</th>
              <th class="num">المقاس</th>
              <th class="num">الكمية</th>
              <th class="num">السعر</th>
              <th class="num">الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            ${itemsRows}
          </tbody>
        </table>
      </div>
    `;
  }
    function ensureHtml2PdfLoaded() {
    return new Promise((resolve) => {
      if (typeof window.html2pdf === "function") {
        resolve(true);
        return;
      }

      const existing = document.querySelector('script[data-nexora-html2pdf="1"]');
      if (existing) {
        existing.addEventListener("load", () => resolve(typeof window.html2pdf === "function"));
        existing.addEventListener("error", () => resolve(false));
        return;
      }

      const script = document.createElement("script");
      script.src = "https://cdnjs.cloudflare.com/ajax/libs/html2pdf.js/0.10.1/html2pdf.bundle.min.js";
      script.async = true;
      script.dataset.nexoraHtml2pdf = "1";
      script.onload = () => resolve(typeof window.html2pdf === "function");
      script.onerror = () => resolve(false);
      document.head.appendChild(script);
    });
  }

  function closeInvoiceModal(overlayEl) {
    if (!overlayEl) return;
    const styleEl = document.getElementById("nexoraInvoiceModalStyles");
    if (styleEl && styleEl.parentNode) {
      styleEl.parentNode.removeChild(styleEl);
    }
    if (overlayEl.parentNode) {
      overlayEl.parentNode.removeChild(overlayEl);
    }
  }

  function printInvoicesBatch(orders, merchantInfo = {}) {
    const list = Array.isArray(orders) ? orders.slice() : [];
    if (!list.length) {
      alert("لا توجد طلبات لطباعتها.");
      return;
    }

    const storeDetails = getActiveStoreDetails(merchantInfo);
    const fileBaseName = sanitizeFilenamePart(
      merchantInfo.fileName || `فواتير-${storeDetails.name}`
    );
    const pdfFileName = `${fileBaseName}.pdf`;

    const numberedItems = list.map((order, idx) => ({
      order,
      serialNumber: idx + 1
    }));
    const pages = chunkArray(numberedItems, 3);

    const pagesHtml = pages
      .map(
        (pageItems) => `
          <section class="nx-print-page">
            ${pageItems
              .map((entry) =>
                renderSingleInvoice(entry.order, storeDetails, entry.serialNumber)
              )
              .join("")}
          </section>
        `
      )
      .join("");

    const oldOverlay = document.getElementById("nexoraInvoiceOverlay");
    if (oldOverlay) {
      closeInvoiceModal(oldOverlay);
    }

    const styleEl = document.createElement("style");
    styleEl.id = "nexoraInvoiceModalStyles";
    styleEl.textContent = `
      #nexoraInvoiceOverlay {
        position: fixed;
        inset: 0;
        z-index: 999999;
        background: rgba(15, 23, 42, 0.92);
        overflow-y: auto;
        direction: rtl;
        font-family: Tahoma, Arial, sans-serif;
      }
      .nx-action-toolbar {
        position: sticky;
        top: 0;
        z-index: 50;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        background: #0f172a;
        color: #ffffff;
        padding: 10px 14px;
        border-bottom: 1px solid #334155;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.25);
      }
      .nx-toolbar-title {
        font-size: 13px;
        font-weight: bold;
      }
      .nx-toolbar-actions {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }
      .nx-btn-tool {
        border: none;
        border-radius: 7px;
        padding: 7px 12px;
        font-size: 12px;
        font-weight: bold;
        cursor: pointer;
        font-family: inherit;
      }
      .nx-btn-print {
        background: #2563eb;
        color: #ffffff;
      }
      .nx-btn-pdf {
        background: #059669;
        color: #ffffff;
      }
      .nx-btn-close {
        background: #dc2626;
        color: #ffffff;
      }
      .nx-btn-tool:disabled {
        opacity: 0.65;
        cursor: wait;
      }
      #nxInvoicesContainer {
        padding: 12px;
      }
      .nx-print-page {
        width: 100%;
        max-width: 198mm;
        min-height: 270mm;
        margin: 0 auto 10mm auto;
        padding: 4mm;
        background: #ffffff;
        color: #111827;
        border-radius: 8px;
        display: grid;
        grid-template-rows: repeat(3, minmax(82mm, 1fr));
        gap: 4mm;
        page-break-after: always;
        break-after: page;
      }
      .nx-print-page:last-child {
        margin-bottom: 0;
        page-break-after: auto;
        break-after: auto;
      }
      .invoice-card {
        border: 1.5px solid #1e3a8a;
        border-radius: 8px;
        padding: 8px 12px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        background: #ffffff;
        overflow: hidden;
        break-inside: avoid;
        page-break-inside: avoid;
      }
      .inv-header-center {
        display: flex;
        flex-direction: column;
        align-items: center;
        text-align: center;
        border-bottom: 1.5px solid #dbeafe;
        padding-bottom: 6px;
        gap: 4px;
      }
      .inv-brand-center {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
      }
      .inv-header-subbar {
        width: 100%;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        font-size: 11px;
      }
      .inv-total-pill {
        background: #eff6ff;
        border: 1px solid #93c5fd;
        border-radius: 6px;
        padding: 2px 8px;
        color: #1e40af;
      }
      .inv-logo {
        width: 38px;
        height: 38px;
        object-fit: contain;
        border-radius: 8px;
        border: 1.5px solid #2563eb;
        background: #eff6ff;
        padding: 2px;
      }
      .inv-logo-placeholder {
        width: 38px;
        height: 38px;
        border-radius: 8px;
        background: linear-gradient(135deg, #1e3a8a, #2563eb);
        color: #ffffff;
        border: 1.5px solid #1d4ed8;
        display: flex;
        align-items: center;
        justify-content: center;
        font-weight: bold;
        font-size: 13px;
      }
      .inv-merchant {
        font-size: 15px;
        font-weight: bold;
        color: #1e3a8a;
      }
      .inv-sub {
        font-size: 11.5px;
        color: #334155;
      }
      .inv-meta-grid {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 3px 12px;
        margin: 5px 0;
        font-size: 11px;
      }
      .inv-meta-item {
        display: flex;
        gap: 4px;
        align-items: baseline;
      }
      .inv-meta-full {
        grid-column: 1 / -1;
      }
      .meta-label {
        font-weight: bold;
        color: #1e3a8a;
        white-space: nowrap;
      }
      .meta-val {
        color: #111827;
        word-break: break-word;
      }
      .inv-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 10.5px;
      }
      .inv-table th,
      .inv-table td {
        border: 1px solid #cbd5e1;
        padding: 3px 5px;
        text-align: right;
      }
      .inv-table th {
        background: #eff6ff;
        font-weight: bold;
        color: #1e3a8a;
      }
      .inv-table .num {
        text-align: center;
        width: 13%;
      }
      @page {
        size: A4 portrait;
        margin: 6mm;
      }
      @media print {
        body > *:not(#nexoraInvoiceOverlay) {
          display: none !important;
        }
        #nexoraInvoiceOverlay {
          position: static !important;
          background: #ffffff !important;
          overflow: visible !important;
        }
        .nx-no-print,
        .nx-action-toolbar {
          display: none !important;
        }
        #nxInvoicesContainer {
          padding: 0 !important;
        }
        .nx-print-page {
          max-width: none !important;
          min-height: auto !important;
          margin: 0 !important;
          padding: 0 !important;
          border-radius: 0 !important;
        }
      }
    `;
    document.head.appendChild(styleEl);

    const overlay = document.createElement("div");
    overlay.id = "nexoraInvoiceOverlay";
    overlay.innerHTML = `
      <div class="nx-action-toolbar nx-no-print">
        <div class="nx-toolbar-title">معاينة الفواتير (${list.length} طلب)</div>
        <div class="nx-toolbar-actions">
          <button type="button" id="nxBtnPrintNow" class="nx-btn-tool nx-btn-print">طباعة مباشرة</button>
          <button type="button" id="nxBtnDownloadPdf" class="nx-btn-tool nx-btn-pdf">تحميل PDF</button>
          <button type="button" id="nxBtnCloseModal" class="nx-btn-tool nx-btn-close">إغلاق</button>
        </div>
      </div>
      <div id="nxInvoicesContainer">
        ${pagesHtml}
      </div>
    `;
    document.body.appendChild(overlay);

    const btnPrint = document.getElementById("nxBtnPrintNow");
    const btnPdf = document.getElementById("nxBtnDownloadPdf");
    const btnClose = document.getElementById("nxBtnCloseModal");
    const container = document.getElementById("nxInvoicesContainer");

    if (btnClose) {
      btnClose.addEventListener("click", () => closeInvoiceModal(overlay));
    }

    if (btnPrint) {
      btnPrint.addEventListener("click", () => {
        try {
          window.print();
        } catch (err) {
          alert("الطباعة غير مدعومة في هذا التطبيق، استخدم زر تحميل PDF.");
        }
      });
    }

    if (btnPdf) {
      btnPdf.addEventListener("click", async () => {
        if (!container) return;
        const originalText = btnPdf.textContent;
        btnPdf.disabled = true;
        btnPdf.textContent = "جاري تجهيز PDF...";

        try {
          const ready = await ensureHtml2PdfLoaded();
          if (ready && typeof window.html2pdf === "function") {
            const clone = container.cloneNode(true);
            clone.style.width = "100%";
            clone.style.background = "#ffffff";
            clone.style.padding = "0";

            const pagesList = clone.querySelectorAll(".nx-print-page");
            pagesList.forEach((page, idx) => {
              page.style.pageBreakAfter = idx < pagesList.length - 1 ? "always" : "auto";
              page.style.breakAfter = idx < pagesList.length - 1 ? "page" : "auto";
            });

            const opt = {
              margin: [6, 6, 6, 6],
              filename: pdfFileName,
              image: { type: "jpeg", quality: 0.98 },
              html2canvas: {
                scale: 2,
                useCORS: true,
                allowTaint: true,
                scrollY: 0
              },
              jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
              pagebreak: { mode: ["css", "legacy"] }
            };

            await window.html2pdf().set(opt).from(clone).save();
          } else {
            alert("تعذر تحميل مكتبة PDF، تأكد من الاتصال بالإنترنت أو جرب الطباعة المباشرة.");
          }
        } catch (err) {
          console.error("[invoices-print] PDF export error:", err);
          alert("حصل خطأ أثناء تجهيز ملف PDF.");
        } finally {
          btnPdf.disabled = false;
          btnPdf.textContent = originalText;
        }
      });
    }
  }

  window.NexoraInvoicePrint = Object.assign({}, window.NexoraInvoicePrint || {}, {
    printBatch: printInvoicesBatch,
    printInvoicesBatch: printInvoicesBatch
  });
})();
