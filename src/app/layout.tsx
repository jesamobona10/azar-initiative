import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Our Hands, Our Stories | Azar Initiative",
  description:
    "An intergenerational community wellbeing initiative for older adults in PEGI, Abuja.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
