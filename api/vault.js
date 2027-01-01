import { isAdmin, phoneDbRequest, readJson, sendJson } from "./_shared.js";

export default async function handler(req, res) {
  if (!isAdmin(req)) {
    return sendJson(res, { error: "Unauthorized" }, 401);
  }

  try {
    if (req.method === "GET") {
      const url = new URL(req.url, "http://localhost");
      const status = url.searchParams.get("status") || "";
      const productId = url.searchParams.get("product_id") || "";
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      if (productId) params.set("product_id", productId);
      const qs = params.toString() ? `?${params.toString()}` : "";
      const rows = await phoneDbRequest(`/vault${qs}`);
      return sendJson(res, Array.isArray(rows) ? rows : [], 200);
    }

    if (req.method === "POST") {
      const body = await readJson(req);
      const result = await phoneDbRequest("/vault", {
        method: "POST",
        body: JSON.stringify(body),
      });
      return sendJson(res, result, 201);
    }

    if (req.method === "DELETE") {
      const url = new URL(req.url, "http://localhost");
      const id = url.searchParams.get("id");
      if (!id) return sendJson(res, { error: "Missing id" }, 400);
      const result = await phoneDbRequest(`/vault/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      return sendJson(res, result, 200);
    }

    return sendJson(res, { error: "Method not allowed" }, 405);
  } catch (err) {
    return sendJson(res, { error: err.message || "Vault API error" }, 500);
  }
}
