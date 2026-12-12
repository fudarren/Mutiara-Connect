import "server-only";
import { redirect } from "next/navigation";
import { readAccount } from "./account";
import { createClient } from "./server";

export async function requireStaff() {
  const client = await createClient();
  const { data, error } = await client.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError") console.error("Unable to verify staff session.", error);
  if (error || !data.user) redirect("/login");

  const account = await readAccount(client, data.user.id);
  if (account?.role !== "admin") redirect("/");
  return client;
}
