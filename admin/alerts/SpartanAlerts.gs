// Spartan Ops phone alerts and customer order emails (version 9)
// Sends a notification to every team phone that turned alerts on in Spartan Ops when a website order comes in.
// It runs on the owner's Google account (spartanbiolabs.info@gmail.com), so it can read the orders and send them
// through Firebase Cloud Messaging for the spartan-ops project. Nothing is stored here.
// Emails: a new website order gets a short "we got it" email on its own. The confirmation with the total and how to
// pay is written and checked by the team in Ops, and sent from here, from the owner's Gmail.
// Every later email about an order goes out as a reply to the first one, so the customer gets one conversation. That
// needs the Gmail service in the settings file (appsscript.json). It can send, and see who and what subject an email
// has, but it can't read what's in your emails.
// Setup steps: Admin > Settings > Phone alerts. After changing this file later: Deploy > Manage deployments >
// pencil > Version: New version > Deploy.
// Safe to leave open to "Anyone": a caller can only say "order SB-... just came in". The script checks that order
// really exists, came from the website in the last few hours and hasn't been announced yet. A test can only go
// to a phone that is already registered for alerts.
// An email from Ops needs a signed-in team member, and only ever goes to the address on that order.
// (Only // comments in this file, so it pastes cleanly into the editor on a phone too.)
const PROJECT = "spartan-ops";
const OWNER = "spartanbiolabs.info@gmail.com";
const VERSION = 9;
const FS = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";
const MAX_AGE_H = 6;                                   // only announce orders newer than this
const API_KEY = "AIzaSyB0p79ljDiBWzE9Pv0xJxQYg4nYOMMLFig";   // the site's public Firebase key, used to check who is signed in
const KEEP_FOR_OPS = 40;                               // Gmail allows about 100 emails a day: automatic ones stop with this many left

function doGet() { return out({ ok: true, app: "Spartan Ops alerts", version: VERSION, replies: canReply() }); }
function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { return out({ ok: false, error: "Bad request" }); }
  try {
    if (body.ping) return out({ ok: true, version: VERSION, replies: canReply() });
    if (body.order) return out(announceOrder(String(body.order)));
    if (body.send) return out(sendFromOps(body.send, String(body.token || "")));
    if (body.test) return out(sendTest(String(body.test)));
    return out({ ok: false, error: "Nothing to do" });
  } catch (err) { return out({ ok: false, error: String(err && err.message || err) }); }
}
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

// ---- run once from the editor: authorizes the script and adds the 5-minute safety check
function setup() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === "checkRecent").forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("checkRecent").timeBased().everyMinutes(5).create();
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("EMAILS_SINCE")) props.setProperty("EMAILS_SINCE", new Date().toISOString());   // older orders don't get the automatic email
  const n = devices().length;
  if (canReply()) Gmail.Users.getProfile("me");             // stops here with a clear error if Gmail still says no
  Logger.log("Ready. Phones with alerts on: " + n + ". Emails as one conversation: " + (canReply() ? "on" : "OFF, paste the settings file (appsscript.json) too") + ". Now deploy it as a Web app (see the top of this file).");
}
// safety net: anything the store's ping missed (bad signal, closed page) is announced within 5 minutes
function checkRecent() {
  const since = new Date(Date.now() - MAX_AGE_H * 3600e3).toISOString();
  const rows = query("orders", { fieldFilter: { field: { fieldPath: "source" }, op: "EQUAL", value: { stringValue: "web" } } });
  rows.filter(o => String(o.created || "") >= since).forEach(o => {
    try { announceOrder(o._id); } catch (e) { Logger.log(e); }
    try { welcome(o); } catch (e) { Logger.log(e); }
  });
}

