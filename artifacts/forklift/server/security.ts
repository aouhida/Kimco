import type { NextFunction, Request, Response } from "express";

/** Security headers on every response (R-210). The Supabase host is the only outside address allowed. */
export function buildCsp(supabaseUrl: string | undefined): string {
  let https = "";
  let wss = "";
  if (supabaseUrl) {
    try {
      const u = new URL(supabaseUrl);
      https = `https://${u.host}`;
      wss = `wss://${u.host}`;
    } catch {
      /* an invalid URL leaves connect-src at 'self' only */
    }
  }
  const connect = ["'self'", https, wss].filter(Boolean).join(" ");
  const img = ["'self'", "data:", "blob:", https].filter(Boolean).join(" ");
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${img}`,
    "font-src 'self' data:",
    `connect-src ${connect}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function securityHeaders(supabaseUrl: string | undefined) {
  const csp = buildCsp(supabaseUrl);
  return (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("Content-Security-Policy", csp);
    res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains; preload");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(self), microphone=(), geolocation=()");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    next();
  };
}
