// Gives the store real page addresses Google can read. index.html is the one store app; this script:
//   - writes the FAQ and Shipping & payment content into index.html (between <!--gen:...--> markers)
//   - writes products/slugs.js (product id -> /products/<slug>/), loaded by the store
//   - writes a copy of index.html for each address, with that page's title, description, Google data
//     and content already filled in: products/<slug>/, products/ (Shop), faq/, shipping/
//   - writes the research articles (tools/research/*.mjs) to research/<slug>/ and the list to research/
//   - writes images/p/<slug>.jpg (each product's first photo, for Google and link previews) and sitemap.xml
// The copies are the same app, so the store works the same on every address.
//
// Run:  node tools/build-pages.mjs        (Node 18+, no installs needed)
// A GitHub Action (.github/workflows/build-pages.yml) runs this daily and whenever index.html or this file changes.
//
// Wording for policies lives in POLICY below; edit it there and re-run.

import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, readdirSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://" + (existsSync(join(ROOT, "CNAME")) ? readFileSync(join(ROOT, "CNAME"), "utf8").trim() : "spartanbio-labs.com");
const API_KEY = "AIzaSyB0p79ljDiBWzE9Pv0xJxQYg4nYOMMLFig";     // same public web key the store uses (read-only by rules)
const FS = "https://firestore.googleapis.com/v1/projects/spartan-ops/databases/(default)/documents";

// ---------- Policies (owner: change these words any time, then re-run) ----------
const POLICY = {
  processing: "Orders ship within 1–2 business days after payment is confirmed.",
  delivery: "UPS Standard usually takes 1–5 business days within the continental US.",
  where: "We ship within the United States only.",
  tracking: "Once your order ships, we send you the UPS tracking number by email or phone.",
  damaged: "If a package arrives damaged, or an item is wrong or missing, message us on WhatsApp within 7 days of delivery with a photo of the package and vials. We will send a replacement for that item. We do not give refunds.",
  lost: "If tracking shows no movement for 7 business days, message us and we will open a claim with UPS and send a replacement.",
  cancel: "You can change or cancel your order any time before you pay.",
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
// "Amount" line on product pages follows the size: "20mg" -> "20mg per vial", "10000 IU" -> "10000 IU per vial"
function amountFromSpec(spec){
  const m = /^\s*(\d[\d.,]*)\s*(mg|mcg|µg|g|iu|ml)\b/i.exec(String(spec || ""));
  if (!m) return "";
  const u = m[2].toLowerCase() === "iu" ? " IU" : m[2].toLowerCase() === "µg" ? "mcg" : m[2].toLowerCase();
  return `${m[1]}${u} per vial`;
}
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
const PICKUP = settings.pickup === true, AREA = String(settings.pickupArea || "").trim(), PICK_IN = AREA ? ` in ${AREA}` : "";
const METHODS = PICKUP ? "Zelle and card, or cash if you pick up in person" : "Zelle and card";
const DEFAULT_FORM = settings.defaultForm || "Lyophilized powder, single vial";
const DEFAULT_TESTED = settings.defaultTested || "Third-party tested by lot · COA included";
const CATS = Array.isArray(settings.categories) ? settings.categories : [];

const raw = await list("storeProducts");
const coas = (await list("storeCoas")).filter(c => c.lot && c.result !== "fail");

const products = raw.filter(d => d && !d.hidden && d.name)
  .map(d => {
    const facts = {}; (Array.isArray(d.facts) ? d.facts : []).forEach(x => { if (x && x.k) facts[x.k] = x.v || ""; });
    if ("Amount" in facts && amountFromSpec(d.spec)) facts.Amount = amountFromSpec(d.spec);
    return { id: d._id, cat: d.cat || "", name: d.name, spec: d.spec || "", price: +d.price || 0, desc: d.desc || "", facts,
      form: d.form || DEFAULT_FORM, tested: d.tested || DEFAULT_TESTED, order: +d.order || 999,
      status: d.status || (d.soldOut ? "soldout" : "available"), seoTitle: String(d.seoTitle || "").trim(), seoDesc: String(d.seoDesc || "").trim(), photos: Array.isArray(d.photos) ? d.photos : [], photo: d.photo };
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

// ---------- COA previews: a small picture of page 1 of each certificate -> images/coa/<lot>-v<version>.jpg ----------
// Needs pdftoppm (poppler-utils). Without it, previews are skipped and the site shows none.
const coaThumbs = {};
{
  let hasTool = true; try { execFileSync("pdftoppm", ["-v"], { stdio: "ignore" }); } catch (e) { hasTool = false; console.warn("pdftoppm not found: COA previews skipped"); }
  const dir = join(ROOT, "images/coa"), keep = new Set();
  if (hasTool){
    mkdirSync(dir, { recursive: true });
    const tmp = mkdtempSync(join(tmpdir(), "coa-"));
    for (const c of coas){
      if (!c.file) continue;
      const ver = typeof c.file === "object" ? (c.file.v || 0) + "-" + (c.file.parts || 0) : "r";
      const name = `${slugify(c.lot)}-v${slugify(String(ver))}.jpg`, rel = `images/coa/${name}`;
      keep.add(name);
      if (!existsSync(join(ROOT, rel))){
        try {
          let pdf;
          if (typeof c.file === "string") pdf = readFileSync(join(ROOT, "coas", c.file));
          else {
            const parts = [];
            for (let i = 0; i < (c.file.parts || 0); i++) parts.push(obj((await get(`storeCoaFiles/${encodeURIComponent((c.file.key || c._id) + "_" + i)}`)).fields || {}).data || "");
            pdf = Buffer.from(parts.join(""), "base64");
          }
          const src = join(tmp, "in.pdf"); writeFileSync(src, pdf);
          execFileSync("pdftoppm", ["-jpeg", "-jpegopt", "quality=82", "-f", "1", "-l", "1", "-scale-to-x", "360", "-scale-to-y", "-1", "-singlefile", src, join(tmp, "out")]);
          writeFileSync(join(ROOT, rel), readFileSync(join(tmp, "out.jpg")));
        } catch (e) { console.warn("COA preview", c.lot, e.message); keep.delete(name); continue; }
      }
      coaThumbs[c.lot] = rel;
    }
    rmSync(tmp, { recursive: true, force: true });
    for (const f of readdirSync(dir)) if (!keep.has(f)) rmSync(join(dir, f));   // old versions
  }
}

// ---------- helpers for page copies ----------
const ORG = { "@type": "Organization", "@id": `${SITE}/#org`, name: "Spartan Biolabs", url: `${SITE}/` };
// Google merchant data: flat-rate US shipping (1-2 business days handling, 1-5 transit) and no returns (replacement only, see POLICY)
const SHIP_LD = { "@type": "OfferShippingDetails", shippingRate: { "@type": "MonetaryAmount", value: SHIPPING.toFixed(2), currency: "USD" },
  shippingDestination: { "@type": "DefinedRegion", addressCountry: "US" },
  deliveryTime: { "@type": "ShippingDeliveryTime", handlingTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 2, unitCode: "DAY" }, transitTime: { "@type": "QuantitativeValue", minValue: 1, maxValue: 5, unitCode: "DAY" } } };
const RETURN_LD = { "@type": "MerchantReturnPolicy", applicableCountry: "US", returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted", merchantReturnLink: `${SITE}/shipping/` };
const crumbs = items => ({ "@type": "BreadcrumbList", itemListElement: items.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: url })) });
const avail = s => s === "soldout" ? "https://schema.org/OutOfStock" : s === "soon" ? "https://schema.org/PreOrder" : "https://schema.org/InStock";
const fullName = p => `${p.name}${p.spec ? " " + p.spec : ""}`;
const clip = (s, n = 160) => s.length > n ? s.slice(0, n - 3).replace(/\s+\S*$/, "") + "…" : s;