// ---- a website order: check it, claim it (once), send it
function announceOrder(id) {
  if (!/^SB-[0-9]{6}-[A-Z0-9]{4}$/.test(id)) return { ok: false, error: "Not an order number" };
  const o = getDoc("orders/" + id);
  if (!o) return { ok: false, error: "No such order" };
  if (o.source !== "web") return { ok: true, skipped: "not a website order" };
  if (!o.created || Date.now() - new Date(o.created).getTime() > MAX_AGE_H * 3600e3) return { ok: true, skipped: "too old" };
  try { welcome(o); } catch (e) { Logger.log(e); }
  if (!claim("pushLog/" + id, { order: id, at: new Date().toISOString() })) return { ok: true, skipped: "already announced" };
  const money = "$" + Number(o.total || 0).toFixed(2).replace(/\.00$/, "");
  const sent = sendAll({ title: "New website order", body: [id, money, o.pay].filter(Boolean).join(" · "), url: "./ops/#orders", tag: "order-" + id });
  return { ok: true, sent: sent };
}
function sendTest(token) {
  const d = devices().find(x => x.token === token);
  if (!d) return { ok: false, error: "This phone isn't registered for alerts yet. Turn alerts off and on again." };
  const r = push(d, { title: "Spartan Ops alerts are on", body: "New website orders will show up here.", url: "./ops/#orders", tag: "test" });
  return r === "ok" ? { ok: true, sent: 1 } : { ok: false, error: "Couldn't reach this phone (" + r + ")." };
}

