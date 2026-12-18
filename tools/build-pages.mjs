// Builds the stand-alone pages Google can index, from the live store data in Firebase:
//   products/index.html            list of every visible product
//   products/<slug>/index.html     one page per visible product
//   faq/index.html                 FAQ
//   shipping/index.html            shipping, payment and returns
//   sitemap.xml                    all of the above + the home page
//   images/p/<slug>.jpg            each product's first photo
//
// Run:  node tools/build-pages.mjs        (Node 18+, no installs needed)
// A GitHub Action (.github/workflows/build-pages.yml) runs this daily and after Admin edits are made,
// so product pages follow what Admin shows. Prices and stock also refresh live on each page.
//
// Wording for policies lives in POLICY below; edit it there and re-run.

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://" + (existsSync(join(ROOT, "CNAME")) ? readFileSync(join(ROOT, "CNAME"), "utf8").trim() : "spartanbio-labs.com");
const API_KEY = "AIzaSyB0p79ljDiBWzE9Pv0xJxQYg4nYOMMLFig";     // same public web key the store uses (read-only by rules)
const FS = "https://firestore.googleapis.com/v1/projects/spartan-ops/databases/(default)/documents";

// ---------- Policies (owner: change these words any time, then re-run) ----------
const POLICY = {
  processing: "Orders ship within 1–2 business days after payment is confirmed.",
  delivery: "UPS Standard usually takes 1–5 business days within the continental US.",
  where: "We ship within the United States only.",
  tracking: "Once your order ships, we send the UPS tracking number to you on WhatsApp.",
  damaged: "If a package arrives damaged, or an item is wrong or missing, message us on WhatsApp within 7 days of delivery with a photo of the package and vials. We will send a replacement or refund that item.",
  lost: "If tracking shows no movement for 7 business days, message us and we will open a claim with UPS and make it right.",
  returns: "Because these are research materials, we cannot take back opened vials or vials that have left our hands in good condition. Sealed, unopened orders can be returned within 14 days of delivery for a refund of the product price; return shipping is paid by the buyer.",
  cancel: "You can cancel any time before your order ships, and any payment is refunded in full.",
  refunds: "Refunds go back the way you paid (Zelle, crypto or card) within 5 business days of approval.",
};

