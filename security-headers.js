// One source of truth for the site's security headers. Used by the dev/preview
// server and written to dist/_headers at build time (read by Cloudflare Pages and Netlify).
//
// The Content Security Policy only allows code from this site itself, plus
// connections to our own Supabase project. That blocks the usual ways an
// attacker could inject a script to steal a password or key.
export function securityHeaders(supabaseUrl) {
  let sb = '';
  try {
    if (supabaseUrl) {
      const u = new URL(supabaseUrl);
      sb = ` ${u.origin} wss://${u.host}`;
    }
  } catch {
    /* leave empty: the app shows its setup screen */
  }
  const csp = [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'", // libsodium runs as WebAssembly
    "style-src 'self'",
    // The budget screens set sizes and colours with style="" attributes. That
    // can't run code; <style> blocks and stylesheets still must come from this site.
    "style-src-elem 'self'",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self'",
    "img-src 'self' data: blob:",
    `connect-src 'self'${sb}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    'upgrade-insecure-requests',
  ].join('; ');
  return {
    'Content-Security-Policy': csp,
    'Strict-Transport-Security': 'max-age=63072000; includeSubDomains',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
  };
}
