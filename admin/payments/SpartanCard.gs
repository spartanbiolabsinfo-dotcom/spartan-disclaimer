// Spartan card payments (version 1): makes one Square payment link per website order, then asks Square if it was paid.
// PRACTICE is on: it talks to Square's sandbox, where no real money moves, and never marks an order Paid.
// It runs on the owner's Google account, in its own project, apart from the phone alerts script.
// The Square access token is NOT in this file. Put it in Project Settings > Script properties, named SQUARE_TOKEN.
// Setup steps: Admin > Settings > Card payments. After changing this file later: Deploy > Manage deployments >
// pencil > Version: New version > Deploy.
// Safe to leave open to "Anyone": a caller can only name an order. The amount comes from the store's own price list,
// and an order only counts as paid when Square itself says so, never because the customer's browser did.
// (Only // comments in this file, so it pastes cleanly into the editor on a phone too.)
const PRACTICE = true;
const VERSION = 1;
const PROJECT = "spartan-ops";
const SITE = "https://spartanbio-labs.com/";
const SQUARE = PRACTICE ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
const SQUARE_VERSION = "2026-12-16";
const FS = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";
const LINK_H = 48;                                     // a payment link is closed after this many hours
const PAYCOL = PRACTICE ? "cardPaymentsPractice" : "cardPayments";   // one record per order, only this script can reach it

function doGet() { return out({ ok: true, app: "Spartan card payments", version: VERSION, practice: PRACTICE }); }
function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { return out({ ok: false, error: "Bad request" }); }
  try {
    if (body.ping) return out({ ok: true, version: VERSION, practice: PRACTICE, square: place().name });
    if (body.pay) return out(payLink(String(body.pay)));
    if (body.check) return out(checkOrder(String(body.check)));
    return out({ ok: false, error: "Nothing to do" });
  } catch (err) { console.error(err); return out({ ok: false, error: "Card payments aren't working right now" }); }
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
const isOrderNo = id => /^SB-[0-9]{6}-[A-Z0-9]{4}$/.test(id);

// ---- run once from the editor: checks the Square token, authorizes the script and adds the 5-minute payment check
function setup() {
  const p = place();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "checkOpen").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("checkOpen").timeBased().everyMinutes(5).create();
  Logger.log("Ready. Square " + (PRACTICE ? "PRACTICE" : "LIVE") + " account: " + p.name + ". Store prices found: " + Object.keys(prices().products).length + ".");
}
// ---- run from the editor to try Square on its own: makes a practice link for one real product, with no order in Ops
function tryPayment() {
  if (!PRACTICE) { Logger.log("Only for practice mode."); return; }
  const s = prices(), id = Object.keys(s.products)[0];
  const made = makeLink("SB-TRY-" + Date.now(), [{ pid: id, qty: 1 }], s);
  PropertiesService.getScriptProperties().setProperty("TRY", JSON.stringify(made));
  Logger.log("Open this link, pay with the practice card, then run tryResult:\n" + made.url + "\nIt should ask for $" + (made.cents / 100).toFixed(2));
}
function tryResult() {
  const made = JSON.parse(PropertiesService.getScriptProperties().getProperty("TRY") || "null");
  if (!made) { Logger.log("Run tryPayment first."); return; }
  const r = squarePaid(made);
  Logger.log(r.paid ? "PAID. Square confirms $" + (r.cents / 100).toFixed(2) + "." : "Not paid yet.");
}

