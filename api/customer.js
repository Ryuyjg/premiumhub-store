import { phoneDbRequest, readJson, sendJson } from "./_shared.js";

export default async function handler(req, res) {
  try {
    if (req.method === "GET") {
      const url = new URL(req.url, "http://localhost");
      const uid = url.searchParams.get("uid");
      if (!uid) return sendJson(res, { error: "Missing uid" }, 400);
      const profile = await phoneDbRequest(`/customers/${encodeURIComponent(uid)}`);
      if (!profile) return sendJson(res, { uid, whatsapp: null, cart: [] }, 200);
      return sendJson(res, { ...profile, cart: Array.isArray(profile.cart) ? profile.cart : [] }, 200);
    }

    if (req.method === "PUT" || req.method === "POST") {
      const body = await readJson(req);
      const { uid, email, displayName, whatsapp, cart } = body || {};
      if (!uid) return sendJson(res, { error: "Missing uid" }, 400);
      const payload = {
        email: email || null,
        display_name: displayName || null,
        whatsapp: whatsapp ? String(whatsapp).slice(0, 24) : null,
      };
      if (Array.isArray(cart)) {
        payload.cart = cart;
      }
      const saved = await phoneDbRequest(`/customers/${encodeURIComponent(uid)}`, {
        method: "PUT",
        body: JSON.stringify(payload),
      });
      return sendJson(res, saved, 200);
    }

    return sendJson(res, { error: "Method not allowed" }, 405);
  } catch (err) {
    return sendJson(res, { error: err.message || "Customer API error" }, 500);
  }
}
