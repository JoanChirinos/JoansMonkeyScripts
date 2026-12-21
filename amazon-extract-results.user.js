// ==UserScript==
// @name         Amazon: Extract Results
// @namespace    https://github.com/JoanChirinos/JoansMonkeyScripts
// @version      1.0.1
// @updateURL    https://raw.githubusercontent.com/JoanChirinos/JoansMonkeyScripts/main/amazon-extract-results.user.js
// @downloadURL  https://raw.githubusercontent.com/JoanChirinos/JoansMonkeyScripts/main/amazon-extract-results.user.js
// @description  Adds a button to Amazon search results pages that copies a compact, numbered summary of every result (price, rating, sales, badges, delivery, sponsored flag) to the clipboard.
// @match        https://www.amazon.com/s?*
// @match        https://www.amazon.com/s/*
// @grant        GM_setClipboard
// @run-at       document-idle
// ==/UserScript==

(function () {
  "use strict";

  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const clean = (s) => (s || "").replace(/[\u200e\u200f]/g, "").replace(/\s+/g, " ").trim();
  const textIn = (root, sel) => clean(root.querySelector(sel)?.innerText);
  const match = (str, re) => (str.match(re) || [])[1] || "";

  function extractResult(r) {
    const asin = r.getAttribute("data-asin");
    const all = clean(r.innerText);

    // Some listings split brand and product name into separate h2s; join them.
    let title = [...r.querySelectorAll("h2")]
      .map((h) => clean(h.innerText))
      .filter(Boolean)
      .filter((t, i, arr) => arr.indexOf(t) === i)
      .join(" ");
    if (title.length > 150) title = title.slice(0, 150).replace(/\s+\S*$/, "") + "…";
    const sponsored = !!r.querySelector(".puis-sponsored-label-text");

    // Prices
    const priceBox = r.querySelector("[data-cy='price-recipe']") || r;
    const priceText = clean(priceBox.innerText);
    const price = textIn(priceBox, ".a-price:not(.a-text-price) .a-offscreen");
    const refPrice = (priceText.match(/(List|Typical|Was):\s*(\$[\d.,]+)/) || []).slice(1).join(" ");
    const unitMatch = priceText.match(/\(\s*(\$[\d.,]+)(?:\s*\$[\d.,]+)?\s*\/\s*([A-Za-z ]+?)\s*\)/);
    const unitPrice = unitMatch ? `${unitMatch[1]}/${unitMatch[2]}` : "";

    // Rating, review count, recent sales
    const ratingLabel = r.querySelector("[aria-label*='out of 5 stars']")?.getAttribute("aria-label") || "";
    const rating = match(ratingLabel, /([\d.]+) out of 5/);
    const reviewsText = textIn(r, "[data-cy='reviews-block']") || all;
    const reviewCount = match(reviewsText, /\(([\d.,]+[KM]?)\)/);
    const bought = match(all, /([\d.,]+[KM]?\+? bought in past month)/);

    // Badges (Overall Pick, Best Seller, Amazon's Choice, deals)
    const badges = [];
    let deal = "";
    $$(
      ".a-badge-text, [data-component-type='s-status-badge-component'] span, span.a-color-inverse.a-nowrap",
      r
    ).forEach((e) => {
      const t = clean(e.innerText);
      if (!t || badges.includes(t) || t.length > 40) return;
      if (/^Ends |deal/i.test(t)) {
        if (!deal || /^Ends /.test(t)) deal = t;
      } else badges.push(t);
    });
    if (/^Ends in$/i.test(deal)) deal = "Ends soon"; // live countdown text isn't in the page
    if (/Amazon's Choice/.test(all) && !badges.some((b) => /Amazon's Choice/.test(b))) {
      badges.unshift("Amazon's Choice");
    }
    if (/Small Business/.test(all) && !badges.includes("Small Business")) badges.push("Small Business");

    // Coupons and promos
    const couponBox = textIn(r, "[data-component-type='s-coupon-component']");
    const couponSaving = match(couponBox, /Saving\s*(\$[\d.,]+)/);
    const coupon =
      (couponSaving ? `saves ${couponSaving} at checkout` : "") ||
      textIn(r, ".s-coupon-unclipped") ||
      match(all, /(Save \$?[\d.]+%? with coupon)/i);
    const promo = match(all, /((?:Prime Savings )?Save \d+% on \d+ select item\(s\))/);

    // Delivery and stock
    const stock = match(all, /(Only \d+ left in stock[^.]*)/);
    const delivery = textIn(r, "[data-cy='delivery-recipe']")
      .replace(/Only \d+ left in stock[^.]*\.?/g, "")
      .replace(/Arrives with upcoming delivery|Arrives before Christmas|Arrives before [A-Z][a-z]+ \d+/g, "")
      .replace(/^(Today|Tomorrow|Two-Day|Overnight)\s*(?=FREE|\$)/, "")
      .replace(/\s+/g, " ")
      .trim();

    const inCarousel =
      !r.matches("[data-component-type='s-search-result']") &&
      !!r.closest("[data-component-type='s-searchgrid-carousel']");

    return {
      asin, title, sponsored, inCarousel, price, refPrice, unitPrice, rating, reviewCount,
      bought, badges, deal, coupon, promo, delivery, stock,
    };
  }

  function format(items) {
    const query =
      clean(document.querySelector("#twotabsearchtextbox")?.value) ||
      new URLSearchParams(location.search).get("k") ||
      "";
    const page = new URLSearchParams(location.search).get("page") || "1";

    const lines = [`AMAZON SEARCH: "${query}" (page ${page}, ${items.length} results)`, ""];

    items.forEach((it, i) => {
      const tags = [it.sponsored ? "[SPONSORED]" : "", it.inCarousel ? "[CAROUSEL]" : ""].filter(Boolean).join(" ");
      lines.push(`${i + 1}. ${tags ? tags + " " : ""}${it.title}`);

      const priceBits = [it.price || "(no price)"];
      if (it.refPrice) priceBits.push(`(${it.refPrice})`);
      if (it.unitPrice) priceBits.push(`· ${it.unitPrice}`);
      const stats = [priceBits.join(" ")];
      if (it.rating) stats.push(`★${it.rating}${it.reviewCount ? ` (${it.reviewCount})` : ""}`);
      if (it.bought) stats.push(it.bought.replace(" in past month", "/mo"));
      lines.push(`   ${stats.join(" | ")}`);

      const extras = [];
      if (it.badges.length) extras.push(`Badges: ${it.badges.join(", ")}`);
      if (it.deal) extras.push(`Deal: ${it.deal}`);
      if (it.coupon) extras.push(`Coupon: ${it.coupon}`);
      if (it.promo) extras.push(`Promo: ${it.promo}`);
      if (extras.length) lines.push(`   ${extras.join(" | ")}`);

      const ship = [it.delivery, it.stock].filter(Boolean).join(" · ");
      if (ship) lines.push(`   ${ship}`);

      lines.push(`   https://www.amazon.com/dp/${it.asin}`, "");
    });

    return lines.join("\n").trim();
  }

  function extractAll() {
    const seen = new Set();
    const items = [];
    // Main results plus product grids/carousels mixed into the page
    $$("div[data-component-type='s-search-result'][data-asin], div.s-result-item[data-asin]").forEach((r) => {
      const asin = r.getAttribute("data-asin");
      if (!asin || seen.has(asin) || !r.querySelector("h2")) return;
      seen.add(asin);
      items.push(extractResult(r));
    });
    return format(items);
  }

  // Floating button
  const btn = document.createElement("button");
  btn.textContent = "Extract Results";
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
    const out = extractAll();
    GM_setClipboard(out, "text");
    console.log(out);
    const original = btn.textContent;
    btn.textContent = "✅ Copied!";
    setTimeout(() => (btn.textContent = original), 1500);
  });

  document.body.appendChild(btn);
})();