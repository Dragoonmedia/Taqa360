import type { Metadata } from "next";

export const metadata: Metadata = { title: "مفيش صلاحية" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