// ---- emails
const okEmail = e => /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>".]{2,}$/.test(e) && e.length <= 200;
// the automatic one, once per order. Nothing the customer typed is repeated in it, so nobody can use the store to
// send their own words to someone else, and one address gets at most 3 a day.
function welcome(o) {
  const to = String(o.email || "").trim().toLowerCase(), since = PropertiesService.getScriptProperties().getProperty("EMAILS_SINCE");
  if (!okEmail(to) || !since || o.source !== "web" || o.status !== "awaiting" || String(o.created) < since) return false;
  if (!(Date.now() - Date.parse(o.created) < MAX_AGE_H * 3600e3)) return false;
  const day = new Date().toISOString().slice(0, 10);
  if (emailsLeft(day) <= KEEP_FOR_OPS) return false;
  if (!claim("emailLog/" + o._id, { order: o._id, at: new Date().toISOString() })) return false;
  if (![1, 2, 3].some(n => claim("emailLog/" + encodeURIComponent(day + "~" + n + "~" + to).replace(/%/g, "_"), { at: day }))) return false;
  const m = welcomeEmail(o._id, o.items, o.method === "pickup", o.pay === "Cash");
  try { mail(o._id, to, emailText(m), emailHtml(m, newestLook())); } catch (e) { del("emailLog/" + o._id); throw e; }   // the 5-minute check tries again
  return true;
}
// the original wording. Admin > Emails changes it without touching this script. The same text is in admin/emails.js
const WORDS = {
  auto_ship: { title: "Thank you for your order",
    intro: "We have your order and we're checking it over now.\n\nThere's nothing to pay yet. Your next email from us will confirm your final total and show you how to pay.",
    steps: "We check your order and email your confirmation.\nYou pay using the details in that email.\nWe ship within 1 to 2 business days of your payment and send your UPS tracking number. The COA for your lot is in the box.",
    closing: "Questions? Just reply to this email." },
  auto_pickup: { title: "Thank you for your order",
    intro: "We have your order and we're checking it over now.\n\nThere's nothing to pay yet. Your next email from us will confirm your final total, how to pay and where to pick up.",
    steps: "We check your order and email your confirmation with the pickup address.\nYou pay using the details in that email, and we tell you when it's ready to collect.\nYou pick it up. The COA for your lot comes with it.",
    closing: "Questions? Just reply to this email." },
  auto_cash: { title: "Thank you for your order",
    intro: "We have your order and we're checking it over now.\n\nThere's nothing to pay yet. Your next email from us will confirm your final total and tell you where to pick up.",
    steps: "We check your order and email your confirmation with the pickup address.\nWe tell you when it's ready to collect.\nYou pick it up and pay in cash. The COA for your lot comes with it.",
    closing: "Questions? Just reply to this email." }
};
function welcomeEmail(id, items, pickup, cash) {
  let show = [];
  try {                                                // names and photos come from the store. If that fails the email just goes without them
    const all = {}; list("storeProducts").forEach(p => { all[p._id] = p; });
    const pics = JSON.parse(UrlFetchApp.fetch("https://spartanbio-labs.com/products/photos.json").getContentText());
    show = (items || []).filter(i => all[i.pid] && Number(i.qty) > 0 && Number(i.qty) < 1000).map(i => ({ name: all[i.pid].name, spec: all[i.pid].spec, qty: Math.floor(i.qty), img: pics[i.pid] || "" }));
  } catch (e) { Logger.log(e); }
  const key = cash ? "auto_cash" : pickup ? "auto_pickup" : "auto_ship", w = Object.assign({}, WORDS[key]);
  try {                                                // the wording saved in Admin > Emails. If it can't be read, the original is used
    const mine = (getDoc("meta/emails") || {})[key] || {};
    Object.keys(w).forEach(k => { if (typeof mine[k] === "string") w[k] = mine[k]; });
  } catch (e) { Logger.log(e); }
  // only the order number is filled in: the name is typed by the customer, so it never goes in an automatic email
  Object.keys(w).forEach(k => { w[k] = w[k].replace(/\{order\}/g, id).replace(/\{(name|total|payment)\}/g, ""); });
  const steps = w.steps.split("\n").map(t => t.trim()).filter(Boolean);
  return { title: w.title, order: id, items: show, intro: w.intro, steps: steps.length ? steps : null, closing: w.closing };
}
// every email after that, checked and sent by someone on the team in Ops
function sendFromOps(m, token) {
  const who = teamMember(token);
  if (!who) return { ok: false, error: "Sign out of Ops and back in, then try again." };
  const id = String(m.order || ""), body = String(m.body || "").trim(), html = String(m.html || "");
  if (!/^SB-[0-9]{6}-[A-Z0-9]{4}$/.test(id) || !/^[a-z0-9]{8,40}$/.test(String(m.key))) return { ok: false, error: "Bad request" };
  if (!body || body.length > 20000 || !html || html.length > 90000) return { ok: false, error: "The email is empty or too long." };
  const o = getDoc("orders/" + id), to = String((o && o.email) || "").trim();
  if (!okEmail(to)) return { ok: false, error: "This order has no working email address." };
  if (to.toLowerCase() !== String(m.to || "").trim().toLowerCase()) return { ok: false, error: "The email on this order just changed. Close this and check it." };
  if (emailsLeft(new Date().toISOString().slice(0, 10)) < 1) return { ok: false, error: "Gmail's daily limit is used up. Try tomorrow, or use your own mail app." };
  const log = "emailLog/" + id + "~" + m.key;            // the same tap sent twice (weak signal) goes out once
  if (!claim(log, { order: id, by: who, at: new Date().toISOString() })) return { ok: true, sent: to, again: true };
  try { mail(id, to, body, html); } catch (e) { del(log); throw e; }
  return { ok: true, sent: to };
}
// Google checks the sign-in itself; then the person has to be the owner or on the team
function teamMember(token) {
  if (!token) return "";
  const r = UrlFetchApp.fetch("https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=" + API_KEY, { method: "post", contentType: "application/json", muteHttpExceptions: true, payload: JSON.stringify({ idToken: token }) });
  if (r.getResponseCode() === 403) throw new Error("Google refused the sign-in check: " + r.getContentText().slice(0, 200));
  if (r.getResponseCode() !== 200) return "";
  const u = (JSON.parse(r.getContentText()).users || [])[0] || {}, email = String(u.email || "");
  if (!email || u.emailVerified !== true || u.disabled) return "";
  if (email.toLowerCase() === OWNER) return email;
  const t = getDoc("team/" + encodeURIComponent(email));
  return t && (t.role === "admin" || t.role === "rep") ? email : "";
}
const canReply = () => typeof Gmail !== "undefined";
// about 100 a day. The Gmail service doesn't say how many are left, so those are counted here
function emailsLeft(day) {
  if (!canReply()) return MailApp.getRemainingDailyQuota();
  const c = (PropertiesService.getScriptProperties().getProperty("SENT") || "").split("|");
  return 100 - (c[0] === day ? Number(c[1]) || 0 : 0);
}
// The first email about an order starts a conversation, and the rest are replies to it. Mail apps only keep them
// together when the subject stays the same and the reply names the first email's Message-ID.
function mail(order, to, body, html) {
  const subject = "Your Spartan Biolabs order " + order;
  if (!canReply()) { MailApp.sendEmail({ to: to, subject: subject, body: body, htmlBody: html, name: "Spartan Biolabs", replyTo: OWNER }); return; }
  // kept per order and address: if the address on the order changes, the new one gets its own conversation
  const who = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, to.toLowerCase())).replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
  const path = "emailLog/" + order + "~thread~" + who, first = getDoc(path), head = first && messageId(first.message);
  const sent = Gmail.Users.Messages.send(head ? { raw: mime(to, "Re: " + subject, body, html, head), threadId: first.thread } : { raw: mime(to, subject, body, html) }, "me");
  try {                                                // it's sent: nothing below may make it look like it failed
    if (!head) { if (first) del(path); claim(path, { message: sent.id, thread: sent.threadId }); }
    const day = new Date().toISOString().slice(0, 10);
    PropertiesService.getScriptProperties().setProperty("SENT", day + "|" + (101 - emailsLeft(day)));
  } catch (e) { Logger.log(e); }
}
// the first email's Message-ID, or "" if it was deleted from Gmail (then the next email starts a new conversation)
function messageId(id) {
  try {
    const m = Gmail.Users.Messages.get("me", id, { format: "metadata", metadataHeaders: ["Message-ID"] });
    if ((m.labelIds || []).indexOf("TRASH") >= 0) return "";
    const h = ((m.payload && m.payload.headers) || []).filter(x => /^message-id$/i.test(x.name))[0];
    return h && /^<[^<>\s]+>$/.test(h.value) ? h.value : "";
  } catch (e) { Logger.log(e); return ""; }
}
function mime(to, subject, body, html, replyTo) {
  const b64 = t => Utilities.base64Encode(t, Utilities.Charset.UTF_8).replace(/(.{76})/g, "$1\r\n"), cut = "spartan-" + Utilities.getUuid();
  const part = (type, t) => ["--" + cut, "Content-Type: " + type + "; charset=UTF-8", "Content-Transfer-Encoding: base64", "", b64(t)];
  const lines = ["From: Spartan Biolabs <" + OWNER + ">", "To: " + to, "Subject: " + subject]
    .concat(replyTo ? ["In-Reply-To: " + replyTo, "References: " + replyTo] : [])
    .concat(["MIME-Version: 1.0", 'Content-Type: multipart/alternative; boundary="' + cut + '"', ""], part("text/plain", body), part("text/html", html), ["--" + cut + "--", ""]);
  return Utilities.base64EncodeWebSafe(lines.join("\r\n"), Utilities.Charset.UTF_8);
}
// The look of every customer email, in parts. Only text, so the alerts script can read the newest one from the website
// (it reads what's between the two marks below) and falls back on its own copy.
// "light only" keeps the Gmail app from repainting it dark at night. Apps that repaint anyway are why the button has a gold edge.
const EMAIL_LOOK = /*look*/{
  "page": "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><meta name='color-scheme' content='light only'></head><body style='margin:0;padding:0;background:#f5f4f1'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='background:#f5f4f1'><tr><td align='center' style='padding:16px 6px'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='max-width:540px;background:#ffffff;border:1px solid #e6e0d2;border-radius:6px;overflow:hidden'><tr><td align='center' bgcolor='#0b0a08' style='background:#0b0a08;border-bottom:1px solid #cfa543;padding:22px 16px 18px'><a href='https://spartanbio-labs.com/' style='text-decoration:none'><img src='https://spartanbio-labs.com/images/helmet-192.png' width='44' alt='' style='display:block;margin:0 auto 10px;width:44px;height:auto;border:0'><span style='font-family:Georgia,serif;font-size:14px;letter-spacing:4px;color:#e8c874'>SPARTAN BIOLABS</span></a></td></tr><tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;padding:30px 24px 18px'><div style='font-family:Georgia,serif;font-size:24px;line-height:1.3;margin:0 0 4px'>{{title}}</div><div style='color:#6f6656;font-size:13px'>Order {{order}}</div></td></tr>{{intro}}{{items}}{{box}}{{steps}}{{place}}{{closing}}<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;font-size:12px;color:#6f6656;border-top:1px solid #e6e0d2;padding:18px 24px 22px;text-align:center'><a href='https://spartanbio-labs.com/' style='color:#7a5a14;text-decoration:none'>spartanbio-labs.com</a><br>Research use only.<br>Not for human or veterinary use.</td></tr></table></td></tr></table></body></html>",
  "text": "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'>{{text}}</td></tr>",
  "head": "<div style='color:#6f6656;font-size:11px;letter-spacing:2px;margin:0 0 6px'>{{text}}</div>",
  "items": "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>{{items}}</table>{{sums}}</td></tr>",
  "item": "<tr><td width='64' style='padding:12px 16px 12px 0;border-top:1px solid #e6e0d2;'>{{photo}}</td><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;border-top:1px solid #e6e0d2;padding:12px 0;font-size:15px;line-height:1.5'>{{name}}<br><span style='color:#6f6656;font-size:13px'>{{spec}}Qty {{qty}}</span></td><td align='right' style='font-family:Helvetica,Arial,sans-serif;color:#24211b;border-top:1px solid #e6e0d2;padding:12px 0;font-size:15px;white-space:nowrap'>{{amt}}</td></tr>",
  "photo": "<img src='https://spartanbio-labs.com/{{src}}' width='64' alt='' style='display:block;width:64px;height:auto;border:0;border-radius:4px'>",
  "sums": "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='border-top:1px solid #e6e0d2;padding-top:10px'>{{rows}}</table>",
  "sum": "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#6f6656;font-size:14px;padding:3px 0'>{{label}}</td><td align='right' style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:14px;padding:3px 0'>{{value}}</td></tr>",
  "total": "<tr><td style='font-family:Georgia,serif;color:#24211b;font-size:18px;padding:8px 0 0'>Total</td><td align='right' style='font-family:Georgia,serif;color:#24211b;font-size:18px;padding:8px 0 0'>{{value}}</td></tr>",
  "box": "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='border-top:1px solid #cfa543;border-bottom:1px solid #cfa543;padding:14px 0'><tr><td>{{head}}<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>{{rows}}</table></td></tr></table></td></tr>",
  "cell": "<tr><td valign='top' style='font-family:Helvetica,Arial,sans-serif;color:#6f6656;font-size:14px;line-height:1.5;padding:4px 16px 4px 0;white-space:nowrap'>{{label}}</td><td align='right' style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.5;padding:4px 0'>{{value}}</td></tr>",
  "button": "<tr><td style='font-family:Georgia,serif;color:#24211b;font-size:17px;line-height:1.4;padding:4px 12px 4px 0'>{{label}}</td><td align='right' style='padding:4px 0'><a href='{{url}}' style='font-family:Helvetica,Arial,sans-serif;display:inline-block;background:#14120e;border:1px solid #cfa543;color:#e8c874;text-decoration:none;font-size:15px;letter-spacing:.5px;line-height:20px;white-space:nowrap;border-radius:4px;padding:10px 22px'>{{text}}</a></td></tr>",
  "buttonBelow": "<tr><td align='center' style='font-family:Georgia,serif;color:#24211b;font-size:18px;line-height:1.4;padding:4px 0 14px'>{{label}}</td></tr><tr><td align='center' style='padding:0 0 4px'><a href='{{url}}' style='font-family:Helvetica,Arial,sans-serif;display:inline-block;background:#14120e;border:1px solid #cfa543;color:#e8c874;text-decoration:none;font-size:15px;letter-spacing:.5px;line-height:20px;white-space:nowrap;border-radius:4px;padding:10px 22px'>{{text}}</a></td></tr>",
  "steps": "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'>{{head}}<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>{{steps}}</table></td></tr>",
  "step": "<tr><td width='24' valign='top' style='font-family:Georgia,serif;font-size:15px;line-height:1.6;padding:3px 0;color:#8f6a1a'>{{n}}</td><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:3px 0'>{{text}}</td></tr>",
  "place": "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'>{{head}}{{text}}</td></tr>"
}/*end*/;
// The same function is in admin/emails.js and admin/alerts/SpartanAlerts.gs: change both.
function emailHtml(m, look) {
  const L = look || EMAIL_LOOK, e = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;"), br = t => e(t).replace(/\n/g, "<br>");
  const put = (part, v) => L[part].replace(/\{\{(\w+)\}\}/g, (all, k) => v[k] == null ? "" : v[k]);      // values are escaped before they get here
  const head = t => t ? put("head", { text: e(t).toUpperCase() }) : "", text = t => t ? put("text", { text: br(t) }) : "", p = m.box;
  const items = (m.items || []).map(i => put("item", { photo: i.img ? put("photo", { src: e(i.img) }) : "", name: e(i.name), spec: e(i.spec ? i.spec + ", " : ""), qty: e(i.qty), amt: e(i.amt || "") })).join("");
  const sums = (m.rows || []).map(r => put("sum", { label: e(r[0]), value: e(r[1]) })).join("") + (m.total ? put("total", { value: e(m.total) }) : "");
  // a short label sits beside its button; a longer one goes above it, or phones squeeze it into a thin column
  const btn = b => put(String(b[0]).length + String(b[1]).length > 20 ? "buttonBelow" : "button", { label: e(b[0]), text: e(b[1]), url: e(b[2]) });
  return put("page", { title: e(m.title), order: e(m.order), intro: text(m.intro), closing: text(m.closing),
    items: items ? put("items", { items: items, sums: sums ? put("sums", { rows: sums }) : "" }) : "",
    box: p ? put("box", { head: head(p.head), rows: p.cells.map(c => put("cell", { label: e(c[0]), value: br(c[1]) })).join("") + (p.btn ? btn(p.btn) : "") }) : "",
    steps: m.steps ? put("steps", { head: head("What happens next"), steps: m.steps.map((s, i) => put("step", { n: i + 1, text: e(s) })).join("") }) : "",
    place: m.place ? put("place", { head: head(m.place[0]), text: br(m.place[1]) }) : "" });
}
// the same email as plain text, for mail apps that don't show pictures
function emailText(m) {
  const L = [m.title, "Order " + m.order, "", m.intro, ""];
  (m.items || []).forEach(i => L.push(i.qty + " x " + [i.name, i.spec].filter(Boolean).join(" ") + (i.amt ? ": " + i.amt : "")));
  (m.rows || []).forEach(r => L.push(r[0] + ": " + r[1]));
  if (m.total) L.push("Total: " + m.total);
  if (m.box) L.push("", ...(m.box.head ? [m.box.head.toUpperCase()] : []), ...m.box.cells.map(c => c[0] + ": " + c[1]), ...(m.box.btn ? [m.box.btn[0] + " (" + m.box.btn[1] + "): " + m.box.btn[2]] : []));
  if (m.steps) L.push("", "WHAT HAPPENS NEXT", ...m.steps.map((s, i) => i + 1 + ". " + s));
  if (m.place) L.push("", m.place[0].toUpperCase(), m.place[1]);
  if (m.closing) L.push("", m.closing);
  L.push("", "Spartan Biolabs, https://spartanbio-labs.com", "Research use only. Not for human or veterinary use.");
  return L.join("\n");
}
// the look as it is on the website now, so a new design doesn't need a new script. It's read as text and never run
function newestLook() {
  try {
    const t = /\/\*look\*\/([\s\S]*?)\/\*end\*\//.exec(UrlFetchApp.fetch("https://spartanbio-labs.com/admin/emails.js").getContentText());
    const L = JSON.parse(t[1]);
    if (Object.keys(EMAIL_LOOK).every(k => typeof L[k] === "string") && L.page.indexOf("{{intro}}") > 0) return L;
  } catch (e) { Logger.log(e); }
  return EMAIL_LOOK;
}
// run from the editor to see the automatic email in your own inbox, with a reply under it
function tryEmail() {
  const m = welcomeEmail("SB-000000-TEST", list("storeProducts").filter(p => !p.hidden).slice(0, 2).map(p => ({ pid: p._id, qty: 1 })));
  const id = "SB-000000-T" + Date.now().toString(36).slice(-3).toUpperCase();
  m.order = id; mail(id, OWNER, emailText(m), emailHtml(m, newestLook()));
  m.title = "This is a reply"; m.items = m.steps = null; m.intro = "It should sit in the same conversation as the email before it."; mail(id, OWNER, emailText(m), emailHtml(m, newestLook()));
  Logger.log("Sent 2 to " + OWNER + ". They should show as one conversation.");
}

