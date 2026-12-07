import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { auth } from "@/lib/auth/neon";

const neonAuthProxy = auth.middleware({ loginUrl: "/login" });

export default function proxy(request: NextRequest) {
  if (process.env.NODE_ENV !== "production" && process.env.APP_DEMO_MODE === "true") {
    return NextResponse.next();
  }

  return neonAuthProxy(request);
}

export const config = {
  matcher: [
    "/",
    "/attendance/:path*",
    "/families/:path*",
    "/payments/:path*",
    "/schedules/:path*",
    "/settings/:path*",
    "/platform/:path*",
  ],
};