// ---- a payment link for a website order (asking twice gives the same link)
function payLink(id) {
  if (!isOrderNo(id)) return { ok: false, error: "Not an order number" };
  const lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    const o = getDoc("orders/" + id), rec = getDoc(PAYCOL + "/" + id);
    if (!o || o.source !== "web" || o.pay !== "Card") return { ok: false, error: "No card order with that number" };
    if (rec && rec.state === "paid") return { ok: true, paid: true };
    if (o.status !== "awaiting") return { ok: false, error: "This order isn't waiting for payment" };
    if (rec && rec.state === "open" && rec.cents === cents(o.total)) return { ok: true, url: rec.url };
    if (rec) return { ok: false, error: "This order's payment link is closed" };
    if (!(Date.now() - Date.parse(o.created) < LINK_H * 3600e3)) return { ok: false, error: "This order is too old to pay by link" };
    const s = prices();
    if (o.method === "pickup") s.shipping = 0;
    const want = tally(o.items, s);
    if (want.cents !== cents(o.total)) return { ok: false, error: "Prices changed since this order was placed" };
    const made = makeLink(id, o.items, s);
    patch(PAYCOL + "/" + id, { state: "open", url: made.url, linkId: made.linkId, squareOrder: made.squareOrder, cents: made.cents, created: new Date().toISOString() });
    return { ok: true, url: made.url };
  } finally { lock.releaseLock(); }
}
// the order's cost from the store's price list, in cents. Whatever the browser sent as a total is never used.
function tally(items, s) {
  if (!Array.isArray(items) || !items.length) throw new Error("Empty order");
  const lines = items.map(it => {
    const p = s.products[it.pid], q = Number(it.qty);
    if (!p || !(p.cents > 0)) throw new Error("Not for sale: " + it.pid);
    if (!Number.isInteger(q) || q < 1 || q > 999) throw new Error("Bad quantity");
    return { name: p.name, quantity: String(q), base_price_money: { amount: p.cents, currency: "USD" } };
  });
  if (s.shipping > 0) lines.push({ name: "Shipping (UPS Standard)", quantity: "1", base_price_money: { amount: s.shipping, currency: "USD" } });
  return { lines: lines, cents: lines.reduce((t, l) => t + l.base_price_money.amount * Number(l.quantity), 0) };
}
function prices() {
  const st = getDoc("store/settings");
  if (!st || !isFinite(Number(st.shipping === undefined ? 25 : st.shipping))) throw new Error("Can't read the store settings");
  const products = {};
  list("storeProducts").forEach(p => {
    const off = p.hidden || (p.status ? p.status === "soldout" || p.status === "soon" : p.soldOut);   // same rule as the store
    if (!off) products[p._id] = { name: [p.name, p.spec].filter(Boolean).join(" "), cents: cents(p.price) };
  });
  return { products: products, shipping: cents(st.shipping === undefined ? 25 : st.shipping) };
}
const cents = n => Math.round(Number(n || 0) * 100);
function makeLink(id, items, s) {
  const t = tally(items, s);
  const back = SITE + "?card=" + encodeURIComponent(id) + (PRACTICE ? "&practice=1" : "");
  const j = square("post", "/v2/online-checkout/payment-links", {
    idempotency_key: id + "-" + t.cents,
    order: { location_id: place().id, reference_id: id, line_items: t.lines },
    checkout_options: { redirect_url: back, allow_tipping: false, enable_coupon: false, enable_loyalty: false, ask_for_shipping_address: false },
    payment_note: "Order " + id
  });
  const link = j.payment_link || {}, made = ((j.related_resources || {}).orders || [])[0];
  if (made && made.total_money && Number(made.total_money.amount) !== t.cents) {
    closeLink(link.id);
    throw new Error("Square's total didn't match the order");
  }
  if (!link.url || !link.order_id) throw new Error("Square didn't return a link");
  return { url: link.url, linkId: link.id, squareOrder: link.order_id, cents: t.cents };
}

// ---- was it paid? Square is asked every time; a completed payment for the full amount is the only yes
function squarePaid(rec) {
  const o = square("get", "/v2/orders/" + encodeURIComponent(rec.squareOrder)).order || {};
  let got = 0;
  (o.tenders || []).forEach(t => {
    const p = square("get", "/v2/payments/" + encodeURIComponent(t.payment_id || t.id)).payment || {};
    if (p.status === "COMPLETED" && p.order_id === rec.squareOrder && p.amount_money && p.amount_money.currency === "USD") got += Number(p.amount_money.amount);
  });
  return { paid: got > 0 && got >= rec.cents, cents: got };
}
function checkOrder(id) {
  if (!isOrderNo(id)) return { ok: false, error: "Not an order number" };
  const rec = getDoc(PAYCOL + "/" + id);
  if (!rec) return { ok: true, paid: false };
  return { ok: true, paid: rec.state === "paid" || settle(id, rec) };
}
// record a payment once Square confirms it
function settle(id, rec) {
  const r = squarePaid(rec);
  if (!r.paid) return false;
  const at = new Date().toISOString();
  tellOps(id, r.cents, at);                             // first Ops, then the record: if Ops can't be reached it's tried again
  patch(PAYCOL + "/" + id, { state: "paid", paidCents: r.cents, paidAt: at });
  return true;
}
// put the payment on the order in Ops. Practice payments are only noted there; the order stays unpaid.
function tellOps(id, amount, at) {
  for (let n = 0; n < 4; n++) {
    const o = getDoc("orders/" + id);
    if (!o) return;                                     // deleted in Ops
    if (o.card && o.card.at) return;                    // already there (someone may have moved the order on, or back, since)
    const change = { card: { cents: amount, at: at, practice: PRACTICE }, updated: at };
    if (!PRACTICE && o.status === "awaiting") {
      change.status = "paid";
      change.paidDate = Utilities.formatDate(new Date(at), "America/Denver", "yyyy-MM-dd");
    }
    if (patch("orders/" + id, change, o._updated)) return;   // false: a phone saved this order meanwhile, so read it again
  }
  throw new Error("Couldn't save the payment on " + id);
}
// every 5 minutes: customers who paid but never came back to the site, and links that should close
function checkOpen() {
  const lock = LockService.getScriptLock(); if (!lock.tryLock(1000)) return;
  try {
    query(PAYCOL, "state", "open").forEach(rec => {
      try {
        if (settle(rec._id, rec)) return;
        const o = getDoc("orders/" + rec._id);
        const over = !(Date.now() - Date.parse(rec.created) < LINK_H * 3600e3);
        if (!over && o && o.status === "awaiting" && o.pay === "Card" && cents(o.total) === rec.cents) return;
        closeLink(rec.linkId);
        if (!settle(rec._id, rec)) patch(PAYCOL + "/" + rec._id, { state: "closed" });   // one last look, in case they paid just then
      } catch (e) { console.error(rec._id + ": " + e); }
    });
    // an Ops phone that saved an older copy of an order can wipe the payment note: put it back
    const since = new Date(Date.now() - 24 * 3600e3).toISOString();
    query(PAYCOL, "state", "paid").filter(r => String(r.paidAt) >= since).forEach(r => { try { tellOps(r._id, r.paidCents, r.paidAt); } catch (e) { console.error(e); } });
  } finally { lock.releaseLock(); }
}

