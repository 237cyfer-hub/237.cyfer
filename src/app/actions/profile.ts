"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { profileSchema, type ProfileActionState } from "@/lib/profile-validation";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function updateProfileAction(_previous: ProfileActionState | undefined, formData: FormData): Promise<ProfileActionState> {
  const pageLocale = formData.get("pageLocale") === "fr" ? "fr" : "en";
  const parsed = profileSchema.safeParse({ fullName: formData.get("fullName"), locale: formData.get("locale") });
  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    return {
      errors: {
        ...(fields.fullName?.length ? { fullName: [pageLocale === "fr" ? "Saisissez un nom de 2 à 120 caractères." : "Enter a name between 2 and 120 characters."] } : {}),
        ...(fields.locale?.length ? { locale: [pageLocale === "fr" ? "Choisissez English ou Français." : "Choose English or French."] } : {}),
      },
    };
  }
  if (!getSupabaseConfig()) {
    return { message: pageLocale === "fr" ? "La gestion du compte n’est pas configurée." : "Profile management is not configured." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") {
    return { message: pageLocale === "fr" ? "Reconnectez-vous pour modifier votre profil." : "Sign in again to update your profile." };
  }

  const { data, error } = await supabase.from("profiles").update({
    full_name: parsed.data.fullName,
    locale: parsed.data.locale,
  }).eq("id", userId).select("id").maybeSingle();
  if (error || !data) {
    console.error("profile_update_failed", { code: error?.code ?? "profile_missing" });
    return { message: pageLocale === "fr" ? "Le profil n’a pas pu être enregistré." : "The profile could not be saved." };
  }

  revalidatePath("/dashboard");
  revalidatePath("/fr/dashboard");
  redirect(parsed.data.locale === "fr" ? "/fr/dashboard#account" : "/dashboard#account");
}