// ---------- FAQ ----------
const FAQ = [
  ["Ordering & payment", [
    ["How do I place an order?", `<p>Add products on the <a href="/#catalog">Shop</a> tab, tap <b>Review Order</b>, fill in your shipping details and tap <b>Place Order</b>. Your order is sent to us right on the site. We contact you by email or phone with a confirmed quote and payment details.</p>`],
    ["Do I need an account?", `<p>No. There are no accounts and no passwords. Your order goes straight to us from the site, and a PDF copy stays on your device under <b>My orders</b>.</p>`],
    ["Which payment methods do you take?", `<p>${METHODS}. Payment details come with your quote, by email or phone.</p>`],
    ["Do you offer bulk pricing?", `<p>Yes. Message us on WhatsApp with the products and amounts you need and we will quote you.</p>`],
    ["Can I change or cancel my order?", `<p>${esc(POLICY.cancel)} Just message us on WhatsApp.</p>`],
  ]],
  ["Shipping", [
    ["How much is shipping?", `<p>A flat ${money(SHIPPING)} per order, sent UPS Standard.</p>`],
    ...(PICKUP ? [["Can I pick up my order?", `<p>Yes. Choose <b>Local pickup</b> at checkout${esc(PICK_IN ? ` to collect${PICK_IN}` : "")}. It's free, and you can pay by Zelle, card or cash. We send the address and a time after we check your order.</p>`]] : []),
    ["When will my order ship?", `<p>${esc(POLICY.processing)} ${esc(POLICY.delivery)}</p>`],
    ["How do I track my order?", `<p>${esc(POLICY.tracking)}</p>`],
    ["Do you ship internationally?", `<p>${esc(POLICY.where)}</p>`],
    ["What if my package arrives damaged?", `<p>${esc(POLICY.damaged)} See <a href="/shipping/">Shipping &amp; payment</a> for the full policy.</p>`],
  ]],
  ["Testing & COAs", [
    ["Are your products tested?", `<p>Yes. Every peptide lot is sent to an independent, third-party laboratory before it is sold. The lab checks identity and purity and the amount of peptide in the vial, and qualifying products are also screened for endotoxin and heavy metals. If a lot fails, none of it is sold: the whole lot is destroyed. See <a href="/about/">how every lot is verified</a>.</p>`],
    ["How do I find the COA for my vial?", `<p>Find the lot number printed on your vial label, then enter it in the <a href="/#coa">COA Library</a>. You can also browse every certificate there, or open the certificates for one product from its <a href="/products/">product page</a>.</p>`],
    ["What does purity mean on a COA?", `<p>Purity is the share of the sample that is the target peptide, measured by HPLC (high-performance liquid chromatography). A purity of 99.8% means 99.8% of what the lab measured was the listed compound. See <a href="/research/how-to-read-a-coa/">how to read a COA</a>.</p>`],
    ["Does a COA come with my order?", `<p>Yes. A copy of the certificate for your lot is included in every box, and it stays in the COA Library online.</p>`],
  ]],
  ["Products", [
    ["What does “research use only” mean?", `<p>Our products are sold only for laboratory and in-vitro research. They are not for human or veterinary use, not food or supplements, and not drugs. You must be 21 or older to buy.</p>`],
    ["What form do the peptides come in?", `<p>Most peptides ship as ${esc(DEFAULT_FORM.toLowerCase())}. The form for each product is listed on its <a href="/products/">product page</a>.</p>`],
    ["How should vials be stored?", `<p>Keep sealed vials cool, dry and away from light. For storage longer than a few weeks, standard lab practice is a refrigerator or freezer. Let a cold vial reach room temperature before opening it, so moisture doesn't collect inside. More in our <a href="/research/storing-research-peptides/">storage guide</a>.</p>`],
  ]],
];

