import { isAdmin, phoneDbRequest, readJson, sendJson } from "./_shared.js";
import { sendCustomerChatAlert } from "./_telegram.js";

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const url = new URL(req.url, "http://localhost");
      const orderId = url.searchParams.get("orderId");
      if (!orderId) return sendJson(res, { error: "Missing orderId" }, 400);

      // Verify caller is admin or matching customer order
      if (!isAdmin(req)) {
        const order = await phoneDbRequest(`/orders?id=${encodeURIComponent(orderId)}`);
        if (!order || !order.id) {
          return sendJson(res, { error: "Order not found" }, 404);
        }
        const uid = url.searchParams.get("uid") || "";
        if (order.customer_uid && uid && order.customer_uid !== uid) {
          return sendJson(res, { error: "Forbidden" }, 403);
        }
      }

      const rows = await phoneDbRequest(`/messages?order_id=${encodeURIComponent(orderId)}`);
      return sendJson(res, Array.isArray(rows) ? rows : [], 200);
    }

    if (req.method === "POST") {
      const body = await readJson(req);
      const { orderId, message, senderName, uid } = body || {};
      if (!orderId || !String(message || "").trim()) {
        return sendJson(res, { error: "Missing orderId or message" }, 400);
      }

      const adminCaller = isAdmin(req);
      if (!adminCaller) {
        const order = await phoneDbRequest(`/orders?id=${encodeURIComponent(orderId)}`);
        if (!order || !order.id) {
          return sendJson(res, { error: "Order not found" }, 404);
        }
        if (order.customer_uid && uid && order.customer_uid !== uid) {
          return sendJson(res, { error: "Forbidden" }, 403);
        }
      }

      const created = await phoneDbRequest("/messages", {
        method: "POST",
        body: JSON.stringify({
          order_id: orderId,
          sender: adminCaller ? "admin" : "customer",
          sender_name: adminCaller ? "Premium Hub Support" : (String(senderName || "Customer").slice(0, 60)),
          body: String(message).trim().slice(0, 2000),
        }),
      });

      if (!adminCaller) {
        try {
          await sendCustomerChatAlert({
            orderId,
            senderName: String(senderName || "Customer").slice(0, 60),
            message: String(message).trim().slice(0, 2000),
          });
        } catch (tgErr) {
          console.warn("Telegram chat forward failed:", tgErr?.message || tgErr);
        }
      }

      return sendJson(res, created, 201);
    }

    return sendJson(res, { error: "Method not allowed" }, 405);
  } catch (err) {
    return sendJson(res, { error: err.message || "Chat API error" }, 500);
  }
}