// ---------- Firestore REST helpers ----------
function val(v){
  if (!v) return undefined;
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("mapValue" in v) return obj(v.mapValue.fields || {});
  return undefined;
}
function obj(fields){ const o = {}; for (const k in fields) o[k] = val(fields[k]); return o; }
async function get(path){
  const r = await fetch(`${FS}/${path}${path.includes("?") ? "&" : "?"}key=${API_KEY}`);
  if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`);
  return r.json();
}
async function list(coll){
  const out = []; let token = "";
  do {
    const d = await get(`${coll}?pageSize=300${token ? "&pageToken=" + encodeURIComponent(token) : ""}`);
    for (const x of d.documents || []) out.push({ _id: x.name.split("/").pop(), ...obj(x.fields || {}) });
    token = d.nextPageToken || "";
  } while (token);
  return out;
}

// ---------- small helpers ----------
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
const money = n => "$" + (Math.round(n * 100) / 100).toFixed(Number.isInteger(+n) ? 0 : 2);
const slugify = s => String(s).toLowerCase().replace(/\+/g, " plus ").replace(/[()]/g, " ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
const fmtPhone = n => { const d = String(n).replace(/\D/g, ""); return d.length === 11 && d[0] === "1" ? `+1 (${d.slice(1,4)}) ${d.slice(4,7)}-${d.slice(7)}` : "+" + d; };
const pct = x => Math.round((+x || 0) * 100);
const today = new Date().toISOString().slice(0, 10);
const changed = new Set();      // pages whose content is new or different this run (for sitemap lastmod)
function write(rel, content){ if (same(rel, content)) return; const f = join(ROOT, rel); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, content); changed.add(rel); }
function same(rel, content){ try { return readFileSync(join(ROOT, rel), "utf8") === content; } catch (e) { return false; } }

// ---------- data ----------
const settings = obj((await get("store/settings")).fields || {});
const WA = String(settings.whatsapp || "12089571737").replace(/\D/g, "");
const SHIPPING = Number.isFinite(+settings.shipping) ? +settings.shipping : 25;
const DISC = settings.payDiscount || { Zelle: 0.1, Crypto: 0.1, Card: 0 };
const DEFAULT_FORM = settings.defaultForm || "Lyophilized powder, single vial";
const DEFAULT_TESTED = settings.defaultTested || "Third-party tested by lot · COA included";
const CATS = Array.isArray(settings.categories) ? settings.categories : [];

const raw = await list("storeProducts");
const coas = (await list("storeCoas")).filter(c => c.lot && c.result !== "fail");

const products = raw.filter(d => d && !d.hidden && d.name)
  .map(d => {
    const facts = {}; (Array.isArray(d.facts) ? d.facts : []).forEach(x => { if (x && x.k) facts[x.k] = x.v || ""; });
    return { id: d._id, cat: d.cat || "", name: d.name, spec: d.spec || "", price: +d.price || 0, desc: d.desc || "", facts,
      form: d.form || DEFAULT_FORM, tested: d.tested || DEFAULT_TESTED, order: +d.order || 999,
      status: d.status || (d.soldOut ? "soldout" : "available"), photos: Array.isArray(d.photos) ? d.photos : [], photo: d.photo };
  })
  .sort((a, b) => (CATS.indexOf(a.cat) + 1 || 99) - (CATS.indexOf(b.cat) + 1 || 99) || a.order - b.order);

// Slugs are kept once given (products/slugs.json), so a renamed product keeps its address.
const SLUGS_FILE = "products/slugs.json";
const slugs = existsSync(join(ROOT, SLUGS_FILE)) ? JSON.parse(readFileSync(join(ROOT, SLUGS_FILE), "utf8")) : {};
const used = new Set(Object.values(slugs));
for (const p of products){
  if (!slugs[p.id]){
    let s = slugify(`${p.name} ${p.spec}`) || slugify(p.id), base = s, i = 2;
    while (used.has(s)) s = `${base}-${i++}`;
    slugs[p.id] = s; used.add(s);
  }
  p.slug = slugs[p.id];
  p.url = `${SITE}/products/${p.slug}/`;
  p.lots = coas.filter(c => c.productId === p.id).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
}

// First photo of each product -> images/p/<slug>.jpg (from Admin uploads; falls back to images/<id>.jpg in the repo)
for (const p of products){
  p.img = "";
  const first = p.photos.find(x => x && x.k);
  if (first){
    try {
      const d = obj((await get(`storeImages/${encodeURIComponent(first.k)}`)).fields || {});
      const m = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/.exec(d.data || "");
      if (m){
        const ext = m[1] === "png" ? "png" : m[1] === "webp" ? "webp" : "jpg";
        const rel = `images/p/${p.slug}.${ext}`, buf = Buffer.from(m[2], "base64");
        let old = null; try { old = readFileSync(join(ROOT, rel)); } catch (e) {}
        if (!old || !old.equals(buf)) writeFileSync((mkdirSync(join(ROOT, "images/p"), { recursive: true }), join(ROOT, rel)), buf);
        p.img = rel;
      }
    } catch (e) { console.warn("photo", p.id, e.message); }
  }
  const repoImg = p.photos.find(x => x && x.repo)?.repo || `images/${p.id}.jpg`;
  if (!p.img && existsSync(join(ROOT, repoImg))) p.img = repoImg;
}

// ---------- page frame ----------
const NAV = [["/products/", "Products"], ["/#coa", "COA Library"], ["/faq/", "FAQ"], ["/shipping/", "Shipping"]];
function page({ path, title, description, image, jsonld, body, current }){
  const canon = SITE + path, img = image ? `${SITE}/${image}` : `${SITE}/images/share.jpg`;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${canon}">
<meta name="robots" content="index, follow, max-image-preview:large">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Spartan Biolabs">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${canon}">
<meta property="og:image" content="${img}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${img}">
<script type="application/ld+json">
${JSON.stringify(jsonld, null, 1).replace(/</g, "\\u003c")}
</script>
<link rel="icon" type="image/png" sizes="192x192" href="/images/helmet-192.png">
<link rel="apple-touch-icon" href="/images/helmet-512.png">
<meta name="theme-color" content="#f6f4ef">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/assets/pages.css">
</head>
<body class="locked">
<!-- This page is generated by tools/build-pages.mjs. Edit that file, not this one. -->
<div class="gate" id="gate" role="dialog" aria-modal="true" aria-labelledby="gateT">
  <div class="modal">
    <img src="/images/logo.png" alt="Spartan Biolabs">
    <h3 id="gateT">Research Use Only — Important Notice</h3>
    <p>All products offered by Spartan Biolabs are intended strictly for laboratory research use only. Products are not intended for human or veterinary use, consumption, clinical use, diagnostic purposes, or therapeutic applications.</p>
    <p>By purchasing from Spartan Biolabs, the purchaser accepts responsibility for ensuring that all products are handled, stored, and used in accordance with applicable laws, regulations, and appropriate laboratory practices.</p>
    <label class="chk"><input type="checkbox" id="gateOk"> I am 21 or older, and I understand and agree to the terms above</label>
    <div class="btns"><button type="button" class="no" id="gateNo">Decline</button><button type="button" class="yes" id="gateYes" disabled>Enter</button></div>
  </div>
</div>
<div class="wrap">
  <header class="top">
    <a class="logo" href="/"><img src="/images/helmet-192.png" alt="" width="38" height="38"><span>SPARTAN BIOLABS</span></a>
    <nav aria-label="Site">${NAV.map(([h, t]) => `<a href="${h}"${h === current ? ' aria-current="page"' : ""}>${t}</a>`).join("")}</nav>
  </header>
${body}
  <footer>
    <nav aria-label="Footer"><a href="/">Shop</a><a href="/products/">All products</a><a href="/#coa">COA Library</a><a href="/#reviews">Reviews</a><a href="/faq/">FAQ</a><a href="/shipping/">Shipping &amp; returns</a></nav>
    <p>Every Spartan Biolabs peptide lot is independently verified by a third-party laboratory.</p>
    <p><a href="https://wa.me/${WA}" target="_blank" rel="noopener">WhatsApp: ${fmtPhone(WA)}</a></p>
    <p class="ruo-line">Research Use Only. Not for human or veterinary use.</p>
  </footer>
</div>
<script>
(function(){
  var K = "spartan_ruo_ok", g = document.getElementById("gate");
  function open(){ g.hidden = true; document.body.classList.remove("locked"); }
  try { if (sessionStorage.getItem(K) === "1") open(); } catch (e) {}
  document.getElementById("gateOk").onchange = function(){ document.getElementById("gateYes").disabled = !this.checked; };
  document.getElementById("gateYes").onclick = function(){ try { sessionStorage.setItem(K, "1"); } catch (e) {} open(); };
  document.getElementById("gateNo").onclick = function(){ if (history.length > 1) history.back(); else location.href = "https://www.google.com"; };
})();
</script>
</body>
</html>
`;
}

