import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";

const plusJakarta = Plus_Jakarta_Sans({
  variable: "--font-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

const spaceGrotesk = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "FasalRakshak-3D | Crop Doctor 3D Agritech Diagnostics",
  description:
    "Production-grade 3D botanical twin diagnostics, ICAR RAG advisory, and KVK telemetry platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${spaceGrotesk.variable}`}
      suppressHydrationWarning
    >
      <body
        className="min-h-screen bg-[#112A18] font-sans text-[#F4F6F4] antialiased selection:bg-[#D2F33C] selection:text-[#0D2012]"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
