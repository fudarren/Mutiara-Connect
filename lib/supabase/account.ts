import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/types";

export function isStaffRole(role: unknown): role is StaffRole {
  return role === "Administrator" || role === "Authority officer" || role === "Project officer";
}

export async function readAccount(client: SupabaseClient, userId: string) {
  const { data: profile, error } = await client
    .from("User")
    .select("name, userCategory, isActive")
    .eq("userId", userId)
    .maybeSingle();

  if (error) console.error("Unable to read account profile.", error);
  if (error || !profile?.isActive || typeof profile.name !== "string") return null;
  const name = profile.name;
  if (profile.userCategory === "public") return { role: "public" as const, name };
  if (profile.userCategory !== "staff") return null;

  const { data: staff, error: staffError } = await client
    .from("AuthorizedStaff")
    .select("staffId, staffRole, department, assignedZoneId")
    .eq("userId", userId)
    .maybeSingle();

  const staffRole: unknown = staff?.staffRole;
  if (staffError) console.error("Unable to read staff profile.", staffError);
  if (staffError || !staff || typeof staff.staffId !== "string" || !isStaffRole(staffRole)) return null;
  return {
    role: "admin" as const,
    name,
    staff: {
      staffId: staff.staffId,
      name,
      staffRole,
      department: typeof staff.department === "string" ? staff.department : "Mutiara Connect",
      assignedZone: typeof staff.assignedZoneId === "string" ? staff.assignedZoneId : "All zones",
    },
  };
}