const ORG = { "@type": "Organization", "@id": `${SITE}/#org`, name: "Spartan Biolabs", url: `${SITE}/` };
const crumbs = items => ({ "@type": "BreadcrumbList", itemListElement: items.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: url })) });
const statusChip = s => s === "soldout" ? `<span class="chip out">Sold out</span>` : s === "soon" ? `<span class="chip soon">Coming soon</span>` : `<span class="chip">In stock</span>`;
const avail = s => s === "soldout" ? "https://schema.org/OutOfStock" : s === "soon" ? "https://schema.org/PreOrder" : "https://schema.org/InStock";
const discLine = () => {
  const d = Object.entries(DISC).filter(([, v]) => +v > 0).map(([k]) => k);
  return d.length ? `${pct(DISC[d[0]])}% off when you pay with ${d.join(" or ")}` : "";
};
const fullName = p => `${p.name}${p.spec ? " " + p.spec : ""}`;

// ---------- product pages ----------
const written = [];
for (const p of products){
  const facts = { ...p.facts, "Form": p.form, "Verification": p.tested };
  const name = fullName(p);
  const desc = `${name}: ${p.desc} Third-party tested, COA by lot number. Research use only.`.replace(/\s+/g, " ");
  const lotsHtml = p.lots.length
    ? `<div class="lots">${p.lots.map(c => `<a class="lot" href="/#coa/${encodeURIComponent(c.lot)}"><span><b>${esc(c.lot)}</b><small>${[c.date ? "Tested " + esc(c.date) : "", c.purity ? "Purity " + esc(c.purity) + "%" : ""].filter(Boolean).join(" · ")}</small></span><span class="pass">View COA →</span></a>`).join("")}</div>`
    : `<p class="lead">The certificate for each lot is posted in the <a href="/#coa">COA Library</a> as soon as testing is complete, and a copy ships in every box.</p>`;
  const others = products.filter(x => x.cat === p.cat && x.id !== p.id);
  const body = `
  <main>
    <div class="crumbs"><a href="/">Home</a> › <a href="/products/">Products</a> › ${esc(p.cat)}</div>
    <div class="pd">
      <div class="pd-img">${p.img ? `<img src="/${p.img}" alt="${esc(name)} research peptide vial" width="800" height="800">` : `<span class="noimg">Photo coming soon</span>`}</div>
      <div>
        <div class="cat">${esc(p.cat)}</div>
        <h1>${esc(p.name)}</h1>
        <div class="spec">${esc(p.spec)}</div>
        <div class="price"><span id="price">${money(p.price)}</span><span id="chip">${statusChip(p.status)}</span></div>
        <div class="paynote">${esc(discLine())}${discLine() ? " · " : ""}${money(SHIPPING)} flat-rate UPS shipping</div>
        <p>${esc(p.desc)}</p>
        <div class="ctas">
          <a class="cta gold block" id="buy" href="/#p/${encodeURIComponent(p.id)}">${p.status === "available" ? "Order on the store" : "See it on the store"}</a>
          <a class="cta block" href="https://wa.me/${WA}?text=${encodeURIComponent("Hi, I have a question about " + name)}" target="_blank" rel="noopener">Ask on WhatsApp</a>
        </div>
      </div>
    </div>
    <h2>Product details</h2>
    <div class="facts">${Object.entries(facts).map(([k, v]) => `<div><span>${esc(k)}</span><span>${esc(v)}</span></div>`).join("")}</div>
    <h2>Certificates of analysis</h2>
    ${lotsHtml}
    <div class="ruo"><b>Research use only</b>${esc(name)} is sold strictly for laboratory research. It is not for human or veterinary use, and we cannot give advice on using it outside the lab.</div>
    ${others.length ? `<h2>More in ${esc(p.cat)}</h2><div class="grid">${others.map(card).join("")}</div>` : ""}
    <div class="more"><a href="/faq/">Questions? Read the FAQ</a><a href="/shipping/">Shipping, payment &amp; returns</a></div>
  </main>
  <script>
  // Price and stock straight from the store, in case they changed since this page was built.
  fetch(${JSON.stringify(`${FS}/storeProducts/${encodeURIComponent(p.id)}?key=${API_KEY}`)}).then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
    if (!d || !d.fields) return; var f = d.fields, s = f.status && f.status.stringValue, pr = f.price && (f.price.integerValue || f.price.doubleValue);
    if (f.hidden && f.hidden.booleanValue) s = "soldout";
    if (pr) document.getElementById("price").textContent = "$" + (+pr % 1 ? (+pr).toFixed(2) : +pr);
    if (s) document.getElementById("chip").innerHTML = s === "soldout" ? '<span class="chip out">Sold out</span>' : s === "soon" ? '<span class="chip soon">Coming soon</span>' : '<span class="chip">In stock</span>';
    if (s && s !== "available") document.getElementById("buy").textContent = "See it on the store";
  }).catch(function(){});
  </script>`;
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "Product", "@id": p.url + "#product", name, sku: p.id, category: p.cat, description: `${p.desc} For laboratory research use only. Not for human or veterinary use.`,
      ...(p.img ? { image: `${SITE}/${p.img}` } : {}), brand: { "@type": "Brand", name: "Spartan Biolabs" },
      offers: { "@type": "Offer", url: p.url, priceCurrency: "USD", price: p.price.toFixed(2), availability: avail(p.status), itemCondition: "https://schema.org/NewCondition", seller: { "@id": `${SITE}/#org` } } },
    crumbs([["Home", `${SITE}/`], ["Products", `${SITE}/products/`], [name, p.url]]), ORG ] };
  const rel = `products/${p.slug}/index.html`;
  write(rel, page({ path: `/products/${p.slug}/`, title: `${name} | Third-Party Tested, COA by Lot | Spartan Biolabs`, description: desc.length > 160 ? desc.slice(0, 157).replace(/\s+\S*$/, "") + "…" : desc, image: p.img, jsonld, body, current: "/products/" }));
  written.push(rel);
}
function card(p){
  return `<a class="card" href="/products/${p.slug}/"><div class="im">${p.img ? `<img src="/${p.img}" alt="${esc(fullName(p))}" loading="lazy" width="400" height="400">` : ""}</div><div class="tx"><b>${esc(p.name)}</b><small>${esc(p.spec)}</small><div class="pr">${money(p.price)}${p.status !== "available" ? statusChip(p.status) : ""}</div></div></a>`;
}

