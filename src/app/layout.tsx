import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Colors — Цветовая студия",
  description: "Собирайте палитры и извлекайте оттенки из фотографий.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="ru"><body>{children}</body></html>;
}
