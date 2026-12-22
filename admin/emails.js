// Customer emails: how they look and what they say. Used by Ops (which sends them) and Admin → Emails (which edits them).
// The wording below is the original. What an admin changes is saved in Firestore (meta/emails) and wins over it.
// The thank-you email is sent by the alerts script, which carries its own copy of emailHtml, emailText and the auto_… wording.
"use strict";
// The look of every customer email. The same function is in admin/emails.js and admin/alerts/SpartanAlerts.gs: change both.
function emailHtml(m) {
  const e = t => String(t == null ? "" : t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"), br = t => e(t).replace(/\n/g, "<br>");
  const S = "https://spartanbio-labs.com/", F = "font-family:Helvetica,Arial,sans-serif;", SER = "font-family:Georgia,'Times New Roman',serif;", G = "color:#857b68;", K = "color:#24211b;", HR = "border-top:1px solid #ece6d8;";
  const row = (html, css) => '<tr><td style="' + F + K + "font-size:15px;line-height:1.6;padding:0 32px 24px;" + (css || "") + '">' + html + "</td></tr>";
  const table = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"';
  const head = t => '<div style="' + G + 'font-size:11px;letter-spacing:2px;margin:0 0 6px">' + e(t).toUpperCase() + "</div>";
  const items = (m.items || []).map(i => '<tr><td width="64" style="padding:12px 16px 12px 0;' + HR + '">'
    + (i.img ? '<img src="' + e(S + i.img) + '" width="64" alt="" style="display:block;width:64px;height:auto;border:0;border-radius:4px">' : "")
    + '</td><td style="' + F + K + HR + 'padding:12px 0;font-size:15px;line-height:1.5">' + e(i.name) + '<br><span style="' + G + 'font-size:13px">' + e(i.spec ? i.spec + ", " : "") + "Qty " + e(i.qty) + "</span></td>"
    + '<td align="right" style="' + F + K + HR + 'padding:12px 0;font-size:15px;white-space:nowrap">' + e(i.amt || "") + "</td></tr>").join("");
  const line = (l, v, big) => '<tr><td style="' + (big ? SER + K + "font-size:18px;padding:8px 0 0" : F + G + "font-size:14px;padding:3px 0") + '">' + e(l) + '</td><td align="right" style="' + K + (big ? SER + "font-size:18px;padding:8px 0 0" : F + "font-size:14px;padding:3px 0") + '">' + e(v) + "</td></tr>";
  const sums = (m.rows || []).map(r => line(r[0], r[1])).join("") + (m.total ? line("Total", m.total, true) : "");
  // the one thing to do or know: plain lines, or a line with a small button at the end
  const p = m.box, cell = (l, v) => '<tr><td valign="top" style="' + F + G + 'font-size:14px;line-height:1.5;padding:4px 16px 4px 0;white-space:nowrap">' + e(l) + '</td><td align="right" style="' + F + K + 'font-size:15px;line-height:1.5;padding:4px 0">' + br(v) + "</td></tr>";
  const act = b => '<tr><td style="' + SER + K + 'font-size:17px;line-height:1.4;padding:4px 12px 4px 0">' + e(b[0]) + '</td><td align="right" style="padding:4px 0"><a href="' + e(b[2]) + '" style="' + F + 'display:inline-block;background:#14120e;color:#e8c874;text-decoration:none;font-size:14px;letter-spacing:.5px;line-height:20px;white-space:nowrap;border-radius:4px;padding:9px 20px">' + e(b[1]) + "</a></td></tr>";
  return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f7f4ec">'
    + table + ' style="background:#f7f4ec"><tr><td align="center" style="padding:20px 10px">' + table + ' style="max-width:540px;background:#ffffff;border-radius:6px;overflow:hidden">'
    + '<tr><td align="center" bgcolor="#0b0a08" style="background:#0b0a08;border-bottom:1px solid #cfa543;padding:22px 16px 18px"><a href="' + S + '" style="text-decoration:none"><img src="' + S + 'images/helmet-192.png" width="44" alt="" style="display:block;margin:0 auto 10px;width:44px;height:auto;border:0"><span style="' + SER + 'font-size:14px;letter-spacing:4px;color:#e8c874">SPARTAN BIOLABS</span></a></td></tr>'
    + row('<div style="' + SER + 'font-size:24px;line-height:1.3;margin:0 0 4px">' + e(m.title) + '</div><div style="' + G + 'font-size:13px">Order ' + e(m.order) + "</div>", "padding:32px 32px 18px")
    + row(br(m.intro))
    + (items ? row(table + ">" + items + "</table>" + (sums ? table + ' style="' + HR + 'padding-top:10px">' + sums + "</table>" : "")) : "")
    + (p ? row(table + ' style="border-top:1px solid #cfa543;border-bottom:1px solid #cfa543;padding:14px 0"><tr><td>' + (p.head ? head(p.head) : "") + table + ">" + p.cells.map(c => cell(c[0], c[1])).join("") + (p.btn ? act(p.btn) : "") + "</table></td></tr></table>") : "")
    + (m.steps ? row(head("What happens next") + table + ">" + m.steps.map((s, i) => '<tr><td width="24" valign="top" style="' + SER + 'font-size:15px;line-height:1.6;padding:3px 0;color:#a67c22">' + (i + 1) + '</td><td style="' + F + K + 'font-size:15px;line-height:1.6;padding:3px 0">' + e(s) + "</td></tr>").join("") + "</table>") : "")
    + (m.place ? row(head(m.place[0]) + br(m.place[1])) : "")
    + (m.closing ? row(br(m.closing)) : "")
    + row('<a href="' + S + '" style="color:#7a5a14;text-decoration:none">spartanbio-labs.com</a><br>Research use only. Not for human or veterinary use.', "font-size:12px;" + G + HR + "padding:18px 32px 22px;text-align:center")
    + "</table></td></tr></table></body></html>";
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

// ----- What each email says. {name} {order} {total} {payment} are filled in per order.
const EMAIL_WORDS = {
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
    closing: "Questions? Just reply to this email." },
  confirm_zelle_ship: { title: "Your order is confirmed", intro: "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay with {payment}.",
    closing: "Once your payment arrives, we ship within 1 to 2 business days and send you the UPS tracking number.\n\nIf anything looks wrong, reply to this email before you pay." },
  confirm_card_ship: { title: "Your order is confirmed", intro: "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay by card.", label: "Pay by card",
    closing: "Once your payment arrives, we ship within 1 to 2 business days and send you the UPS tracking number.\n\nIf anything looks wrong, reply to this email before you pay." },
  confirm_zelle_pickup: { title: "Your order is confirmed", intro: "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay with {payment}.",
    closing: "Once your payment arrives, we get your order ready and email you when you can pick it up. Please wait for that email before you come.\n\nIf anything looks wrong, reply to this email before you pay." },
  confirm_card_pickup: { title: "Your order is confirmed", intro: "Hi {name},\n\nWe've checked your order and it's ready to go. Below are your final total and how to pay by card.", label: "Pay by card",
    closing: "Once your payment arrives, we get your order ready and email you when you can pick it up. Please wait for that email before you come.\n\nIf anything looks wrong, reply to this email before you pay." },
  confirm_cash: { title: "Your order is confirmed", intro: "Hi {name},\n\nWe've checked your order. Your final total is below, and you pay in cash when you pick it up.",
    closing: "Please wait for our \"ready for pickup\" email before you come. Exact cash helps, if you have it.\n\nIf anything looks wrong, just reply to this email." },
  paid_ship: { title: "We got your payment", intro: "Hi {name},\n\nYour {payment} payment of {total} is in. Thank you!",
    closing: "We're packing your order now. It ships within 1 to 2 business days, and we'll send you the UPS tracking number.\n\nQuestions? Just reply to this email." },
  paid_pickup: { title: "We got your payment", intro: "Hi {name},\n\nYour {payment} payment of {total} is in. Thank you!",
    closing: "We're getting your order ready now. We'll email you when you can pick it up.\n\nQuestions? Just reply to this email." },
  shipped: { title: "Your order is on its way", intro: "Hi {name},\n\nYour order has shipped with UPS.", button: "Track",
    closing: "UPS can take a few hours to show the first scan. The COA for your lot is in the box.\n\nIf the package arrives damaged or something is missing, reply to this email with a photo within 7 days." },
  ready_paid: { title: "Ready for pickup", intro: "Hi {name},\n\nYour order is packed and waiting for you. It's already paid, so there's nothing to bring but your order number.",
    closing: "The COA for your lot comes with your order.\n\nCan't make it? Reply to this email and we'll find another time." },
  ready_cash: { title: "Ready for pickup", intro: "Hi {name},\n\nYour order is packed and waiting for you. Please bring {total} in cash.",
    closing: "The COA for your lot comes with your order.\n\nCan't make it? Reply to this email and we'll find another time." },
  delivered: { title: "Your order was delivered", intro: "Hi {name},\n\nYour order has been delivered. Thank you for ordering from us. We'd love to know how we did.", label: "How did we do?", button: "Leave a review",
    closing: "Something not right? Reply to this email and we'll sort it out." },
  collected: { title: "Thank you for picking up", intro: "Hi {name},\n\nThank you for picking up your order. We'd love to know how we did.", label: "How did we do?", button: "Leave a review",
    closing: "Something not right? Reply to this email and we'll sort it out." },
  cancelled: { title: "Your order was cancelled", intro: "Hi {name},\n\nYour order has been cancelled, and nothing will be sent.",
    closing: "If you already paid or didn't ask for this, reply to this email and we'll sort it out." }
};
// the original wording with the saved changes on top
function emailWords(key, saved) {
  const mine = (saved && saved[key]) || {}, w = {};
  Object.entries(EMAIL_WORDS[key]).forEach(([k, v]) => { w[k] = typeof mine[k] === "string" ? mine[k] : v; });
  return w;
}
const fillWords = (t, v) => String(t || "").replace(/\{(name|order|total|payment)\}/g, (all, k) => v[k] || "").replace(/ {2,}/g, " ");
function filledWords(key, saved, v) {
  const w = emailWords(key, saved);
  Object.keys(w).forEach(k => { w[k] = fillWords(w[k], v); });
  return w;
}
