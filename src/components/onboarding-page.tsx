import { redirect } from "next/navigation";
import { OrganizationForm } from "@/components/organization-form";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function OnboardingPage({ locale = "en" }: { locale?: "en" | "fr" }) {
  const fr = locale === "fr";
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / ESPACE</p><h1>{fr ? "Configuration non connectée" : "Workspace setup is not connected yet"}</h1><p>{fr ? "Ajoutez l’URL et la clé publique Supabase, puis appliquez la migration." : "Add the Supabase project URL and publishable key, then apply the database migration."}</p></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: memberships } = await supabase.from("organization_members").select("organization_id").eq("user_id", userId).limit(1);
  if (memberships?.length) redirect(fr ? "/fr/dashboard" : "/dashboard");
  const { data: userData } = await supabase.auth.getUser();
  const fullName = typeof userData.user?.user_metadata?.full_name === "string" ? userData.user.user_metadata.full_name : "";
  const suggestedName = fullName ? (fr ? `${fullName} — espace professionnel` : `${fullName}'s workspace`) : "";

  return <main className="auth-page"><div className="auth-page-glow" /><section className="auth-card">
    <p className="eyebrow"><span className="pulse-dot" />CYFER / {fr ? "ESPACE" : "WORKSPACE"}</p>
    <h1>{fr ? "Configurez votre espace professionnel" : "Set up your business workspace"}</h1>
    <p className="auth-subtitle">{fr ? "Créez un espace privé pour votre équipe, vos produits et vos données." : "This creates a private space for your team, products and business data."}</p>
    <OrganizationForm defaultName={suggestedName} locale={locale} />
  </section></main>;
}
