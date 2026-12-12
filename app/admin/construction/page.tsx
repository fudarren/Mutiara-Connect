import type { Metadata } from "next";
import { ManageConstruction } from "@/components/construction/ManageConstruction";
import { requireStaff } from "@/lib/supabase/requireStaff";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Manage Construction Entries | Mutiara-Connect",
};

async function StaffConstruction() {
  await requireStaff();
  return <ManageConstruction />;
}

export default function ManageConstructionPage() {
  return <Suspense fallback={<p role="status">Opening your workspace...</p>}><StaffConstruction /></Suspense>;
}