// Remove pages of products that are gone or hidden (their slugs are kept for if they come back).
const live = new Set(products.map(p => p.slug));
for (const d of existsSync(join(ROOT, "products")) ? readdirSync(join(ROOT, "products"), { withFileTypes: true }) : [])
  if (d.isDirectory() && !live.has(d.name)) rmSync(join(ROOT, "products", d.name), { recursive: true });
write(SLUGS_FILE, JSON.stringify(slugs, null, 2) + "\n");

// ---------- product list ----------
{
  const cats = [...new Set(products.map(p => p.cat))];
  const body = `
  <main>
    <div class="crumbs"><a href="/">Home</a> › Products</div>
    <h1>Research Peptides</h1>
    <p class="lead">Every lot is tested by an independent lab, and its certificate of analysis is posted in the <a href="/#coa">COA Library</a>. ${esc(discLine())}${discLine() ? ". " : ""}${money(SHIPPING)} flat-rate UPS shipping.</p>
    ${cats.map(c => `<h2>${esc(c)}</h2><div class="grid">${products.filter(p => p.cat === c).map(card).join("")}</div>`).join("\n    ")}
    <div class="ruo"><b>Research use only</b>All products are sold strictly for laboratory research. Not for human or veterinary use.</div>
  </main>`;
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${SITE}/products/#page`, name: "Research Peptides | Spartan Biolabs", url: `${SITE}/products/`,
      mainEntity: { "@type": "ItemList", itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: p.url, name: fullName(p) })) } },
    crumbs([["Home", `${SITE}/`], ["Products", `${SITE}/products/`]]), ORG ] };
  write("products/index.html", page({ path: "/products/", title: "Research Peptides | Third-Party Tested, COA by Lot | Spartan Biolabs",
    description: `Browse ${products.length} research-use-only peptides and supplies. Every lot is independently tested with a certificate of analysis. Flat-rate UPS shipping.`, jsonld, body, current: "/products/" }));
}

