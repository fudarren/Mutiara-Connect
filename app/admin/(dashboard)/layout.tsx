import type { Metadata } from "next";
import { AdminShell } from "@/components/admin/AdminShell";
import { requireStaff } from "@/lib/supabase/requireStaff";
import { Suspense } from "react";
import "@/styles/admin.css";

export const metadata: Metadata = {
  title: {
    default: "Admin Dashboard | Mutiara Connect",
    template: "%s | Mutiara Connect Admin",
  },
  description: "Manage community feedback, construction updates and announcements for the Mutiara Line.",
};

async function StaffDashboard({ children }: { children: React.ReactNode }) {
  await requireStaff();
  return <AdminShell>{children}</AdminShell>;
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<p role="status">Opening your workspace...</p>}><StaffDashboard>{children}</StaffDashboard></Suspense>;
}