// ---------- FAQ and Shipping panels, written into index.html ----------
const faqHtml = `
    <div class="info">
      <h2 class="sect">FAQ</h2>
      <p class="info-lead">Can't find your answer? <a class="wa-link" href="https://wa.me/${WA}" target="_blank" rel="noopener">Message us on WhatsApp</a>.</p>
      ${FAQ.map(([s, qs]) => `<h3 class="info-sub">${esc(s)}</h3>\n      ${qs.map(([q, a]) => `<details class="qa"><summary>${esc(q)}</summary><div class="a">${a}</div></details>`).join("\n      ")}`).join("\n      ")}
      <div class="info-more"><a class="cta" href="/shipping/">Shipping &amp; payment</a><a class="cta gold" href="/products/">Shop the catalog</a></div>
      <div class="ruo-note">Research use only · Not for human or veterinary use</div>
    </div>
`;
const shipHtml = `
    <div class="info">
      <h2 class="sect">Shipping &amp; Payment</h2>
      <p class="info-lead">Questions? <a class="wa-link" href="https://wa.me/${WA}" target="_blank" rel="noopener">Message us on WhatsApp</a>.</p>
      <h3 class="info-sub">Shipping</h3>
      <div class="pol"><ul>
        <li><b>Cost:</b> a flat ${money(SHIPPING)} per order, UPS Standard.</li>
${PICKUP ? `        <li><b>Local pickup:</b> free${esc(PICK_IN)}. We send the address and a time after we check your order.</li>\n` : ""}        <li><b>When it ships:</b> ${esc(POLICY.processing)}</li>
        <li><b>Delivery time:</b> ${esc(POLICY.delivery)}</li>
        <li><b>Where we ship:</b> ${esc(POLICY.where)}</li>
        <li><b>Tracking:</b> ${esc(POLICY.tracking)}</li>
      </ul></div>
      <h3 class="info-sub">Payment</h3>
      <div class="pol"><ul>
        <li><b>Methods:</b> ${METHODS}.</li>
        <li><b>How it works:</b> after you place your order, we contact you by email or phone with a confirmed quote and payment details. Your order ships once payment is received.</li>
      </ul></div>
      <h3 class="info-sub">Damaged or lost orders</h3>
      <div class="pol">
        <h4>Damaged, wrong or missing items</h4><p>${esc(POLICY.damaged)}</p>
        <h4>Lost packages</h4><p>${esc(POLICY.lost)}</p>
        <h4>Changes and cancellations</h4><p>${esc(POLICY.cancel)}</p>
      </div>
      <div class="info-more"><a class="cta" href="/faq/">Read the FAQ</a><a class="cta gold" href="/products/">Shop the catalog</a></div>
    </div>
`;
// ---------- research articles (one file each in tools/research/) ----------
const RDIR = join(ROOT, "tools/research");
const articles = [];
for (const f of existsSync(RDIR) ? readdirSync(RDIR).filter(f => f.endsWith(".mjs")).sort() : []){
  const a = (await import(pathToFileURL(join(RDIR, f)).href)).default;
  if (!a || !a.slug || !a.title || !a.body) throw new Error(`tools/research/${f}: needs slug, title and body`);
  articles.push({ pids: [], facts: [], sources: [], related: [], ...a });
}
articles.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "guide" ? -1 : 1) || a.title.localeCompare(b.title));
// ---------- product page extras (one optional file each in tools/products/) ----------
const PDIR = join(ROOT, "tools/products"), extras = {};
for (const f of existsSync(PDIR) ? readdirSync(PDIR).filter(f => f.endsWith(".mjs")).sort() : []){
  const x = (await import(pathToFileURL(join(PDIR, f)).href)).default;
  if (!x || !x.id) throw new Error(`tools/products/${f}: needs id`);
  extras[x.id] = { aka: [], sections: [], faq: [], ...x };
}
const DEFAULT_TITLE = name => `${name} | Research Peptide with COA | Spartan Biolabs`;
const pageTitle = p => p.seoTitle || (extras[p.id] || {}).seoTitle || DEFAULT_TITLE(fullName(p));
const pageDesc = p => p.seoDesc || (extras[p.id] || {}).seoDescription || clip(`${fullName(p)}: ${p.desc} Third-party tested, COA by lot number. Research use only.`.replace(/\s+/g, " "));
// extra text on a product page (same markup index.html shows from window.PRODUCT_PAGE)
const extraHtml = p => {
  const x = extras[p.id]; if (!x) return "";
  return `<div class="pd-more">${x.aka.length ? `<p class="pd-aka"><b>Also known as:</b> ${x.aka.map(esc).join(" · ")}</p>` : ""}`
    + x.sections.map(([h, b]) => `<h2>${esc(h)}</h2>${b.trim()}`).join("")
    + (x.faq.length ? `<h2>Questions about ${esc(p.name)}</h2><div class="pd-faq">${x.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${a}</p></details>`).join("")}</div>` : "")
    + `</div>`;
};
const researchByPid = {}, briefByPid = {};
for (const a of articles) for (const pid of a.pids) { if (a.kind === "profile" || !researchByPid[pid]) researchByPid[pid] = a.slug; if (a.brief) briefByPid[pid] = a.brief; }

let TEMPLATE = readFileSync(join(ROOT, "index.html"), "utf8");
for (const [k, html] of [["faq", faqHtml], ["shipping", shipHtml]]){
  const re = new RegExp(`<!--gen:${k}-->[\\s\\S]*?<!--/gen:${k}-->`);
  if (!re.test(TEMPLATE)) throw new Error(`index.html is missing the <!--gen:${k}--> marker`);
  TEMPLATE = TEMPLATE.replace(re, () => `<!--gen:${k}-->${html}<!--/gen:${k}-->`);
}
// cut-out vials for the product pages, by the photo they came from (made with tools/cutout.py)
const CUTS = existsSync(join(ROOT, "images/cut/cuts.json")) ? JSON.parse(readFileSync(join(ROOT, "images/cut/cuts.json"), "utf8")) : {};
const cutOf = p => { const e = p.photos[0]; return e && CUTS[e.repo || `${e.k}@${e.v || 0}`]; };
// products/slugs.js is loaded with ?v=<hash of its content>, so browsers fetch the new copy as soon as it changes
const SLUGS_JS = `// Made by tools/build-pages.mjs: product id -> its page address /products/<slug>/, and COA lot -> preview picture\nwindow.SLUGS = ${JSON.stringify(slugs)};\nwindow.COA_THUMBS = ${JSON.stringify(coaThumbs)};\nwindow.CUTS = ${JSON.stringify(CUTS)};\nwindow.RESEARCH = ${JSON.stringify({ byPid: researchByPid, brief: briefByPid })};\nwindow.PRODUCT_PAGE = ${JSON.stringify(Object.fromEntries(products.filter(p => extras[p.id]).map(p => [p.id, { title: extras[p.id].seoTitle || "", html: extraHtml(p) }])))};\n`;
{
  const v = createHash("sha1").update(SLUGS_JS).digest("hex").slice(0, 10);
  const re = /<script src="\/products\/slugs\.js(\?v=[0-9a-f]*)?"><\/script>/;
  if (!re.test(TEMPLATE)) throw new Error("index.html is missing <script src=\"/products/slugs.js\">");
  TEMPLATE = TEMPLATE.replace(re, `<script src="/products/slugs.js?v=${v}"></script>`);
}
write("index.html", TEMPLATE);
write("products/slugs.js", SLUGS_JS);

