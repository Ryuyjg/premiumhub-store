import { isAdmin, phoneDbRequest, readJson, sendJson } from "./_shared.js";
import { sendVerifiedOrderAlert } from "./_telegram.js";

const NO_CACHE = {
  "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0, s-maxage=0",
  "CDN-Cache-Control": "no-store",
  "Vercel-CDN-Cache-Control": "no-store",
  "Pragma": "no-cache",
  "Expires": "0",
};

const ORDERS_KEY = "orders";

function shortId() {
  return `ORD-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}

async function getOrdersFromDocs() {
  try {
    const doc = await phoneDbRequest(`/docs/${ORDERS_KEY}`);
    if (doc?.data && Array.isArray(doc.data.orders)) {
      return doc.data.orders;
    }
  } catch (err) {
    console.warn("Could not read orders from docs:", err.message);
  }
  return [];
}

async function saveOrdersToDocs(orders) {
  const trimmed = orders.slice(0, 200);
  await phoneDbRequest(`/docs/${ORDERS_KEY}`, {
    method: "PUT",
    body: JSON.stringify({ data: { orders: trimmed } }),
  });
  return trimmed;
}

function parsePaymentNotification(title = "", text = "", pkg = "") {
  const combined = (title + " " + text + " " + pkg).toLowerCase();

  // 1. STRICT: Only detect incoming payments from BHIM UPI or Paytm! Ignore others.
  const isBhim =
    /in\.org\.npci\.upiapp/i.test(pkg) ||
    /\bbhim\b/i.test(combined);
  const isPaytm =
    /net\.one97\.paytm|com\.paytm\.business/i.test(pkg) ||
    /\bpaytm\b/i.test(combined);
  const isTestShell = pkg === "com.android.shell";

  if (!isBhim && !isPaytm && !isTestShell) return null;

  // 2. STRICT EXCLUSIONS: Ignore outgoing payments, collect requests, ads, cashbacks, loans, OTPs
  const isExcluded =
    /\b(paid to|sent to|payment of .* to|debited|spent|collect request|requested|request from|approve|mandate|autopay|declined|failed|cashback|win up to|spin & win|spin and win|scratch card|loan|credit card|pre-approved|apply now|bill due|bill reminder|recharge now|recharge your|plan expiring|otp|one time password|login alert|verify your|verification code|deal of the day|mega sale)\b/i.test(
      combined
    );
  if (isExcluded) return null;

  // 3. STRICT INCLUSION: Must explicitly be an incoming payment / money received / credited
  const isReceivedCredit =
    /(?:received|credited|deposited)\s+(?:rs\.?|inr|₹)?\s*[\d,]+|(?:rs\.?|inr|₹)\s*[\d,]+(?:\.\d{1,2})?\s+(?:received|credited|deposited)|payment received|money received|deposited in your|sent you\s+(?:rs\.?|inr|₹)?\s*[\d,]+/i.test(
      combined
    );
  if (!isReceivedCredit) return null;

  // 4. Extract Amount
  const amountMatch =
    combined.match(/(?:received|credited|deposited)\s+(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i) ||
    combined.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)\s+(?:received|credited|deposited)/i) ||
    combined.match(/sent you\s+(?:rs\.?|inr|₹)?\s*([\d,]+(?:\.\d{1,2})?)/i) ||
    combined.match(/(?:rs\.?|inr|₹)\s*([\d,]+(?:\.\d{1,2})?)/i);

  if (!amountMatch) return null;
  const amount = parseFloat(amountMatch[1].replace(/,/g, ""));
  if (isNaN(amount) || amount <= 0) return null;

  // 5. Extract UTR / Reference number (12 digits or ref code)
  const utrMatch =
    combined.match(/(?:ref(?:\s*no\.?|\s*id)?|rrn|upi\s*ref|txn\s*(?:id|no)|utr|ref)\s*[:#-]?\s*([a-z0-9]{8,18})/i) ||
    combined.match(/\b(\d{12})\b/);
  const utr = utrMatch ? utrMatch[1] : null;

  // 6. Identify App
  const app = isBhim ? "BHIM UPI" : "Paytm";

  // 7. Look for Order ID hint if present in remarks/notes (e.g. ORD-...)
  const orderIdMatch = (title + " " + text).match(/\b(FD-[A-Z0-9-]+|ORD-[A-Z0-9-]+)\b/i);
  const orderIdHint = orderIdMatch ? orderIdMatch[1].toUpperCase() : null;

  return { amount, utr, app, orderIdHint, raw: `${title} - ${text}` };
}

async function readOrderPayload(req) {
  if (req.body && typeof req.body === "object") return req.body;
  let raw = "";
  if (typeof req.body === "string") {
    raw = req.body;
  } else {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    raw = Buffer.concat(chunks).toString("utf8");
  }
  const trimmed = raw.trim();
  if (trimmed.startsWith("PREMIUMHUB_BHIM")) {
    const lines = trimmed.split(/\r?\n/);
    const pkg = (lines[1] || "in.org.npci.upiapp").trim();
    const rest = lines.slice(2).join(" ").trim();
    return {
      action: "phone_webhook",
      package: pkg,
      title: "",
      text: rest,
    };
  }
  return trimmed ? JSON.parse(trimmed) : {};
}

export default async function handler(req, res) {
  try {
    // Webhook for Phone Payment Notification Detection
    if (req.method === "POST") {
      const body = await readOrderPayload(req);

      if (body.action === "phone_webhook" || body.notification || (body.title && (body.text || body.body))) {
        let parsed = null;
        if (body.amount && Number(body.amount) > 0) {
          parsed = {
            amount: Number(body.amount),
            utr: body.utr || null,
            app: body.app || "BHIM UPI",
            orderIdHint: body.orderId || null,
            raw: body.raw || body.text || body.body || "Direct Payment Push",
          };
        } else {
          parsed = parsePaymentNotification(body.title || "", body.text || body.body || "", body.package || body.pkg || "");
        }

        if (!parsed) {
          return sendJson(res, { status: "ignored", reason: "Not an incoming payment notification" }, 200, NO_CACHE);
        }

        // Fetch pending orders (4 min window covers 2-min QR expiry + processing grace)
        const now = Date.now();
        const MAX_WINDOW_MS = 4 * 60 * 1000;
        let allOrders = [];
        try {
          const directRows = await phoneDbRequest("/orders?status=pending&limit=50");
          if (Array.isArray(directRows)) allOrders = directRows;
        } catch {}
        if (!allOrders.length) {
          allOrders = await getOrdersFromDocs();
        }

        let matched = null;
        if (parsed.orderIdHint) {
          matched = allOrders.find((o) => o.id?.toUpperCase() === parsed.orderIdHint && o.status === "pending");
        }
        if (!matched && parsed.utr) {
          matched = allOrders.find((o) => o.status === "pending" && o.utr && o.utr.toLowerCase() === parsed.utr.toLowerCase());
        }
        if (!matched) {
          const candidates = allOrders.filter((o) => {
            if (o.status !== "pending") return false;
            const diff = now - new Date(o.created_at).getTime();
            return diff <= MAX_WINDOW_MS && Math.abs(Number(o.total) - parsed.amount) < 0.01;
          });
          if (candidates.length > 0) {
            matched = candidates[candidates.length - 1]; // oldest in window
          }
        }

        if (matched) {
          const updatedFields = {
            status: "confirmed",
            utr: parsed.utr || matched.utr,
            payment_verified_by: `auto_${parsed.app.toLowerCase().replace(/\s+/g, "_")}`,
            verified_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };

          try {
            await phoneDbRequest(`/orders/${encodeURIComponent(matched.id)}`, {
              method: "PATCH",
              body: JSON.stringify(updatedFields),
            });
          } catch {}

          // Auto-assign credentials from Account Vault & send them into the order chat
          let delivery = null;
          try {
            delivery = await phoneDbRequest(`/orders/${encodeURIComponent(matched.id)}/deliver`, {
              method: "POST",
            });
          } catch (delivErr) {
            console.warn("Auto-delivery failed:", delivErr?.message || delivErr);
          }

          // Alert admin on Telegram ONLY for verified paid orders
          try {
            await sendVerifiedOrderAlert({ ...matched, ...updatedFields }, delivery);
          } catch (tgErr) {
            console.warn("Telegram alert failed:", tgErr?.message || tgErr);
          }

          const docOrders = await getOrdersFromDocs();
          const updatedList = docOrders.map((o) => (o.id === matched.id ? { ...o, ...updatedFields } : o));
          await saveOrdersToDocs(updatedList);

          return sendJson(res, { status: "ok", matched: true, orderId: matched.id, amount: parsed.amount, app: parsed.app, delivery }, 200, NO_CACHE);
        }

        return sendJson(res, { status: "ok", matched: false, reason: "No matching pending order found" }, 200, NO_CACHE);
      }

      // Customer creates an order
      const { items, total, customerName, customerEmail, customerUid, upiApp } = body;
      if (!Array.isArray(items) || items.length === 0 || !total) {
        return sendJson(res, { error: "Invalid order data" }, 400, NO_CACHE);
      }

      const id = shortId();
      const newOrder = {
        id,
        customer_name: (customerName || "Customer").slice(0, 80),
        customer_email: customerEmail ? String(customerEmail).slice(0, 120) : null,
        customer_uid: customerUid ? String(customerUid).slice(0, 120) : null,
        items,
        total: Number(total),
        upi_app: upiApp || "upi",
        status: "pending",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      // Try dedicated orders table first, fall back to store_documents
      let saved = false;
      try {
        await phoneDbRequest("/orders", {
          method: "POST",
          body: JSON.stringify(newOrder),
        });
        saved = true;
      } catch {
        // Fallback to store_documents
      }

      if (!saved) {
        const currentOrders = await getOrdersFromDocs();
        await saveOrdersToDocs([newOrder, ...currentOrders]);
      }

      return sendJson(res, { id, status: "pending" }, 201, NO_CACHE);
    }

    // GET /api/orders
    if (req.method === "GET") {
      const url = new URL(req.url, "http://localhost");
      const id = url.searchParams.get("id");
      const uid = url.searchParams.get("uid");

      // 1. Admin listing all orders
      if (isAdmin(req) && !id && !uid) {
        try {
          const directRows = await phoneDbRequest("/orders?limit=100");
          if (Array.isArray(directRows) && directRows.length > 0) {
            return sendJson(res, directRows, 200, NO_CACHE);
          }
        } catch {
          // Fallback to store_documents
        }
        const docOrders = await getOrdersFromDocs();
        return sendJson(res, docOrders, 200, NO_CACHE);
      }

      // 1b. Logged-in customer listing their own orders
      if (uid) {
        try {
          const rows = await phoneDbRequest(`/orders?uid=${encodeURIComponent(uid)}&limit=50`);
          if (Array.isArray(rows)) {
            return sendJson(res, rows, 200, NO_CACHE);
          }
        } catch {}
        return sendJson(res, [], 200, NO_CACHE);
      }

      // 2. Customer polling single order
      if (id) {
        try {
          const foundDirect = await phoneDbRequest(`/orders?id=${encodeURIComponent(id)}`);
          if (foundDirect && foundDirect.id) {
            return sendJson(res, foundDirect, 200, NO_CACHE);
          }
        } catch {
          // Fallback
        }

        const docOrders = await getOrdersFromDocs();
        const found = docOrders.find((o) => o.id === id);
        if (found) {
          return sendJson(
            res,
            {
              id: found.id,
              status: found.status,
              items: found.items || [],
              total: found.total,
              utr: found.utr || null,
              created_at: found.created_at,
              verified_at: found.verified_at || null,
            },
            200,
            NO_CACHE
          );
        }

        return sendJson(res, { error: "Order not found" }, 404, NO_CACHE);
      }

      return sendJson(res, { error: "Missing order id" }, 400, NO_CACHE);
    }

    // PUT /api/orders — admin update order status
    if (req.method === "PUT") {
      if (!isAdmin(req)) return sendJson(res, { error: "Unauthorized" }, 401, NO_CACHE);
      const { id, status } = await readJson(req);
      if (!id || !["confirmed", "rejected"].includes(status)) {
        return sendJson(res, { error: "Invalid request" }, 400, NO_CACHE);
      }

      try {
        await phoneDbRequest(`/orders/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: JSON.stringify({ status }),
        });
      } catch {
        // Fallback
      }

      let delivery = null;
      if (status === "confirmed") {
        try {
          delivery = await phoneDbRequest(`/orders/${encodeURIComponent(id)}/deliver`, {
            method: "POST",
          });
        } catch (delivErr) {
          console.warn("Auto-delivery on manual confirm failed:", delivErr?.message || delivErr);
        }

        try {
          const orderObj = await phoneDbRequest(`/orders?id=${encodeURIComponent(id)}`);
          if (orderObj) {
            await sendVerifiedOrderAlert({ ...orderObj, status: "confirmed" }, delivery);
          }
        } catch (tgErr) {
          console.warn("Telegram manual confirm alert failed:", tgErr?.message || tgErr);
        }
      }

      const docOrders = await getOrdersFromDocs();
      const updatedList = docOrders.map((o) =>
        o.id === id ? { ...o, status, updated_at: new Date().toISOString() } : o
      );
      await saveOrdersToDocs(updatedList);

      return sendJson(res, { id, status, delivery }, 200, NO_CACHE);
    }

    return sendJson(res, { error: "Method not allowed" }, 405, NO_CACHE);
  } catch (err) {
    return sendJson(res, { error: err.message || "Server error" }, 500, NO_CACHE);
  }
}
