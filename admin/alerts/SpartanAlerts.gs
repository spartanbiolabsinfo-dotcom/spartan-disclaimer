// Spartan Ops phone alerts and customer order emails (version 3)
// Sends a notification to every team phone that turned alerts on in Spartan Ops when a website order comes in.
// It runs on the owner's Google account (spartanbiolabs.info@gmail.com), so it can read the orders and send them
// through Firebase Cloud Messaging for the spartan-ops project. Nothing is stored here.
// Emails: a new website order gets a short "we got it" email on its own. The confirmation with the total and how to
// pay is written and checked by the team in Ops, and sent from here, from the owner's Gmail.
// Setup steps: Admin > Settings > Phone alerts. After changing this file later: Deploy > Manage deployments >
// pencil > Version: New version > Deploy.
// Safe to leave open to "Anyone": a caller can only say "order SB-... just came in". The script checks that order
// really exists, came from the website in the last few hours and hasn't been announced yet. A test can only go
// to a phone that is already registered for alerts.
// An email from Ops needs a signed-in team member, and only ever goes to the address on that order.
// (Only // comments in this file, so it pastes cleanly into the editor on a phone too.)
const PROJECT = "spartan-ops";
const OWNER = "spartanbiolabs.info@gmail.com";
const VERSION = 3;
const FS = "https://firestore.googleapis.com/v1/projects/" + PROJECT + "/databases/(default)/documents";
const MAX_AGE_H = 6;                                   // only announce orders newer than this
const API_KEY = "AIzaSyB0p79ljDiBWzE9Pv0xJxQYg4nYOMMLFig";   // the site's public Firebase key, used to check who is signed in
const KEEP_FOR_OPS = 40;                               // Gmail allows about 100 emails a day: automatic ones stop with this many left

function doGet() { return out({ ok: true, app: "Spartan Ops alerts", version: VERSION }); }
function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || "{}"); } catch (err) { return out({ ok: false, error: "Bad request" }); }
  try {
    if (body.ping) return out({ ok: true, version: VERSION });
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
  Logger.log("Ready. Phones with alerts on: " + n + ". Emails left today: " + MailApp.getRemainingDailyQuota() + ". Now deploy it as a Web app (see the top of this file).");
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
  if (MailApp.getRemainingDailyQuota() <= KEEP_FOR_OPS) return false;
  const day = new Date().toISOString().slice(0, 10);
  if (!claim("emailLog/" + o._id, { order: o._id, at: new Date().toISOString() })) return false;
  if (![1, 2, 3].some(n => claim("emailLog/" + encodeURIComponent(day + "~" + n + "~" + to).replace(/%/g, "_"), { at: day }))) return false;
  const m = welcomeText(o._id);
  try { mail(to, m.subject, m.body); } catch (e) { del("emailLog/" + o._id); throw e; }   // the 5-minute check tries again
  return true;
}
function welcomeText(id) {
  return { subject: "We got your Spartan Biolabs order " + id,
    body: "Thank you for your order. Your order number is " + id + ".\n\nWe're looking it over now. Next, we'll email you a confirmation with your final total and how to pay. Please wait for that email before you send any payment.\n\nQuestions? Just reply to this email.\n\nSpartan Biolabs\nResearch use only. Not for human or veterinary use." };
}
// the confirmation, checked and sent by someone on the team in Ops
function sendFromOps(m, token) {
  const who = teamMember(token);
  if (!who) return { ok: false, error: "Sign out of Ops and back in, then try again." };
  const id = String(m.order || ""), subject = String(m.subject || "").replace(/\s+/g, " ").trim(), body = String(m.body || "").trim();
  if (!/^SB-[0-9]{6}-[A-Z0-9]{4}$/.test(id) || !/^[a-z0-9]{8,40}$/.test(String(m.key))) return { ok: false, error: "Bad request" };
  if (!subject || subject.length > 200 || !body || body.length > 5000) return { ok: false, error: "The email needs a subject and a message." };
  const o = getDoc("orders/" + id), to = String((o && o.email) || "").trim();
  if (!okEmail(to)) return { ok: false, error: "This order has no working email address." };
  if (to.toLowerCase() !== String(m.to || "").trim().toLowerCase()) return { ok: false, error: "The email on this order just changed. Close this and check it." };
  if (MailApp.getRemainingDailyQuota() < 1) return { ok: false, error: "Gmail's daily limit is used up. Try tomorrow, or use your own mail app." };
  const log = "emailLog/" + id + "~" + m.key;            // the same tap sent twice (weak signal) goes out once
  if (!claim(log, { order: id, by: who, at: new Date().toISOString() })) return { ok: true, sent: to, again: true };
  try { mail(to, subject, body); } catch (e) { del(log); throw e; }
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
function mail(to, subject, body) {
  const safe = body.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  MailApp.sendEmail({ to: to, subject: subject, body: body, name: "Spartan Biolabs", replyTo: OWNER,
    htmlBody: '<div style="max-width:560px;margin:0 auto;font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1b1812"><div style="background:#0b0a08;border-bottom:3px solid #cfa543;color:#e8c874;font-family:Georgia,serif;font-size:20px;letter-spacing:2px;padding:18px 20px">SPARTAN BIOLABS</div><div style="padding:20px;white-space:pre-wrap">' + safe + "</div></div>" });
}
// run from the editor to see the automatic email in your own inbox
function tryEmail() {
  const m = welcomeText("SB-000000-TEST");
  mail(OWNER, m.subject, m.body);
  Logger.log("Sent to " + OWNER + ". Emails left today: " + MailApp.getRemainingDailyQuota());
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