// ---- who gets it: every registered phone whose person is still the owner or on the team
function devices() {
  const team = {}; list("team").forEach(t => { team[t._id] = t.role; });
  return list("pushTokens").filter(d => d.token && d.email && (String(d.email).toLowerCase() === OWNER || team[String(d.email).toLowerCase()]));
}
function sendAll(msg) {
  let n = 0;
  devices().forEach(d => { if (push(d, msg) === "ok") n++; });
  return n;
}
function push(d, msg) {
  const r = UrlFetchApp.fetch("https://fcm.googleapis.com/v1/projects/" + PROJECT + "/messages:send", {
    method: "post", contentType: "application/json", muteHttpExceptions: true,
    headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT },
    payload: JSON.stringify({ message: { token: d.token,
      webpush: { headers: { Urgency: "high", TTL: "86400" }, data: { title: msg.title, body: msg.body, url: msg.url, tag: msg.tag } } } })
  });
  const code = r.getResponseCode();
  if (code === 200) return "ok";
  const txt = r.getContentText();
  // the phone uninstalled the app or turned alerts off: forget it
  if (code === 404 || /UNREGISTERED|registration-token-not-registered|INVALID_ARGUMENT/.test(txt)) { try { del("pushTokens/" + encodeURIComponent(d._id)); } catch (e) {} return "gone"; }
  Logger.log("FCM " + code + " " + txt);
  return "error " + code;
}