// ---- Square
function square(method, path, payload) {
  const token = PropertiesService.getScriptProperties().getProperty("SQUARE_TOKEN");
  if (!token) throw new Error("Add SQUARE_TOKEN in Project Settings > Script properties");
  const opt = { method: method, muteHttpExceptions: true, headers: { Authorization: "Bearer " + token.trim(), "Square-Version": SQUARE_VERSION } };
  if (payload) { opt.contentType = "application/json"; opt.payload = JSON.stringify(payload); }
  const r = UrlFetchApp.fetch(SQUARE + path, opt), code = r.getResponseCode();
  if (code === 401) throw new Error("Square didn't accept the token. In practice mode it must be the SANDBOX access token.");
  if (code < 200 || code > 299) throw new Error("Square " + code + ": " + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText() || "{}");
}
function closeLink(linkId) {
  try { square("delete", "/v2/online-checkout/payment-links/" + encodeURIComponent(linkId)); }
  catch (e) { if (!/^Error: Square 404/.test(String(e))) throw e; }
}
function place() {
  const all = (square("get", "/v2/locations").locations || []).filter(l => l.status === "ACTIVE" && l.currency === "USD");
  if (!all.length) throw new Error("No active US location on this Square account");
  return { id: all[0].id, name: all[0].business_name || all[0].name || "Square" };
}

// ---- Firestore over REST, as the owner (the security rules don't apply to the owner's own account)
function api(method, url, payload) {
  const opt = { method: method, muteHttpExceptions: true, headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT } };
  if (payload) { opt.contentType = "application/json"; opt.payload = JSON.stringify(payload); }
  return UrlFetchApp.fetch(url, opt);
}
function good(r) {
  if (r.getResponseCode() !== 200) throw new Error("Firestore " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText());
}
function getDoc(path) {
  const r = api("get", FS + "/" + path);
  return r.getResponseCode() === 404 ? null : plain(good(r));
}
function list(col) {
  let rows = [], tok = "";
  do {
    const j = good(api("get", FS + "/" + col + "?pageSize=300" + (tok ? "&pageToken=" + encodeURIComponent(tok) : "")));
    rows = rows.concat((j.documents || []).map(plain)); tok = j.nextPageToken || "";
  } while (tok);
  return rows;
}
function query(col, field, value) {
  return good(api("post", FS + ":runQuery", { structuredQuery: { from: [{ collectionId: col }], where: { fieldFilter: { field: { fieldPath: field }, op: "EQUAL", value: { stringValue: value } } } } }))
    .filter(x => x.document).map(x => plain(x.document));
}
// change only the named fields. With updateTime, only if nobody changed the document since (false if they did)
function patch(path, data, updateTime) {
  const q = Object.keys(data).map(k => "updateMask.fieldPaths=" + k);
  if (updateTime) q.push("currentDocument.updateTime=" + encodeURIComponent(updateTime));
  const r = api("patch", FS + "/" + path + "?" + q.join("&"), { fields: wrap(data) });
  if (updateTime && r.getResponseCode() !== 200 && /FAILED_PRECONDITION|NOT_FOUND/.test(r.getContentText())) return false;
  good(r); return true;
}
function wrap(o) {
  const f = {};
  Object.keys(o).forEach(k => {
    const v = o[k];
    f[k] = typeof v === "boolean" ? { booleanValue: v } : typeof v === "number" ? (Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v })
      : v && typeof v === "object" ? { mapValue: { fields: wrap(v) } } : { stringValue: String(v) };
  });
  return f;
}
function plain(d) {
  const o = { _id: decodeURIComponent(String(d.name || "").split("/").pop()), _updated: d.updateTime };
  Object.keys(d.fields || {}).forEach(k => { o[k] = val(d.fields[k]); });
  return o;
}
function val(v) {
  if ("integerValue" in v) return Number(v.integerValue);
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("mapValue" in v) { const o = {}; Object.keys(v.mapValue.fields || {}).forEach(k => { o[k] = val(v.mapValue.fields[k]); }); return o; }
  return v[Object.keys(v)[0]];
}