// ---------- FAQ ----------
const discNames = Object.entries(DISC).filter(([, v]) => +v > 0).map(([k]) => k);
const FAQ = [
  ["Ordering & payment", [
    ["How do I place an order?", `<p>Add products on the <a href="/#catalog">Shop</a> tab, tap <b>Review Order</b>, fill in your shipping details and tap <b>Place Order</b>. Your order opens in WhatsApp, ready to send. We reply with a confirmed quote and payment details.</p>`],
    ["Do I need an account?", `<p>No. There are no accounts and no passwords. Your order goes to us on WhatsApp, and a PDF copy stays on your device under <b>My orders</b>.</p>`],
    ["Which payment methods do you take?", `<p>Zelle, crypto and card. ${discNames.length ? `Paying with ${discNames.join(" or ")} takes ${pct(DISC[discNames[0]])}% off your order.` : ""} Payment details come with your quote on WhatsApp.</p>`],
    ["Do you offer bulk pricing?", `<p>Yes. Message us on WhatsApp with the products and amounts you need and we will quote you.</p>`],
    ["Can I change or cancel my order?", `<p>${esc(POLICY.cancel)} Just message us on WhatsApp.</p>`],
  ]],
  ["Shipping", [
    ["How much is shipping?", `<p>A flat ${money(SHIPPING)} per order, sent UPS Standard.</p>`],
    ["When will my order ship?", `<p>${esc(POLICY.processing)} ${esc(POLICY.delivery)}</p>`],
    ["How do I track my order?", `<p>${esc(POLICY.tracking)}</p>`],
    ["Do you ship internationally?", `<p>${esc(POLICY.where)}</p>`],
    ["What if my package arrives damaged?", `<p>${esc(POLICY.damaged)} See <a href="/shipping/">Shipping, payment &amp; returns</a> for the full policy.</p>`],
  ]],
  ["Testing & COAs", [
    ["Are your products tested?", `<p>Yes. Every peptide lot is sent to an independent, third-party laboratory before it is sold. The lab checks identity and purity, and for most lots the amount of peptide in the vial.</p>`],
    ["How do I find the COA for my vial?", `<p>Find the lot number printed on your vial label, then enter it in the <a href="/#coa">COA Library</a>. You can also browse every certificate there, or open the certificates for one product from its <a href="/products/">product page</a>.</p>`],
    ["What does purity mean on a COA?", `<p>Purity is the share of the sample that is the target peptide, measured by HPLC (high-performance liquid chromatography). A purity of 99.8% means 99.8% of what the lab measured was the listed compound.</p>`],
    ["Does a COA come with my order?", `<p>Yes. A copy of the certificate for your lot is included in every box, and it stays in the COA Library online.</p>`],
  ]],
  ["Products", [
    ["What does “research use only” mean?", `<p>Our products are sold only for laboratory and in-vitro research. They are not for human or veterinary use, not food or supplements, and not drugs. You must be 21 or older to buy.</p>`],
    ["Can you tell me how to use a product?", `<p>No. Because our products are for research use only, we cannot give dosing, usage or health advice. Each product page lists published research areas only.</p>`],
    ["What form do the peptides come in?", `<p>Most peptides ship as ${esc(DEFAULT_FORM.toLowerCase())}. The form for each product is listed on its <a href="/products/">product page</a>.</p>`],
    ["How should vials be stored?", `<p>Keep sealed vials cool, dry and away from light. For storage longer than a few weeks, standard lab practice is a refrigerator or freezer. Let a cold vial reach room temperature before opening it, so moisture doesn't collect inside.</p>`],
  ]],
  ["Reviews", [
    ["Are the reviews real?", `<p>Yes. A review can only be left with the order number of a real order that has shipped, once per order, and our team checks each one before it counts. See them on the <a href="/#reviews">Reviews</a> tab.</p>`],
  ]],
];
{
  const body = `
  <main>
    <div class="crumbs"><a href="/">Home</a> › FAQ</div>
    <h1>Frequently Asked Questions</h1>
    <p class="lead">Can't find your answer? <a href="https://wa.me/${WA}" target="_blank" rel="noopener">Message us on WhatsApp</a>.</p>
    <div class="toc">${FAQ.map(([s]) => `<a href="#${slugify(s)}">${esc(s)}</a>`).join("")}</div>
    ${FAQ.map(([s, qs]) => `<h2 id="${slugify(s)}">${esc(s)}</h2>\n    ${qs.map(([q, a]) => `<details class="q"><summary>${esc(q)}</summary><div class="a">${a}</div></details>`).join("\n    ")}`).join("\n    ")}
    <div class="ruo"><b>Research use only</b>All products are sold strictly for laboratory research. Not for human or veterinary use.</div>
  </main>`;
  const strip = h => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "FAQPage", "@id": `${SITE}/faq/#page`, url: `${SITE}/faq/`, mainEntity: FAQ.flatMap(([, qs]) => qs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: strip(a) } }))) },
    crumbs([["Home", `${SITE}/`], ["FAQ", `${SITE}/faq/`]]), ORG ] };
  write("faq/index.html", page({ path: "/faq/", title: "FAQ | Ordering, Shipping, COAs | Spartan Biolabs",
    description: "Answers on ordering, payment, shipping, tracking, certificates of analysis and storage for Spartan Biolabs research peptides.", jsonld, body, current: "/faq/" }));
}

