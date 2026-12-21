// ==UserScript==
// @name         Amazon: Extract Details
// @namespace    https://github.com/JoanChirinos/JoansMonkeyScripts
// @version      1.1.1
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
    const soldBy =
      text('#offerDisplayFeatures_desktop [offer-display-feature-name="desktop-merchant-info"] .offer-display-feature-text') ||
      text("#merchantInfoFeature_feature_div .offer-display-feature-text-message") ||
      text("#sellerProfileTriggerId");
    // Combined "Shipper / Seller" row when one party does both
    if (!shipsFrom && soldBy && /Shipper\s*\/\s*Seller/i.test(text("#offerDisplayFeatures_desktop"))) {
      return `Ships from & sold by: ${soldBy}`;
    }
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

    // Primary + secondary delivery lines from the main buy box
    // (e.g. "3 hour delivery for $4.99 or FREE delivery Monday, December 21")
    const deliveryBlock = $("#mir-layout-DELIVERY_BLOCK");
    const deliverySlots = deliveryBlock
      ? ["PRIMARY_DELIVERY_MESSAGE_LARGE", "SECONDARY_DELIVERY_MESSAGE_LARGE"]
          .map((slot) => clean(deliveryBlock.querySelector(`#mir-layout-DELIVERY_BLOCK-slot-${slot}`)?.innerText))
          .filter(Boolean)
          .join(" ")
      : "";
    const delivery =
      deliverySlots ||
      clean(deliveryBlock?.innerText) ||
      text("#deliveryBlockMessage") ||
      "(not found)";

    // Limited-time deal badge (e.g. "Ends tomorrow")
    const deal = text("#dealBadgeSupportingText");

    const seller = getSeller();

    const rating = clean($("#acrPopover")?.getAttribute("title")) || text("#acrPopover .a-icon-alt");
    const reviewCount = text("#acrCustomerReviewText").replace(/[()]/g, "");

    // Selected variant(s), e.g. "Color: Black"
    const variants = [];
    $$("[id^='inline-twister-dim-title-']").forEach((e) => {
      const t = clean(e.innerText);
      if (t && t.includes(":") && !variants.includes(t)) variants.push(t);
    });
    $$("[id^='variation_']").forEach((dim) => {
      const label = clean(dim.querySelector("label")?.innerText).replace(/:$/, "");
      const value = clean(dim.querySelector(".selection")?.innerText);
      const t = label && value ? `${label}: ${value}` : "";
      if (t && !variants.includes(t)) variants.push(t);
    });

    // Stock, list price / discount, coupon, recent sales, review summary
    const availability = text("#availability");
    const listPrice =
      text("#corePriceDisplay_desktop_feature_div .basisPrice .a-offscreen") ||
      text("#corePriceDisplay_desktop_feature_div .a-text-price .a-offscreen") ||
      text("#corePrice_feature_div .a-text-price .a-offscreen");
    const discount = text("#corePriceDisplay_desktop_feature_div .savingsPercentage");
    const coupon =
      text("#promoPriceBlockMessage_feature_div") ||
      text("#couponBadgeRegularVpc") ||
      text("#vpcButton");
    const boughtRecently = text("#social-proofing-faceout-title-tk_bought");
    // "Customers say" AI review summary + most-mentioned topics.
    // Amazon uses obfuscated class names here, so find it by its heading text.
    let customersSay = text("#product-summary p") || text("#product-summary");
    let reviewTopics = "";
    const csHeading = $$("h2, h3").find((h) => clean(h.innerText) === "Customers say");
    if (csHeading) {
      const block = clean(csHeading.parentElement?.innerText || "");
      const m = block.match(/^Customers say\s*(.*?)\s*AI Generated/i);
      if (m) customersSay = m[1];
      const t = block.match(/Select to learn more\s*(.*?)\s*\d+ customers mention/i);
      if (t) reviewTopics = t[1];
    }

    const bullets = $$("#feature-bullets li span.a-list-item, #feature-bullets li")
      .map((e) => clean(e.innerText))
      .filter((t, i, arr) => t && arr.indexOf(t) === i);

    const specs = [];
    const seen = new Set();
    const addSpec = (k, v) => {
      k = clean(k).replace(/:$/, "");
      // Skip rows that duplicate other fields or are noise
      if (/^(Customer Reviews|Best Sellers Rank|Amazon\.com Return Policy|Product Warranty|Feedback)/i.test(k)) return;
      v = clean(v);
      if (!k || !v || seen.has(k)) return;
      seen.add(k);
      specs.push(`${k}: ${v}`);
    };
    $$(
      "#productOverview_feature_div tr, #poExpander tr, " +
        "#prodDetails tr, table.prodDetTable tr, " +
        "[id^='productDetails_expanderTables'] tr, " +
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
      variants.length ? `VARIANT: ${variants.join(" | ")}` : "",
      `PRICE: ${price}${listPrice && listPrice !== price ? ` (list ${listPrice}${discount ? `, ${discount}` : ""})` : ""}`,
      deal ? `DEAL: Limited time deal (${deal})` : "",
      coupon ? `COUPON: ${coupon}` : "",
      availability ? `AVAILABILITY: ${availability}` : "",
      `DELIVERY: ${delivery}`,
      `SELLER: ${seller}`,
      rating || reviewCount ? `RATING: ${rating}${reviewCount ? ` (${reviewCount})` : ""}` : "",
      boughtRecently ? `RECENT SALES: ${boughtRecently}` : "",
      customersSay ? `\nCUSTOMERS SAY:\n${customersSay}` : "",
      reviewTopics ? `REVIEW TOPICS: ${reviewTopics}` : "",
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