// ---------- static copies of the store, one per address, so Google can read each page ----------
function setMeta(html, { path, title, description, image, jsonld }){
  const canon = SITE + path, img = image ? `${SITE}/${image}` : `${SITE}/images/share.jpg`;
  const attr = s => esc(s);
  const sub = (re, val) => { if (!re.test(html)) throw new Error("template tag not found: " + re); html = html.replace(re, () => val); };
  sub(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  sub(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${attr(description)}">`);
  sub(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${canon}">`);
  sub(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${attr(title)}">`);
  sub(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${attr(description)}">`);
  sub(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${canon}">`);
  sub(/<meta property="og:image" content="[^"]*">/, `<meta property="og:image" content="${img}">`);
  sub(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${attr(title)}">`);
  sub(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${attr(description)}">`);
  sub(/<meta name="twitter:image" content="[^"]*">/, `<meta name="twitter:image" content="${img}">`);
  if (image) html = html.replace(/\n<meta property="og:image:(width|height|alt)" content="[^"]*">/g, "");
  sub(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">\n${JSON.stringify(jsonld, null, 1).replace(/</g, "\\u003c")}\n</script>`);
  return html;
}
function showPanel(html, panel){
  html = html.replace('<section class="panel active" id="panel-home">', '<section class="panel" id="panel-home">');
  const tag = `<section class="panel" id="panel-${panel}">`;
  if (!html.includes(tag)) throw new Error("panel not found: " + panel);
  return html.replace(tag, `<section class="panel active" id="panel-${panel}">`);
}
const GEN_NOTE = "<!-- Copy of index.html made by tools/build-pages.mjs for this address. Edit index.html, not this file. -->\n";
function copyPage(rel, opts, panel, fill){
  let html = setMeta(TEMPLATE, opts);
  html = showPanel(html, panel);
  if (fill) html = fill(html);
  html = html.replace("<!DOCTYPE html>\n", "<!DOCTYPE html>\n" + GEN_NOTE);
  write(rel, html);
}
// same as nameEm and vialPic in index.html
const nameEm = n => Math.max(3.4, [...n].reduce((s, c) => s + (/[MW]/.test(c) ? .95 : /[A-Z]/.test(c) ? .7 : /[0-9]/.test(c) ? .52 : /[mw]/.test(c) ? .78 : /[a-z]/.test(c) ? .47 : .33), 0)).toFixed(2);
const vialPic = p => { const c = cutOf(p); return c ? `<span class="vp"><span><img src="/${c[0]}" width="${c[1]}" height="${c[2]}" alt="${esc(fullName(p))} research peptide vial"></span></span>`
  : p.img ? `<span class="vp raw"><div class="ph"><img src="/${p.img}" alt="${esc(fullName(p))} research peptide vial"></div></span>` : ""; };
// same markup as prodCard in index.html
const card = p => `<article class="pc"><a class="pc-ph" href="/products/${p.slug}/">${vialPic(p)}${p.status === "soldout" ? '<span class="pc-tag">Sold out</span>' : p.status === "soon" ? '<span class="pc-tag">Coming soon</span>' : ""}</a><a class="pc-n" href="/products/${p.slug}/">${esc(p.name)}<span>${esc(p.spec)}</span></a><div class="pc-b"><span class="pc-pr">${money(p.price)}</span></div></article>`;

const lotsHtml = p => p.lots.length
  ? `<div class="pd-lots-k">Verified lots</div>` + p.lots.map(c => `<a class="pd-lot" href="#coa/${encodeURIComponent(c.lot)}"><span class="pd-lot-l">${coaThumbs[c.lot] ? `<img class="pd-lot-th" src="${esc(coaThumbs[c.lot])}" alt="" loading="lazy" width="360" height="466">` : ""}${esc(c.lot)}</span><span>${c.purity ? esc(c.purity) + "% · " : ""}View COA →</span></a>`).join("")
  : `<div class="pd-lots-k">Verified lots</div><div class="pd-lot-none">The COA for this product's current lot will be posted here.</div>`;
// "At a glance" box on product pages, with a link to the full article (same markup as researchLink in index.html)
const researchLink = p => briefByPid[p.id] && researchByPid[p.id] ? `<div class="pd-brief"><p>${esc(briefByPid[p.id])}</p><a href="/research/${researchByPid[p.id]}/">Read the full research profile →</a></div>` : researchByPid[p.id] ? `<a class="pd-research" href="/research/${researchByPid[p.id]}/"><b>Read the ${esc(p.name)} research article</b><span>→</span></a>` : "";

// product pages
for (const p of products){
  const name = fullName(p);
  const facts = { ...p.facts, "Form": p.form, "Verification": p.tested };
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "Product", "@id": p.url + "#product", name, sku: p.id, category: p.cat, ...(extras[p.id] && extras[p.id].aka.length ? { alternateName: extras[p.id].aka } : {}), description: `${p.desc} For laboratory research use only. Not for human or veterinary use.`,
      ...(p.img ? { image: `${SITE}/${p.img}` } : {}), brand: { "@type": "Brand", name: "Spartan Biolabs" },
      offers: { "@type": "Offer", url: p.url, priceCurrency: "USD", price: p.price.toFixed(2), availability: avail(p.status), itemCondition: "https://schema.org/NewCondition", seller: { "@id": `${SITE}/#org` },
        shippingDetails: SHIP_LD, hasMerchantReturnPolicy: RETURN_LD } },
    crumbs([["Home", `${SITE}/`], ["Shop", `${SITE}/products/`], [name, p.url]]), ORG ] };
  const view = `<div class="sp">
      <div class="sp-band"><h1 class="pd-name sp-name" style="--w:${nameEm(p.name)}">${esc(p.name)}</h1><p class="sp-spec">${esc(p.spec)}</p></div>
      <div class="sp-three"><div class="sp-photo">${vialPic(p)}</div>
        <div class="sp-buy"><div class="v"></div><div class="p">${money(p.price)}</div><div class="b"><div class="ruo-note">Research use only. Not for human or veterinary use.</div></div></div>
        <div class="sp-lot none"></div></div>
    </div>
    <div class="sp"><section class="sp-glance sp-in"><h2 class="sp-h">At a glance</h2><p class="nm">${esc(p.name)}</p>
      <dl class="sp-items">${Object.entries(facts).map(([k, v]) => `<div><dt>${esc(k)}</dt> <dd>${esc(v)}</dd></div>`).join("")}</dl></section>
      <div class="sp-in"><div class="sp-about"><p class="pd-lead">${esc(p.desc)}</p>${researchLink(p)}</div>
      <div class="sp-more-t">${extraHtml(p)}${p.lots.length ? `<aside class="pd-cert"><b>Certificates of analysis</b> ${p.lots.map(c => `<a href="/#coa/${encodeURIComponent(c.lot)}">${esc(c.lot)}${c.purity ? ` (${esc(c.purity)}% purity)` : ""}</a>`).join(" · ")}</aside>` : ""}</div></div></div>`;
  copyPage(`products/${p.slug}/index.html`, { path: `/products/${p.slug}/`, title: pageTitle(p),
    description: pageDesc(p), image: p.img, jsonld },
    "product", h => h.replace('<div id="productView"></div>', () => `<div id="productView">${view}</div>`));
}
// Remove copies for products that are gone or hidden (their slugs are kept in case they come back).
const live = new Set(products.map(p => p.slug));
for (const d of existsSync(join(ROOT, "products")) ? readdirSync(join(ROOT, "products"), { withFileTypes: true }) : [])
  if (d.isDirectory() && !live.has(d.name)) rmSync(join(ROOT, "products", d.name), { recursive: true });
// each product's photo, for the customer emails (admin/alerts, admin/ops)
write("products/photos.json", JSON.stringify(Object.fromEntries(products.filter(p => p.img).map(p => [p.id, p.img])), null, 2) + "\n");
write(SLUGS_FILE, JSON.stringify(slugs, null, 2) + "\n");
// what each product page uses when Admin's "Google title" / "Google description" are blank (Admin shows it as the hint)
write("products/seo.json", JSON.stringify(Object.fromEntries(products.map(p => [p.id, { title: (extras[p.id] || {}).seoTitle || DEFAULT_TITLE(fullName(p)), description: (extras[p.id] || {}).seoDescription || "" }])), null, 2) + "\n");

// Shop (all products)
{
  const cats = [...new Set(products.map(p => p.cat))];
  const list = cats.map(c => `<h2 class="sect">${esc(c)}</h2><div class="pcs">${products.filter(p => p.cat === c).map(card).join("")}</div>`).join("\n");
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${SITE}/products/#page`, name: "Research Peptides | Spartan Biolabs", url: `${SITE}/products/`,
      mainEntity: { "@type": "ItemList", itemListElement: products.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: p.url, name: fullName(p) })) } },
    crumbs([["Home", `${SITE}/`], ["Shop", `${SITE}/products/`]]), ORG ] };
  copyPage("products/index.html", { path: "/products/", title: "Research Peptides | Third-Party Tested, COA by Lot | Spartan Biolabs",
    description: `Shop ${products.length} research-use-only peptides and supplies. Every lot is independently tested with a certificate of analysis. ${money(SHIPPING)} flat-rate UPS shipping.`, jsonld },
    "catalog", h => h.replace('<div id="catalog"></div>', () => `<div id="catalog">${list}</div>`));
}
// FAQ
{
  const strip = h => h.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "FAQPage", "@id": `${SITE}/faq/#page`, url: `${SITE}/faq/`, mainEntity: FAQ.flatMap(([, qs]) => qs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: strip(a) } }))) },
    crumbs([["Home", `${SITE}/`], ["FAQ", `${SITE}/faq/`]]), ORG ] };
  copyPage("faq/index.html", { path: "/faq/", title: "FAQ | Ordering, Shipping, COAs | Spartan Biolabs",
    description: "Answers on ordering, payment, shipping, tracking, certificates of analysis and storage for Spartan Biolabs research peptides.", jsonld }, "faq");
}
// About
{
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "AboutPage", "@id": `${SITE}/about/#page`, url: `${SITE}/about/`, name: "About Spartan Biolabs", about: { "@id": `${SITE}/#org` } },
    crumbs([["Home", `${SITE}/`], ["About", `${SITE}/about/`]]), ORG ] };
  copyPage("about/index.html", { path: "/about/", title: "About Us | How Every Lot Is Verified | Spartan Biolabs",
    description: "Who we are and how every Spartan Biolabs peptide lot is independently tested, with a public certificate of analysis for each lot.", jsonld }, "about");
}
// Shipping & payment
{
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebPage", "@id": `${SITE}/shipping/#page`, url: `${SITE}/shipping/`, name: "Shipping & Payment", publisher: { "@id": `${SITE}/#org` } },
    crumbs([["Home", `${SITE}/`], ["Shipping & payment", `${SITE}/shipping/`]]), ORG ] };
  copyPage("shipping/index.html", { path: "/shipping/", title: "Shipping & Payment | Spartan Biolabs",
    description: `Flat ${money(SHIPPING)} UPS shipping, payment by Zelle or card, and what happens if an order arrives damaged or gets lost.`, jsonld }, "shipping");
}

