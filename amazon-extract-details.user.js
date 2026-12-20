// ==UserScript==
// @name         Amazon: Extract Details
// @namespace    https://github.com/JoanChirinos/JoansMonkeyScripts
// @version      1.0.0
// @updateURL    https://raw.githubusercontent.com/JoanChirinos/JoansMonkeyScripts/main/amazon-extract-details.user.js
// @downloadURL  https://raw.githubusercontent.com/JoanChirinos/JoansMonkeyScripts/main/amazon-extract-details.user.js
// @description  Adds a button to Amazon product pages that copies a clean product summary (title, price, delivery, seller, rating, features, specs, description) to the clipboard.
// @match        https://www.amazon.com/*
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  // Only run on product pages
  if (!document.querySelector("#productTitle")) return;

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clean = (s) => (s || "").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
  const text = (sel) => clean($(sel)?.innerText);

  function getSeller() {
    // Newer buy-box layout
    const shipsFrom = text(
      '#offerDisplayFeatures_desktop [offer-display-feature-name="desktop-fulfiller-info"] .offer-display-feature-text'
    );
    const soldBy = text(
      '#offerDisplayFeatures_desktop [offer-display-feature-name="desktop-merchant-info"] .offer-display-feature-text'
    );
    if (shipsFrom || soldBy) return `Ships from: ${shipsFrom || "?"} | Sold by: ${soldBy || "?"}`;

    // Older tabular buy-box layout
    const rows = {};
    $$("#tabular-buybox .tabular-buybox-label").forEach((label) => {
      const name = clean(label.innerText);
      const value = clean(label.parentElement?.nextElementSibling?.innerText || "");
      if (name && value) rows[name] = value;
    });
    if (rows["Ships from"] || rows["Sold by"]) {
      return `Ships from: ${rows["Ships from"] || "?"} | Sold by: ${rows["Sold by"] || "?"}`;
    }

    return text("#merchantInfoFeature_feature_div") || text("#sellerProfileTriggerId") || "(not found)";
  }

  function extract() {
    const title = text("#productTitle");

    const price =
      text("#corePrice_feature_div .a-price .a-offscreen") ||
      text("#corePriceDisplay_desktop_feature_div .a-price .a-offscreen") ||
      text("#apex_desktop .a-price .a-offscreen") ||
      text("#priceblock_ourprice") ||
      text("#priceblock_dealprice") ||
      "(not found)";

    // Just the primary delivery line, not the countdown/extra text
    const delivery =
      text("#mir-layout-DELIVERY_BLOCK-slot-PRIMARY_DELIVERY_MESSAGE_LARGE") ||
      text("#mir-layout-DELIVERY_BLOCK") ||
      text("#deliveryBlockMessage") ||
      "(not found)";

    const seller = getSeller();

    const rating = clean($("#acrPopover")?.getAttribute("title")) || text("#acrPopover .a-icon-alt");
    const reviewCount = text("#acrCustomerReviewText").replace(/[()]/g, "");

    const variants = $$("#twister .a-row, #inline-twister-expander-content .inline-twister-dim-title")
      .map((e) => clean(e.innerText))
      .filter((t) => t && t.length < 120);

    const bullets = $$("#feature-bullets li span.a-list-item, #feature-bullets li")
      .map((e) => clean(e.innerText))
      .filter((t, i, arr) => t && arr.indexOf(t) === i);

    const specs = [];
    const seen = new Set();
    const addSpec = (k, v) => {
      k = clean(k).replace(/:$/, "");
      v = clean(v);
      if (!k || !v || seen.has(k)) return;
      seen.add(k);
      specs.push(`${k}: ${v}`);
    };
    $$(
      "#productOverview_feature_div tr, #poExpander tr, " +
        "#productDetails_techSpec_section_1 tr, #productDetails_techSpec_section_2 tr, " +
        "#productDetails_detailBullets_sections1 tr, #technicalSpecifications_section_1 tr"
    ).forEach((tr) => {
      const cells = tr.querySelectorAll("th, td");
      if (cells.length >= 2) addSpec(cells[0].innerText, cells[cells.length - 1].innerText);
    });
    $$("#detailBullets_feature_div li").forEach((li) => {
      const parts = li.innerText.split(":");
      if (parts.length >= 2) addSpec(parts[0], parts.slice(1).join(":"));
    });

    let description = text("#productDescription").replace(/^Product description\s*/i, "");
    if (!description) description = text("#aplus_feature_div");
    if (description.length > 1500) description = description.slice(0, 1500) + "…";

    const asin =
      $("#ASIN")?.value ||
      (location.pathname.match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})/) || [])[1] ||
      "";
    const url = asin ? `https://www.amazon.com/dp/${asin}` : location.href.split("?")[0];

    return [
      `TITLE: ${title}`,
      `PRICE: ${price}`,
      `DELIVERY: ${delivery}`,
      `SELLER: ${seller}`,
      rating || reviewCount ? `RATING: ${rating}${reviewCount ? ` (${reviewCount})` : ""}` : "",
      variants.length ? `VARIANT:\n- ${variants.join("\n- ")}` : "",
      bullets.length ? `\nFEATURES:\n- ${bullets.join("\n- ")}` : "",
      specs.length ? `\nSPECS:\n- ${specs.join("\n- ")}` : "",
      description ? `\nDESCRIPTION:\n${description}` : "",
      `\nURL: ${url}`,
    ]
      .filter(Boolean)
      .join("\n");
  }

  // Floating button
  const btn = document.createElement("button");
  btn.textContent = "Extract Details";
  Object.assign(btn.style, {
    position: "fixed",
    bottom: "20px",
    right: "20px",
    zIndex: 99999,
    padding: "10px 14px",
    background: "#232f3e",
    color: "#fff",
    border: "none",
    borderRadius: "8px",
    font: "600 14px system-ui, sans-serif",
    cursor: "pointer",
    boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
  });

  btn.addEventListener("click", () => {
    const out = extract();
    GM_setClipboard(out, "text");
    console.log(out);
    const original = btn.textContent;
    btn.textContent = "✅ Copied!";
    setTimeout(() => (btn.textContent = original), 1500);
  });

  document.body.appendChild(btn);
})();