// ---------- Shipping, payment & returns ----------
{
  const body = `
  <main>
    <div class="crumbs"><a href="/">Home</a> › Shipping, payment &amp; returns</div>
    <h1>Shipping, Payment &amp; Returns</h1>
    <p class="lead">Last updated ${today}. Questions? <a href="https://wa.me/${WA}" target="_blank" rel="noopener">Message us on WhatsApp</a>.</p>

    <h2 id="shipping">Shipping</h2>
    <div class="box">
      <ul class="plain">
        <li><b>Cost:</b> a flat ${money(SHIPPING)} per order, UPS Standard.</li>
        <li><b>When it ships:</b> ${esc(POLICY.processing)}</li>
        <li><b>Delivery time:</b> ${esc(POLICY.delivery)}</li>
        <li><b>Where we ship:</b> ${esc(POLICY.where)}</li>
        <li><b>Tracking:</b> ${esc(POLICY.tracking)}</li>
      </ul>
    </div>

    <h2 id="payment">Payment</h2>
    <div class="box">
      <ul class="plain">
        <li><b>Methods:</b> Zelle, crypto and card.</li>
        ${discNames.length ? `<li><b>Discount:</b> ${pct(DISC[discNames[0]])}% off your order when you pay with ${discNames.join(" or ")}.</li>` : ""}
        <li><b>How it works:</b> after you send your order on WhatsApp, we reply with a confirmed quote and payment details. Your order ships once payment is received.</li>
      </ul>
    </div>

    <h2 id="returns">Returns &amp; refunds</h2>
    <div class="box">
      <h3>Damaged, wrong or missing items</h3><p>${esc(POLICY.damaged)}</p>
      <h3>Lost packages</h3><p>${esc(POLICY.lost)}</p>
      <h3>Returns</h3><p>${esc(POLICY.returns)}</p>
      <h3>Cancellations</h3><p>${esc(POLICY.cancel)}</p>
      <h3>Refunds</h3><p>${esc(POLICY.refunds)}</p>
    </div>

    <h2 id="terms">Research use only</h2>
    <div class="box">
      <p>All products are intended strictly for laboratory research use only. They are not intended for human or veterinary use, consumption, clinical use, diagnostic purposes, or therapeutic applications. Buyers must be 21 or older.</p>
      <p>By purchasing, the buyer accepts responsibility for handling, storing and using all products in line with applicable laws, regulations and appropriate laboratory practices. Spartan Biolabs makes no representations about the suitability of its products for any purpose outside of laboratory research.</p>
    </div>
    <div class="more"><a href="/faq/">Read the FAQ</a><a href="/products/">Browse products</a></div>
  </main>`;
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebPage", "@id": `${SITE}/shipping/#page`, url: `${SITE}/shipping/`, name: "Shipping, Payment & Returns", dateModified: today, publisher: { "@id": `${SITE}/#org` } },
    crumbs([["Home", `${SITE}/`], ["Shipping, payment & returns", `${SITE}/shipping/`]]), ORG ] };
  const html = page({ path: "/shipping/", title: "Shipping, Payment & Returns | Spartan Biolabs",
    description: `Flat ${money(SHIPPING)} UPS shipping, payment by Zelle, crypto or card, and our policy for damaged, lost and returned orders.`, jsonld, body, current: "/shipping/" });
  // keep the old date when nothing else changed, so the page isn't rewritten every day
  const prev = (() => { try { return readFileSync(join(ROOT, "shipping/index.html"), "utf8"); } catch (e) { return ""; } })();
  const m = /Last updated (\d{4}-\d{2}-\d{2})/.exec(prev);
  const keep = m && html.replaceAll(today, m[1]);
  write("shipping/index.html", keep && same("shipping/index.html", keep) ? keep : html);
}

// ---------- sitemap ----------
{
  const prev = (() => { try { return readFileSync(join(ROOT, "sitemap.xml"), "utf8"); } catch (e) { return ""; } })();
  const lastmodOf = loc => (new RegExp(`<loc>${loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}</loc>\\s*<lastmod>([^<]+)</lastmod>`).exec(prev) || [])[1];
  const entry = (loc, img, changed) => `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${changed ? today : lastmodOf(loc) || today}</lastmod>${img ? `\n    <image:image><image:loc>${img}</image:loc></image:image>` : ""}\n  </url>`;
  const changedFiles = changed;
  const urls = [
    entry(`${SITE}/`, `${SITE}/images/share.jpg`, false),
    entry(`${SITE}/products/`, "", changedFiles.has("products/index.html")),
    ...products.map(p => entry(p.url, p.img ? `${SITE}/${p.img}` : "", changedFiles.has(`products/${p.slug}/index.html`))),
    entry(`${SITE}/faq/`, "", changedFiles.has("faq/index.html")),
    entry(`${SITE}/shipping/`, "", changedFiles.has("shipping/index.html")),
  ];
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n`);
}

console.log(`Built ${products.length} product pages, products list, FAQ, shipping page and sitemap for ${SITE}`);
