// Customer emails: how they look and what they say. Used by Ops (which sends them) and Admin → Emails (which edits them).
// What an admin changes in the wording is saved in Firestore (meta/emails) and wins over the original below.
"use strict";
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
const EMAIL_WORDS = EMAIL_KIT.words;                      // {name} {order} {total} {payment} are filled in per order
// an email as Ops and Admin describe it, in the shape the templates use
function emailView(m) {
  const pair = r => ({ label: r[0], value: r[1] }), b = m.box, rows = (m.rows || []).map(pair);
  return { title: m.title, order: m.order, intro: m.intro, closing: m.closing, items: m.items || [], rows, total: m.total, sums: !!(rows.length || m.total), steps: m.steps || [],
    place: m.place ? { head: m.place[0], text: m.place[1] } : null,
    // a short label sits beside its button; a longer one goes above it, or phones squeeze it into a thin column
    box: b ? { head: b.head, cells: b.cells.map(pair), btn: b.btn ? { label: b.btn[0], text: b.btn[1], url: b.btn[2], long: String(b.btn[0]).length + String(b.btn[1]).length > 20 } : null } : null };
}
const emailHtml = m => fillTemplate(EMAIL_KIT.html.join("\n"), emailView(m));
const emailText = m => fillTemplate(EMAIL_KIT.text.join("\n"), emailView(m), true);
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
