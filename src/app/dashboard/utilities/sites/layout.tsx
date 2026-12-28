import type { Metadata } from "next";

export const metadata: Metadata = { title: "المواقع والعدادات" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