// ---- Firestore over REST, as the owner (the security rules don't apply to the owner's own account)
function api(method, url, payload) {
  const opt = { method: method, muteHttpExceptions: true, headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken(), "x-goog-user-project": PROJECT } };
  if (payload) { opt.contentType = "application/json"; opt.payload = JSON.stringify(payload); }
  return UrlFetchApp.fetch(url, opt);
}
function getDoc(path) {
  const r = api("get", FS + "/" + path);
  if (r.getResponseCode() === 404) return null;
  if (r.getResponseCode() !== 200) throw new Error("Firestore " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  return plain(JSON.parse(r.getContentText()));
}
function list(col) {
  let rows = [], tok = "";
  do {
    const r = api("get", FS + "/" + col + "?pageSize=300" + (tok ? "&pageToken=" + encodeURIComponent(tok) : ""));
    if (r.getResponseCode() !== 200) throw new Error("Firestore " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
    const j = JSON.parse(r.getContentText());
    rows = rows.concat((j.documents || []).map(plain)); tok = j.nextPageToken || "";
  } while (tok);
  return rows;
}
function query(col, where) {
  const r = api("post", FS + ":runQuery", { structuredQuery: { from: [{ collectionId: col }], where: where } });
  if (r.getResponseCode() !== 200) throw new Error("Firestore " + r.getResponseCode() + ": " + r.getContentText().slice(0, 200));
  return JSON.parse(r.getContentText()).filter(x => x.document).map(x => plain(x.document));
}
// create only if it doesn't exist yet (so two pings at once can't both announce the same order)
function claim(path, data) {
  const i = path.lastIndexOf("/"), col = path.slice(0, i), id = path.slice(i + 1);
  const fields = {}; Object.keys(data).forEach(k => { fields[k] = { stringValue: String(data[k]) }; });
  const r = api("post", FS + "/" + col + "?documentId=" + encodeURIComponent(id), { fields: fields });
  return r.getResponseCode() === 200;
}
function del(path) { api("delete", FS + "/" + path); }
function plain(d) {
  const o = { _id: decodeURIComponent(String(d.name || "").split("/").pop()) };
  Object.keys(d.fields || {}).forEach(k => { o[k] = val(d.fields[k]); });
  return o;
}
function val(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("timestampValue" in v) return v.timestampValue;
  if ("nullValue" in v) return null;
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(val);
  if ("mapValue" in v) { const o = {}; Object.keys(v.mapValue.fields || {}).forEach(k => { o[k] = val(v.mapValue.fields[k]); }); return o; }
  return null;
}
