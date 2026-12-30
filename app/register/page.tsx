import type { Metadata } from "next";
import { LoginPage } from "@/components/LoginPage";

export const metadata: Metadata = { title: "Create account | Mutiara Connect" };

export default function Page() {
  return <LoginPage register />;
}
