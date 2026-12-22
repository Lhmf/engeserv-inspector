import { NextRequest, NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { COOKIE } from "@/lib/auth";

// Protege todas as rotas do grupo (app) - dashboard, clientes,
// equipamentos etc. Roda no Edge Runtime, por isso usa jose
// diretamente (nao pode importar Prisma aqui).

const PUBLIC_PATHS = ["/login", "/cadastrar", "/esqueci-senha", "/api/auth/login", "/api/auth/register", "/api/auth/forgot-password", "/api/admin/seed", "/api/admin/create-user", "/api/debug/bcrypt-test-v2", "/portal", "/portal/login", "/portal/dashboard", "/api/portal", "/api/webhooks"];

// Assets públicos da PWA que NÃO exigem autenticação:
// manifest, service worker, ícones, favicon e arquivos estáticos raiz.
const PUBLIC_ASSETS = ["/manifest.json", "/sw.js", "/icons", "/favicon", "/screenshots", "/offline", "/pdfjs", "/monitor"];

// Dois apps no mesmo projeto, separados pelo endereço:
// - EngeServ Monitor (portal do cliente) só no endereço do Monitor;
// - EngeServ Inspector no endereço do Inspector.
// Endereços diferentes = apps instaláveis diferentes (cada um com seu ícone e janela).
const MONITOR_HOST = (process.env.MONITOR_HOST || "engeserv-monitor.vercel.app").toLowerCase();
const INSPECTOR_HOST = (process.env.INSPECTOR_HOST || "engeserv-inspector.vercel.app").toLowerCase();
const MONITOR_ALLOWED = ["/portal", "/api/portal", "/api/webhooks", "/monitor", "/_next", "/favicon"];

function hostOf(req: NextRequest) {
  return (req.headers.get("x-forwarded-host") || req.headers.get("host") || "").split(",")[0].trim().split(":")[0].toLowerCase();
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const host = hostOf(req);

  if (host === MONITOR_HOST) {
    if (pathname === "/") return NextResponse.redirect(new URL("/portal/dashboard", req.url));
    if (MONITOR_ALLOWED.some((p) => pathname.startsWith(p))) return NextResponse.next();
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });
    // Telas do Inspector não abrem no endereço do Monitor.
    return NextResponse.redirect(new URL("/portal/login", req.url));
  }
  if (host === INSPECTOR_HOST && (pathname === "/portal" || pathname.startsWith("/portal/"))) {
    const target = new URL(`${pathname}${req.nextUrl.search}`, `https://${MONITOR_HOST}`);
    return NextResponse.redirect(target);
  }

  if (
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    pathname.startsWith("/_next") ||
    PUBLIC_ASSETS.some((p) => pathname.startsWith(p))
  ) {
    return NextResponse.next();
  }

  const token = req.cookies.get(COOKIE)?.value;
  if (!token) {
    return NextResponse.redirect(new URL("/login", req.url));
  }

  try {
    const secret = new TextEncoder().encode(process.env.AUTH_SECRET);
    await jwtVerify(token, secret);
    return NextResponse.next();
  } catch {
    return NextResponse.redirect(new URL("/login", req.url));
  }
}

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"],
};
