import { adminRequirementForSegments, resolveAdminIdentity } from "./_shared/admin-auth.js";

export async function onRequest(context) {
  const url = new URL(context.request.url);
  if (!url.pathname.startsWith("/admin")) return servePage(context, url.pathname);
  if (url.pathname.startsWith("/admin/login")) return context.next();

  const segments = url.pathname.split("/").filter(Boolean);
  const requirement = adminRequirementForSegments(["admin", segments[1] || ""], context.request.method);
  const result = await resolveAdminIdentity(context.request, context.env, requirement);
  if (result.ok) return context.next();

  if (context.request.method === "GET" || context.request.method === "HEAD") {
    const redirect = new URL("/admin/login/", url.origin);
    redirect.searchParams.set("return_to", `${url.pathname}${url.search}`);
    return Response.redirect(redirect.toString(), 302);
  }

  return new Response("Admin access required.", {
    status: 403,
    headers: {
      "cache-control": "no-store",
      "content-type": "text/plain; charset=utf-8"
    }
  });
}

// Pages applies _headers to the static response before it reaches this middleware.
// Cloudflare JavaScript Detections reads the nonce from that HTTP policy at the edge.
async function servePage(context, pathname) {
  const { request } = context;
  if (pathname === "/api" || pathname.startsWith("/api/") ||
      (request.method !== "GET" && request.method !== "HEAD")) return context.next();

  // An old validator must not pair a previous HTML document with a new nonce.
  // All static documents in this build use pretty URLs or an .html extension.
  let input;
  if ((!/\.[^/]+$/.test(pathname) || /\.html?$/i.test(pathname)) &&
      (request.headers.has("if-none-match") || request.headers.has("if-modified-since"))) {
    const headers = new Headers(request.headers);
    headers.delete("if-none-match");
    headers.delete("if-modified-since");
    input = new Request(request, { headers });
  }
  const response = await context.next(input);
  if ((response.status !== 200 && response.status !== 404) ||
      !/^text\/html(?:\s*;|$)/i.test(response.headers.get("content-type") || "")) return response;

  const csp = response.headers.get("content-security-policy");
  const directive = /(?:^|;)\s*script-src\s+'self'(?=\s*(?:;|$))/i;
  if (!csp || csp.includes(",") || !directive.test(csp) ||
      csp.match(/(?:^|;)\s*script-src(?=\s|;|$)/gi)?.length !== 1) return response;

  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const secured = new Response(response.body, response);
  secured.headers.set("content-security-policy", csp.replace(directive, "$& 'nonce-" + nonce + "'"));
  secured.headers.set("cache-control", "private, no-store");
  secured.headers.delete("etag");
  secured.headers.delete("last-modified");
  return secured;
}
