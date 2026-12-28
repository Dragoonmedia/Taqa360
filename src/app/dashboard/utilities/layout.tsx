import type { Metadata } from "next";

export const metadata: Metadata = { title: "ملخص المرافق" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