// ---------- research articles: /research/<slug>/ and the list at /research/ ----------
{
  const bySlug = Object.fromEntries(articles.map(a => [a.slug, a]));
  const pById = Object.fromEntries(products.map(p => [p.id, p]));
  const kindName = k => k === "profile" ? "Compound profile" : "Guide";
  const fmtDate = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const words = h => h.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;
  const url = a => `${SITE}/research/${a.slug}/`;
  const fullTitle = a => { const t = a.seoTitle || a.title; return t.length + 18 <= 62 ? `${t} | Spartan Biolabs` : t; };   // Google cuts titles past ~60 characters
  const cardHtml = a => `<a class="ra-card" href="/research/${a.slug}/"><span class="ra-kind">${kindName(a.kind)}</span><b>${esc(a.title)}</b><span>${esc(clip(a.description, 170))}</span><em>Read →</em></a>`;
  // same markup the store fills in live (fillResearchProds in index.html)
  const prodBox = p => `<div class="ra-prod" data-pid="${esc(p.id)}"><div class="pd-lots-k">From our catalog</div>
      <a class="ra-prod-top" href="/products/${p.slug}/"><div class="ra-prod-ph"><div class="ph">${p.img ? `<img src="/${p.img}" alt="${esc(fullName(p))}" loading="lazy">` : ""}</div></div><div class="ra-prod-t"><b>${esc(p.name)}</b><span>${esc(p.spec)}</span><em>${money(p.price)}${p.status === "soldout" ? "<small>Sold out</small>" : p.status === "soon" ? "<small>Coming soon</small>" : ""}</em></div><span class="ra-prod-go">View product →</span></a>
      <div class="pd-lots">${lotsHtml(p)}</div></div>`;
  const articleHtml = a => `
    <article class="ra" data-title="${esc(fullTitle(a))}">
      <nav class="ra-crumbs" aria-label="Breadcrumb"><a href="/research/">Research</a><span aria-hidden="true">›</span><span>${kindName(a.kind)}</span></nav>
      <header class="ra-head">
        <div class="ra-kind">${kindName(a.kind)}</div>
        <h1 class="ra-title">${esc(a.title)}</h1>
        <p class="ra-lead">${esc(a.description)}</p>
        <div class="ra-meta">Updated ${fmtDate(a.updated || a.published)} · ${Math.max(1, Math.round(words(a.body) / 220))} min read</div>
      </header>
      ${a.brief ? `<div class="ra-brief"><div class="pd-lots-k">At a glance</div><p>${esc(a.brief)}</p></div>` : ""}
      ${a.facts.length ? `<div class="ra-facts"><div class="pd-lots-k">Quick facts</div>${a.facts.map(([k, v]) => `<div><b>${esc(k)}</b><span>${esc(v)}</span></div>`).join("")}</div>` : ""}
      <div class="ra-body">${a.body.trim()}</div>
      ${a.pids.map(id => pById[id]).filter(Boolean).map(prodBox).join("\n      ")}
      ${a.sources.length ? `<div class="ra-src"><h3>References</h3><ol>${a.sources.map(([t, u]) => `<li>${u ? `<a href="${esc(u)}" target="_blank" rel="noopener nofollow">${esc(t)}</a>` : esc(t)}</li>`).join("")}</ol></div>` : ""}
      ${a.related.filter(s => bySlug[s]).length ? `<div class="ra-rel"><div class="pd-lots-k">Keep reading</div><div class="ra-cards">${a.related.filter(s => bySlug[s]).map(s => cardHtml(bySlug[s])).join("")}</div></div>` : ""}
      <div class="ruo-note">Research use only · Not for human or veterinary use · Not medical advice</div>
    </article>
`;
  const fill = (key, html) => h => h.replace('<div id="researchView"></div>', () => `<div id="researchView" data-slug="${key}">${html}</div>`);
  for (const a of articles){
    const html = articleHtml(a);
    const p0 = a.pids.map(id => pById[id]).find(p => p && p.img);
    const jsonld = { "@context": "https://schema.org", "@graph": [
      { "@type": "Article", "@id": url(a) + "#article", headline: a.title.slice(0, 110), description: a.description, url: url(a), mainEntityOfPage: url(a),
        datePublished: a.published, dateModified: a.updated || a.published, image: p0 ? `${SITE}/${p0.img}` : `${SITE}/images/share.jpg`,
        author: { "@id": `${SITE}/#org` }, publisher: { "@id": `${SITE}/#org` }, articleSection: kindName(a.kind) },
      crumbs([["Home", `${SITE}/`], ["Research", `${SITE}/research/`], [a.title, url(a)]]), ORG ] };
    write(`research/${a.slug}/body.html`, html);
    copyPage(`research/${a.slug}/index.html`, { path: `/research/${a.slug}/`, title: fullTitle(a), description: clip(a.description), image: p0 && p0.img, jsonld }, "research", fill(a.slug, html));
  }
  const group = (k, h) => { const l = articles.filter(a => a.kind === k); return l.length ? `<h3 class="info-sub">${h}</h3>\n      <div class="ra-cards">${l.map(cardHtml).join("")}</div>` : ""; };
  const hub = `
    <div class="ra-hub info">
      <h2 class="sect">Research</h2>
      <p class="info-lead">Guides to testing, certificates and storage, and profiles of the compounds we carry: chemistry, identifiers and what laboratories have published.</p>
      ${group("guide", "Guides")}
      ${group("profile", "Compound profiles")}
      <div class="info-more"><a class="cta" href="/#coa">Browse the COA Library</a><a class="cta gold" href="/products/">Shop the catalog</a></div>
      <div class="ruo-note">Research use only · Not for human or veterinary use</div>
    </div>
`;
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": `${SITE}/research/#page`, name: "Research Guides & Compound Profiles", url: `${SITE}/research/`,
      mainEntity: { "@type": "ItemList", itemListElement: articles.map((a, i) => ({ "@type": "ListItem", position: i + 1, url: url(a), name: a.title })) } },
    crumbs([["Home", `${SITE}/`], ["Research", `${SITE}/research/`]]), ORG ] };
  write("research/body.html", hub);
  copyPage("research/index.html", { path: "/research/", title: "Research Guides & Compound Profiles | Spartan Biolabs",
    description: "Guides to reading peptide certificates of analysis and storing research peptides, plus compound profiles with identifiers and published research.", jsonld }, "research", fill("", hub));
  // remove pages for articles that were deleted
  const keep = new Set(articles.map(a => a.slug));
  for (const d of existsSync(join(ROOT, "research")) ? readdirSync(join(ROOT, "research"), { withFileTypes: true }) : [])
    if (d.isDirectory() && !keep.has(d.name)) rmSync(join(ROOT, "research", d.name), { recursive: true });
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
    entry(`${SITE}/research/`, "", changedFiles.has("research/index.html")),
    ...articles.map(a => `  <url>\n    <loc>${SITE}/research/${a.slug}/</loc>\n    <lastmod>${a.updated || a.published}</lastmod>\n  </url>`),
    entry(`${SITE}/about/`, "", changedFiles.has("about/index.html")),
    entry(`${SITE}/faq/`, "", changedFiles.has("faq/index.html")),
    entry(`${SITE}/shipping/`, "", changedFiles.has("shipping/index.html")),
  ];
  write("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.join("\n")}\n</urlset>\n`);
}

console.log(`Built ${products.length} product pages, products list, ${articles.length} research articles, FAQ, shipping page and sitemap for ${SITE}`);
