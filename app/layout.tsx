import type { Metadata } from "next";
import { headers } from "next/headers";
import { env } from "cloudflare:workers";
import "./globals.css";

const baseMetadata: Metadata = {
  title: {
    default: "SeatSpace · UWA",
    template: "%s · SeatSpace",
  },
  description: "Find colleagues and reserve the right seat across UWA workplaces.",
  applicationName: "SeatSpace",
  robots: { index: false, follow: false },
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3000";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  let origin = "http://localhost:3000";
  for (const candidate of [env.PUBLIC_APP_URL, `${protocol}://${host}`]) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        origin = parsed.origin;
        break;
      }
    } catch {
      // Ignore malformed deployment or proxy metadata and retain the safe local fallback.
    }
  }
  const socialImage = `${origin}/og.png`;
  return {
    ...baseMetadata,
    metadataBase: new URL(origin),
    openGraph: {
      title: "SeatSpace · UWA",
      description: "Find your place on campus. Work together.",
      type: "website",
      images: [{ url: socialImage, width: 1731, height: 909, alt: "SeatSpace booking platform for UWA" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "SeatSpace · UWA",
      description: "Find your place on campus. Work together.",
      images: [socialImage],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
