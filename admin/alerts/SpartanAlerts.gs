// Spartan Ops phone alerts and customer order emails (version 10)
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
const VERSION = 10;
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
  const v = orderView(o), a = newestKit().alert;
  const sent = sendAll({ title: fillTemplate(a.title, v, true).slice(0, 100), body: fillTemplate(a.body, v, true).slice(0, 300), url: "./ops/#orders", tag: "order-" + id });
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
  const m = welcomeEmail(o);
  try { mail(o._id, to, m.body, m.html); } catch (e) { del("emailLog/" + o._id); throw e; }   // the 5-minute check tries again
  return true;
}
// what the templates may show about an order. Never the name, address or notes: the customer typed those
function orderView(o) {
  const money = n => "$" + (Number(n) || 0).toFixed(2), pay = ["Zelle", "Card", "Cash"].indexOf(o.pay) >= 0 ? o.pay : "", v = { order: o._id, any: true, payment: pay, pickup: o.method === "pickup", items: [], store: {} };
  v.ship = !v.pickup; v.cash = pay === "Cash"; v.card = pay === "Card"; v.zelle = pay === "Zelle";
  ["subtotal", "shipping", "total"].forEach(k => { v[k + "Text"] = money(o[k]); });
  v.totalShort = v.totalText.replace(/\.00$/, "");
  return v;
}
function welcomeEmail(o) {
  const v = orderView(o);
  try {                                                // names and photos come from the store. If that fails the email just goes without them
    const all = {}; list("storeProducts").forEach(p => { all[p._id] = p; });
    const pics = JSON.parse(UrlFetchApp.fetch("https://spartanbio-labs.com/products/photos.json").getContentText());
    v.items = (o.items || []).filter(i => all[i.pid] && Number(i.qty) > 0 && Number(i.qty) < 1000).map(i => Object.assign({}, all[i.pid], { qty: Math.floor(i.qty), img: pics[i.pid] || "", priceText: "$" + (Number(all[i.pid].price) || 0).toFixed(2) }));
    v.store = getDoc("store/settings") || {};          // what the store shows everyone, such as the pickup area
  } catch (e) { Logger.log(e); }
  const k = newestKit(), w = wording(k.auto.filter(a => v[a[0]] === true)[0][1]), known = { order: v.order, total: v.totalText, payment: v.payment };
  Object.keys(w).forEach(x => { if (!(x in v)) v[x] = w[x].replace(/\{(\w+)\}/g, (all, n) => known[n] || ""); });
  v.steps = String(v.steps || "").split("\n").map(t => t.trim()).filter(Boolean);
  return { body: fillTemplate(k.text.join("\n"), v, true), html: fillTemplate(k.html.join("\n"), v) };
}
// every email after that, checked and sent by someone on the team in Ops
function sendFromOps(m, token) {
  const who = teamMember(token);
  if (!who) return { ok: false, error: "Sign out of Ops and back in, then try again." };
  const id = String(m.order || ""), body = String(m.body || "").trim(), html = String(m.html || "");
  if (!/^SB-[0-9]{6}-[A-Z0-9]{4}$/.test(id) || !/^[a-z0-9]{8,40}$/.test(String(m.key))) return { ok: false, error: "Bad request" };
  if (!body || body.length > 20000 || !html || html.length > 90000) return { ok: false, error: "The email is empty or too long." };
  // up to 3 PDFs, such as a receipt or a COA
  const files = Array.isArray(m.files) ? m.files.map(f => ({ name: String((f && f.name) || "").replace(/[^\w .()-]/g, "").slice(0, 80), data: String((f && f.data) || "") })) : [];
  if (files.length > 3 || files.some(f => !/\.pdf$/i.test(f.name) || !/^JVBER[A-Za-z0-9+\/]*={0,2}$/.test(f.data)) || files.reduce((n, f) => n + f.data.length, 0) > 12e6) return { ok: false, error: "Only PDFs can be attached: up to 3, and 8 MB together." };
  const o = getDoc("orders/" + id), to = String((o && o.email) || "").trim();
  if (!okEmail(to)) return { ok: false, error: "This order has no working email address." };
  if (to.toLowerCase() !== String(m.to || "").trim().toLowerCase()) return { ok: false, error: "The email on this order just changed. Close this and check it." };
  if (emailsLeft(new Date().toISOString().slice(0, 10)) < 1) return { ok: false, error: "Gmail's daily limit is used up. Try tomorrow, or use your own mail app." };
  const log = "emailLog/" + id + "~" + m.key;            // the same tap sent twice (weak signal) goes out once
  if (!claim(log, { order: id, by: who, at: new Date().toISOString() })) return { ok: true, sent: to, again: true };
  try { mail(id, to, body, html, files); } catch (e) { del(log); throw e; }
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
function mail(order, to, body, html, files) {
  const all = wording("all"), one = t => String(t || "").replace(/\s+/g, " ").trim().slice(0, 150);
  const subject = one(all.subject).indexOf("{order}") >= 0 ? one(all.subject).replace(/\{order\}/g, order) : "Your Spartan Biolabs order " + order;
  const sender = one(all.sender).replace(/["<>\\]/g, "") || "Spartan Biolabs";
  const from = okEmail(one(all.from)) ? one(all.from) : OWNER;      // room for an address of our own, once Gmail is set up to send as it
  if (!canReply()) {
    MailApp.sendEmail({ to: to, subject: subject, body: body, htmlBody: html, name: sender, replyTo: from, attachments: (files || []).map(f => Utilities.newBlob(Utilities.base64Decode(f.data), "application/pdf", f.name)) });
    return;
  }
  // kept per order and address: if the address on the order changes, the new one gets its own conversation
  const who = Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, to.toLowerCase())).replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
  const path = "emailLog/" + order + "~thread~" + who, first = getDoc(path), head = first && messageId(first.message);
  const raw = (subj, reply) => mime({ from: from, sender: sender, to: to, subject: subj, body: body, html: html, files: files || [], reply: reply });
  // a reply keeps the subject the conversation started with, even if the wording was changed since
  const sent = Gmail.Users.Messages.send(head ? { raw: raw("Re: " + (first.subject || "Your Spartan Biolabs order " + order), head), threadId: first.thread } : { raw: raw(subject) }, "me");
  try {                                                // it's sent: nothing below may make it look like it failed
    if (!head) { if (first) del(path); claim(path, { message: sent.id, thread: sent.threadId, subject: subject }); }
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
function mime(m) {
  const wrap = t => t.replace(/(.{76})/g, "$1\r\n"), b64 = t => Utilities.base64Encode(t, Utilities.Charset.UTF_8), id = Utilities.getUuid(), alt = "alt-" + id, mix = "mix-" + id;
  // accents and symbols in a subject or name have to be encoded, in short pieces
  const word = t => /^[ -~]*$/.test(t) ? t : (Array.from(t).join("\u0000").match(/(?:[^\u0000]+\u0000?){1,10}/g) || []).map(p => "=?UTF-8?B?" + b64(p.replace(/\u0000/g, "")) + "?=").join("\r\n ");
  const name = /^[ -~]*$/.test(m.sender) ? '"' + m.sender + '"' : word(m.sender);
  const part = (type, t) => ["--" + alt, "Content-Type: " + type + "; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(b64(t))];
  const both = ['Content-Type: multipart/alternative; boundary="' + alt + '"', ""].concat(part("text/plain", m.body), part("text/html", m.html), ["--" + alt + "--", ""]);
  const lines = ["From: " + name + " <" + m.from + ">", "To: " + m.to, "Subject: " + word(m.subject)]
    .concat(m.reply ? ["In-Reply-To: " + m.reply, "References: " + m.reply] : [], ["MIME-Version: 1.0"])
    .concat(!m.files.length ? both : ['Content-Type: multipart/mixed; boundary="' + mix + '"', "", "--" + mix].concat(both,
      ...m.files.map(f => ["--" + mix, 'Content-Type: application/pdf; name="' + f.name + '"', 'Content-Disposition: attachment; filename="' + f.name + '"', "Content-Transfer-Encoding: base64", "", wrap(f.data)]), ["--" + mix + "--", ""]));
  return Utilities.base64EncodeWebSafe(lines.join("\r\n"), Utilities.Charset.UTF_8);
}
// Everything about the customer emails that isn't code: the layout (html, and text for apps without pictures), the original
// wording, which thank-you email an order gets, and the phone alert. It has to stay plain JSON between the two marks: the
// alerts script reads it from the website for every email, so a change here never needs a new script.
// "light only" keeps the Gmail app from repainting the email dark at night. Apps that repaint anyway are why the button has a gold edge.
const EMAIL_KIT = /*kit*/{
  "html": [
    "<!DOCTYPE html><html lang='en'><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><meta name='color-scheme' content='light only'></head>",
    "<body style='margin:0;padding:0;background:#f5f4f1'>",
    "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='background:#f5f4f1'><tr><td align='center' style='padding:16px 6px'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='max-width:540px;background:#ffffff;border:1px solid #e6e0d2;border-radius:6px;overflow:hidden'><tr><td align='center' bgcolor='#0b0a08' style='background:#0b0a08;border-bottom:1px solid #cfa543;padding:22px 16px 18px'><a href='https://spartanbio-labs.com/' style='text-decoration:none'><img src='https://spartanbio-labs.com/images/helmet-192.png' width='44' alt='' style='display:block;margin:0 auto 10px;width:44px;height:auto;border:0'><span style='font-family:Georgia,serif;font-size:14px;letter-spacing:4px;color:#e8c874'>SPARTAN BIOLABS</span></a></td></tr>",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;padding:30px 24px 18px'><div style='font-family:Georgia,serif;font-size:24px;line-height:1.3;margin:0 0 4px'>{{title}}</div><div style='color:#6f6656;font-size:13px'>Order {{order}}</div></td></tr>",
    "{{#intro}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'>{{intro|br}}</td></tr>",
    "{{/intro}}",
    "{{#items.0}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>",
    "{{#items}}",
    "<tr><td width='64' style='padding:12px 16px 12px 0;border-top:1px solid #e6e0d2;'>{{#img}}<img src='https://spartanbio-labs.com/{{img}}' width='64' alt='' style='display:block;width:64px;height:auto;border:0;border-radius:4px'>{{/img}}</td><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;border-top:1px solid #e6e0d2;padding:12px 0;font-size:15px;line-height:1.5'>{{name}}<br><span style='color:#6f6656;font-size:13px'>{{#spec}}{{spec}}, {{/spec}}Qty {{qty}}</span></td><td align='right' style='font-family:Helvetica,Arial,sans-serif;color:#24211b;border-top:1px solid #e6e0d2;padding:12px 0;font-size:15px;white-space:nowrap'>{{amt}}</td></tr>",
    "{{/items}}",
    "</table>",
    "{{#sums}}",
    "<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='border-top:1px solid #e6e0d2;padding-top:10px'>",
    "{{#rows}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#6f6656;font-size:14px;padding:3px 0'>{{label}}</td><td align='right' style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:14px;padding:3px 0'>{{value}}</td></tr>",
    "{{/rows}}",
    "{{#total}}",
    "<tr><td style='font-family:Georgia,serif;color:#24211b;font-size:18px;padding:8px 0 0'>Total</td><td align='right' style='font-family:Georgia,serif;color:#24211b;font-size:18px;padding:8px 0 0'>{{total}}</td></tr>",
    "{{/total}}",
    "</table>",
    "{{/sums}}",
    "</td></tr>",
    "{{/items.0}}",
    "{{#box}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0' style='border-top:1px solid #cfa543;border-bottom:1px solid #cfa543;padding:14px 0'><tr><td>{{#head}}<div style='color:#6f6656;font-size:11px;letter-spacing:2px;margin:0 0 6px'>{{head|upper}}</div>{{/head}}<table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>",
    "{{#cells}}",
    "<tr><td valign='top' style='font-family:Helvetica,Arial,sans-serif;color:#6f6656;font-size:14px;line-height:1.5;padding:4px 16px 4px 0;white-space:nowrap'>{{label}}</td><td align='right' style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.5;padding:4px 0'>{{value|br}}</td></tr>",
    "{{/cells}}",
    "{{#btn}}",
    "{{^long}}",
    "<tr><td style='font-family:Georgia,serif;color:#24211b;font-size:17px;line-height:1.4;padding:4px 12px 4px 0'>{{label}}</td><td align='right' style='padding:4px 0'><a href='{{url}}' style='font-family:Helvetica,Arial,sans-serif;display:inline-block;background:#14120e;border:1px solid #cfa543;color:#e8c874;text-decoration:none;font-size:15px;letter-spacing:.5px;line-height:20px;white-space:nowrap;border-radius:4px;padding:10px 22px'>{{text}}</a></td></tr>",
    "{{/long}}",
    "{{#long}}",
    "<tr><td align='center' style='font-family:Georgia,serif;color:#24211b;font-size:18px;line-height:1.4;padding:4px 0 14px'>{{label}}</td></tr><tr><td align='center' style='padding:0 0 4px'><a href='{{url}}' style='font-family:Helvetica,Arial,sans-serif;display:inline-block;background:#14120e;border:1px solid #cfa543;color:#e8c874;text-decoration:none;font-size:15px;letter-spacing:.5px;line-height:20px;white-space:nowrap;border-radius:4px;padding:10px 22px'>{{text}}</a></td></tr>",
    "{{/long}}",
    "{{/btn}}",
    "</table></td></tr></table></td></tr>",
    "{{/box}}",
    "{{#steps.0}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'><div style='color:#6f6656;font-size:11px;letter-spacing:2px;margin:0 0 6px'>WHAT HAPPENS NEXT</div><table role='presentation' width='100%' cellpadding='0' cellspacing='0' border='0'>",
    "{{#steps}}",
    "<tr><td width='24' valign='top' style='font-family:Georgia,serif;font-size:15px;line-height:1.6;padding:3px 0;color:#8f6a1a'>{{@n}}</td><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:3px 0'>{{.}}</td></tr>",
    "{{/steps}}",
    "</table></td></tr>",
    "{{/steps.0}}",
    "{{#place}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'><div style='color:#6f6656;font-size:11px;letter-spacing:2px;margin:0 0 6px'>{{head|upper}}</div>{{text|br}}</td></tr>",
    "{{/place}}",
    "{{#closing}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;'>{{closing|br}}</td></tr>",
    "{{/closing}}",
    "<tr><td style='font-family:Helvetica,Arial,sans-serif;color:#24211b;font-size:15px;line-height:1.6;padding:0 24px 24px;font-size:12px;color:#6f6656;border-top:1px solid #e6e0d2;padding:18px 24px 22px;text-align:center'><a href='https://spartanbio-labs.com/' style='color:#7a5a14;text-decoration:none'>spartanbio-labs.com</a><br>Research use only.<br>Not for human or veterinary use.</td></tr></table></td></tr></table></body></html>"
  ],
  "text": [
    "{{title}}",
    "Order {{order}}",
    "",
    "{{intro}}",
    "",
    "{{#items}}",
    "{{qty}} x {{name}}{{#spec}} {{spec}}{{/spec}}{{#amt}}: {{amt}}{{/amt}}",
    "{{/items}}",
    "{{#rows}}",
    "{{label}}: {{value}}",
    "{{/rows}}",
    "{{#total}}",
    "Total: {{total}}",
    "{{/total}}",
    "{{#box}}",
    "",
    "{{#head}}",
    "{{head|upper}}",
    "{{/head}}",
    "{{#cells}}",
    "{{label}}: {{value}}",
    "{{/cells}}",
    "{{#btn}}",
    "{{label}} ({{text}}): {{url}}",
    "{{/btn}}",
    "{{/box}}",
    "{{#steps.0}}",
    "",
    "WHAT HAPPENS NEXT",
    "{{/steps.0}}",
    "{{#steps}}",
    "{{@n}}. {{.}}",
    "{{/steps}}",
    "{{#place}}",
    "",
    "{{head|upper}}",
    "{{text}}",
    "{{/place}}",
    "{{#closing}}",
    "",
    "{{closing}}",
    "{{/closing}}",
    "",
    "Spartan Biolabs, https://spartanbio-labs.com",
    "Research use only. Not for human or veterinary use."
  ],
  "auto": [["cash","auto_cash"],["pickup","auto_pickup"],["any","auto_ship"]],
  "alert": {"title":"New website order","body":"{{order}} · {{totalShort}}{{#payment}} · {{payment}}{{/payment}}"},
  "words": {
    "all": {
      "subject": "Your Spartan Biolabs order {order}",
      "sender": "Spartan Biolabs"
    },
    "auto_ship": {
      "title": "Thank you for your order",
      "intro": "We have your order and we're checking it over now.\n\nThere's nothing to pay yet. Your next email from us will confirm your final total and show you how to pay.",
      "steps": "We check your order and email your confirmation.\nYou pay using the details in that email.\nWe ship within 1 to 2 business days of your payment and send your UPS tracking number. The COA for your lot is in the box.",
      "closing": "Questions? Just reply to this email."
    },
    "auto_pickup": {
      "title": "Thank you for your order",
      "intro": "We have your order and we're checking it over now.\n\nThere's nothing to pay yet. Your next email from us will confirm your final total, how to pay and where to pick up.",
      "steps": "We check your order and email your confirmation with the pickup address.\nYou pay using the details in that email, and we tell you when it's ready to collect.\nYou pick it up. The COA for your lot comes with it.",
      "closing": "Questions? Just reply to this email."
    },
    "auto_cash": {
      "title": "Thank you for your order",
      "intro": "We have your order and we're checking it over now.\n\nThere's nothing to pay yet. Your next email from us will confirm your final total and tell you where to pick up.",
      "steps": "We check your order and email your confirmation with the pickup address.\nWe tell you when it's ready to collect.\nYou pick it up and pay in cash. The COA for your lot comes with it.",
      "closing": "Questions? Just reply to this email."
    },
    "confirm_zelle_ship": {
      "title": "Your order is confirmed",
      "intro": "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay with {payment}.",
      "closing": "Once your payment arrives, we ship within 1 to 2 business days and send you the UPS tracking number.\n\nIf anything looks wrong, reply to this email before you pay."
    },
    "confirm_card_ship": {
      "title": "Your order is confirmed",
      "intro": "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay by card.",
      "label": "Pay by card",
      "closing": "Once your payment arrives, we ship within 1 to 2 business days and send you the UPS tracking number.\n\nIf anything looks wrong, reply to this email before you pay."
    },
    "confirm_zelle_pickup": {
      "title": "Your order is confirmed",
      "intro": "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay with {payment}.",
      "closing": "Once your payment arrives, we get your order ready and email you when you can pick it up. Please wait for that email before you come.\n\nIf anything looks wrong, reply to this email before you pay."
    },
    "confirm_card_pickup": {
      "title": "Your order is confirmed",
      "intro": "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay by card.",
      "label": "Pay by card",
      "closing": "Once your payment arrives, we get your order ready and email you when you can pick it up. Please wait for that email before you come.\n\nIf anything looks wrong, reply to this email before you pay."
    },
    "confirm_cash": {
      "title": "Your order is confirmed",
      "intro": "Hi {name},\n\nWe've checked your order. Your final total is below, and you pay in cash when you pick it up.",
      "closing": "Please wait for our \"ready for pickup\" email before you come. Exact cash helps, if you have it.\n\nIf anything looks wrong, just reply to this email."
    },
    "paid_ship": {
      "title": "We got your payment",
      "intro": "Hi {name},\n\nYour {payment} payment of {total} is in. Thank you!",
      "closing": "We're packing your order now. It ships within 1 to 2 business days, and we'll send you the UPS tracking number.\n\nQuestions? Just reply to this email."
    },
    "paid_pickup": {
      "title": "We got your payment",
      "intro": "Hi {name},\n\nYour {payment} payment of {total} is in. Thank you!",
      "closing": "We're getting your order ready now. We'll email you when you can pick it up.\n\nQuestions? Just reply to this email."
    },
    "shipped": {
      "title": "Your order is on its way",
      "intro": "Hi {name},\n\nYour order has shipped with UPS.",
      "button": "Track",
      "closing": "UPS can take a few hours to show the first scan. The COA for your lot is in the box.\n\nIf the package arrives damaged or something is missing, reply to this email with a photo within 7 days."
    },
    "ready_paid": {
      "title": "Ready for pickup",
      "intro": "Hi {name},\n\nYour order is packed and waiting for you. It's already paid, so there's nothing to bring but your order number.",
      "closing": "The COA for your lot comes with your order.\n\nCan't make it? Reply to this email and we'll find another time."
    },
    "ready_cash": {
      "title": "Ready for pickup",
      "intro": "Hi {name},\n\nYour order is packed and waiting for you. Please bring {total} in cash.",
      "closing": "The COA for your lot comes with your order.\n\nCan't make it? Reply to this email and we'll find another time."
    },
    "delivered": {
      "title": "Your order was delivered",
      "intro": "Hi {name},\n\nYour order has been delivered. Thank you for ordering from us. We'd love to know how we did.",
      "label": "How did we do?",
      "button": "Leave a review",
      "closing": "Something not right? Reply to this email and we'll sort it out."
    },
    "collected": {
      "title": "Thank you for picking up",
      "intro": "Hi {name},\n\nThank you for picking up your order. We'd love to know how we did.",
      "label": "How did we do?",
      "button": "Leave a review",
      "closing": "Something not right? Reply to this email and we'll sort it out."
    },
    "cancelled": {
      "title": "Your order was cancelled",
      "intro": "Hi {name},\n\nYour order has been cancelled, and nothing will be sent.",
      "closing": "If you already paid or didn't ask for this, reply to this email and we'll sort it out."
    }
  }
}/*end*/;
// Fills a template: {{x}} the value, {{#x}}…{{/x}} for each one or only if there is one, {{^x}}…{{/x}} only if there's
// none, {{.}} the item itself, {{@n}} its number. |upper, |br (line breaks) and |lines (one item per line) change a value.
// Everything is escaped, and a template can only show what it's given: it can't run anything.
// The same function is in admin/emails.js and admin/alerts/SpartanAlerts.gs.
function fillTemplate(template, data, plain) {
  const esc = t => plain ? t : t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  const own = (v, k) => v != null && Object.prototype.hasOwnProperty.call(Object(v), k) ? v[k] : undefined;
  // a line that holds only an opening or closing tag leaves no empty line behind
  const parts = template.replace(/^[ \t]*(\{\{[#^\/][^{}]+\}\})[ \t]*\n/gm, "$1").split(/\{\{([#^\/]?)(\.|@n|\w+(?:\.\w+)*)((?:\|\w+)*)\}\}/);
  const find = (name, scopes) => {
    for (let i = scopes.length - 1; i >= 0; i--) {
      const v = name === "." ? own(scopes[i], ".") : name.split(".").reduce(own, scopes[i]);
      if (v !== undefined) return v;
    }
    return "";
  };
  const run = (from, scopes, show, open) => {
    let s = "", i = from;
    for (;;) {
      if (show) s += parts[i];
      if (i + 1 >= parts.length) { if (open) throw new Error("Not closed: " + open); return [s, i]; }
      const kind = parts[i + 1], name = parts[i + 2], how = parts[i + 3]; i += 4;
      if (kind === "/") { if (name !== open) throw new Error("Closed too early: " + name); return [s, i]; }
      let v = find(name, scopes);
      if (/\|lines/.test(how) && !Array.isArray(v)) v = String(v).split("\n").map(t => t.trim()).filter(Boolean);
      if (!kind) {
        if (!show) continue;
        let t = v === null || typeof v === "object" ? "" : String(v);
        if (/\|upper/.test(how)) t = t.toUpperCase();
        t = esc(t); s += /\|br/.test(how) && !plain ? t.replace(/\n/g, "<br>") : t;
        continue;
      }
      let each = Array.isArray(v) ? v : v ? [v] : [];
      if (kind === "^") each = each.length ? [] : [{}];
      let next = i;
      if (!show || !each.length) next = run(i, scopes, false, name)[1];
      else each.forEach((x, n) => { const r = run(i, scopes.concat([Object.assign({}, typeof x === "object" ? x : {}, { ".": x, "@n": n + 1 })]), true, name); s += r[0]; next = r[1]; });
      i = next;
    }
  };
  return run(0, [data], true, "")[0];
}
// the newest kit from the website. It's read as data and never run, and tried out first: if the website is down or
// something in it is broken, the copy above is used, so an email always goes out
let kitNow = null;
function newestKit() {
  if (kitNow) return kitNow;
  try {
    const t = /\/\*kit\*\/([\s\S]*?)\/\*end\*\//.exec(UrlFetchApp.fetch("https://spartanbio-labs.com/admin/emails.js").getContentText()), k = JSON.parse(t[1]);
    const v = { order: "SB-TRY", title: "Title", intro: "Intro", items: [{ name: "Item", qty: 1 }], steps: ["One"] };
    const h = fillTemplate(k.html.join("\n"), v), x = fillTemplate(k.text.join("\n"), v, true);
    if (![h, x].every(e => /SB-TRY/.test(e) && /Intro/.test(e) && e.indexOf("{{") < 0) || h.length > 60000) throw new Error("The email layout on the website looks broken");
    if (!k.words.all.subject || !k.auto.some(a => a[0] === "any") || !k.auto.every(a => k.words[a[1]].title && k.words[a[1]].intro) || !fillTemplate(k.alert.title + k.alert.body, v, true)) throw new Error("The email wording on the website looks broken");
    kitNow = k;
  } catch (e) { Logger.log(e); kitNow = EMAIL_KIT; }
  return kitNow;
}
// one entry of the wording: the original with what was saved in Admin > Emails on top (if that can't be read, the original)
let savedNow = null;
function wording(key) {
  if (!savedNow) { try { savedNow = getDoc("meta/emails") || {}; } catch (e) { Logger.log(e); savedNow = {}; } }
  const w = Object.assign({}, newestKit().words[key]), mine = savedNow[key] || {};
  Object.keys(mine).forEach(k => { if (typeof mine[k] === "string") w[k] = mine[k]; });
  return w;
}
// run from the editor to see the automatic email in your own inbox, with a reply under it
function tryEmail() {
  const id = "SB-000000-T" + Date.now().toString(36).slice(-3).toUpperCase();
  const m = welcomeEmail({ _id: id, pay: "Zelle", items: list("storeProducts").filter(p => !p.hidden).slice(0, 2).map(p => ({ pid: p._id, qty: 1 })) });
  mail(id, OWNER, m.body, m.html);
  mail(id, OWNER, "This is a reply. It should sit in the same conversation as the email before it.", "<p>This is a reply. It should sit in the same conversation as the email before it.</p>");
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
