"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { organizationSchema, type AuthActionState } from "@/lib/auth-validation";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function createOrganizationAction(_previous: AuthActionState | undefined, formData: FormData): Promise<AuthActionState> {
  const isFrench = formData.get("locale") === "fr";
  const parsed = organizationSchema.safeParse({ name: formData.get("name"), currency: formData.get("currency") });
  if (!parsed.success) return { errors: { name: [isFrench ? "Saisissez un nom de 2 à 160 caractères." : "Enter a name between 2 and 160 characters."] } };
  if (!getSupabaseConfig()) return { message: isFrench ? "La configuration Supabase n’est pas terminée." : "Workspace setup is not connected yet." };

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") return { message: isFrench ? "Reconnectez-vous avant de créer un espace." : "Please sign in again before creating a workspace." };

  const { data: memberships, error: membershipError } = await supabase
    .from("organization_members")
    .select("organization_id")
    .eq("user_id", userId)
    .limit(1);
  if (membershipError) return { message: isFrench ? "Impossible de vérifier l’accès. Réessayez." : "We could not check workspace access. Please try again." };
  if (memberships?.length) redirect(isFrench ? "/fr/dashboard" : "/dashboard");

  const stem = parsed.data.name.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "workspace";
  const slug = `${stem}-${randomUUID().slice(0, 8)}`;
  const { error } = await supabase.from("organizations").insert({
    name: parsed.data.name,
    slug,
    default_currency: parsed.data.currency,
    created_by: userId,
  });
  if (error) {
    console.error("organization_create_failed", { code: error.code });
    return { message: isFrench ? "Impossible de créer l’espace. Réessayez." : "We could not create the workspace. Please try again." };
  }
  redirect(isFrench ? "/fr/dashboard" : "/dashboard");
}
