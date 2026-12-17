import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { CheckoutButton } from "@/components/checkout-button";
import { MarketingBrandForm, MarketingCalendarForm, MarketingCalendarStatusForm, MarketingGenerator } from "@/components/marketing-forms";
import { isMarketingAiConfigured } from "@/lib/ai/providers";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Locale = "en" | "fr";
type Brand = { brand_name: string; voice: string; audience: string; offer: string; call_to_action: string; default_language: "en" | "fr" };
type Draft = { id: string; content_type: string; language: "en" | "fr"; channel: "facebook" | "instagram" | "linkedin" | "email" | "website" | "other"; title: string; brief: string; content: string; provider: string; model: string; input_tokens: number; output_tokens: number; estimated_cost_usd: number; created_at: string };
type CalendarItem = { id: string; draft_id: string | null; title: string; channel: Draft["channel"]; scheduled_at: string; status: "scheduled" | "done" | "cancelled" };

const copy = {
  en: {
    title: "CYFER Marketing AI", subtitle: "Create campaign drafts that sound like your business, then plan what comes next.", home: "CYFER home", signOut: "Sign out", back: "Customer workspace", setup: "Marketing AI is not connected yet", setupText: "Configure Supabase and apply migrations 0001–0009 to use the secure workspace, brand profiles, drafts and calendar.", unavailable: "Marketing AI data is unavailable", unavailableText: "Confirm the migrations, workspace membership and Marketing AI subscription are active.", subscribe: "Subscribe to unlock Marketing AI", subscribeText: "Activate a Marketing AI plan to save your brand voice, generate drafts and plan campaigns.", starter: "Start Starter plan", workspace: "Marketing workspace", role: "Team role", profile: "Brand voice", profileText: "Give drafts a consistent voice. Admins can change this profile; other team members can review it.", generation: "Create a draft", generationText: "Describe the campaign goal and product details. Drafts are saved to your history; review claims and details before publishing.", history: "Generation history", historyText: "Your recent AI drafts, with language, model and usage details.", calendar: "Content calendar", calendarText: "Plan dates and channels for your saved content. CYFER does not publish to social networks.", noDrafts: "No content drafts yet. Create a campaign brief to get started.", noCalendar: "Nothing scheduled yet. Add a date to a draft to plan your content.", usage: "AI tokens this month", cost: "Estimated AI cost this month", loading: "Loading workspace…", brandName: "Your brand", empty: "—", statusScheduled: "Scheduled", statusDone: "Done", statusCancelled: "Cancelled", contentNotice: "Human review required before publication. Social publishing and image generation are not connected.", setupRequired: "Save your brand profile before asking AI to write.", labelLanguage: "English", generatedAt: "Generated", model: "Model", prompt: "Brief", schedule: "Plan this draft", allCurrencies: "XAF monthly plan", noPlan: "No active Marketing AI subscription.", create: "Draft content", scheduledFor: "Scheduled for", amount: "Price", billing: "Billing", openProduct: "Product details",
  },
  fr: {
    title: "CYFER Marketing AI", subtitle: "Créez des brouillons dans la voix de votre entreprise et planifiez la suite.", home: "Accueil CYFER", signOut: "Déconnexion", back: "Espace client", setup: "Marketing AI n’est pas encore connecté", setupText: "Configurez Supabase et appliquez les migrations 0001 à 0009 pour l’espace sécurisé, les profils de marque, les brouillons et le calendrier.", unavailable: "Données Marketing AI indisponibles", unavailableText: "Vérifiez les migrations, l’accès à l’espace et l’abonnement Marketing AI.", subscribe: "Abonnez-vous pour activer Marketing AI", subscribeText: "Activez un forfait Marketing AI pour enregistrer la marque, générer des brouillons et planifier des campagnes.", starter: "Choisir le forfait Starter", workspace: "Espace marketing", role: "Rôle d’équipe", profile: "Voix de marque", profileText: "Donnez un ton cohérent aux brouillons. Les administrateurs modifient le profil; les autres membres peuvent le consulter.", generation: "Créer un brouillon", generationText: "Décrivez l’objectif et le produit. Les brouillons sont enregistrés; vérifiez les affirmations et les détails avant publication.", history: "Historique de génération", historyText: "Vos brouillons récents avec langue, modèle et utilisation.", calendar: "Calendrier éditorial", calendarText: "Planifiez les dates et les canaux du contenu enregistré. CYFER ne publie pas sur les réseaux sociaux.", noDrafts: "Aucun brouillon. Décrivez une campagne pour commencer.", noCalendar: "Rien de planifié. Ajoutez une date à un brouillon.", usage: "Jetons IA ce mois", cost: "Coût IA estimé ce mois", loading: "Chargement…", brandName: "Votre marque", empty: "—", statusScheduled: "Planifié", statusDone: "Terminé", statusCancelled: "Annulé", contentNotice: "Une relecture humaine est nécessaire avant publication. La publication sociale et la génération d’images ne sont pas connectées.", setupRequired: "Enregistrez votre profil de marque avant de générer du contenu.", labelLanguage: "Français", generatedAt: "Généré", model: "Modèle", prompt: "Brief", schedule: "Planifier ce brouillon", allCurrencies: "Forfait mensuel XAF", noPlan: "Aucun abonnement Marketing AI actif.", create: "Créer le contenu", scheduledFor: "Prévu le", amount: "Prix", billing: "Facturation", openProduct: "Détails du produit",
  },
} as const;

function moneyXaf(value: number | string, locale: Locale) {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency: "XAF", maximumFractionDigits: 0 }).format(Number(value));
}
function dateLabel(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale === "fr" ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export async function MarketingWorkspace({ locale = "en" }: { locale?: Locale }) {
  const fr = locale === "fr";
  const t = copy[locale];
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / MARKETING AI</p><h1>{t.setup}</h1><p>{t.setupText}</p><Link href={fr ? "/fr" : "/"} className="button button-outline">{t.home}</Link></section></main>;

  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: memberships, error: memberError } = await supabase.from("organization_members").select("organization_id,role").eq("user_id", userId).limit(1);
  if (memberError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  const membership = memberships?.[0];
  if (!membership) redirect(fr ? "/fr/onboarding" : "/onboarding");
  const [{ data: organization, error: orgError }, { data: productAccess, error: accessError }] = await Promise.all([
    supabase.from("organizations").select("name,status").eq("id", membership.organization_id).maybeSingle(),
    supabase.rpc("has_product_access", { p_organization_id: membership.organization_id, p_product_id: "marketing-ai" }),
  ]);
  if (orgError || accessError || organization?.status !== "active") return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  const canManage = membership.role === "owner" || membership.role === "admin";
  if (productAccess !== true) {
    const { data: plan } = await supabase.from("plans").select("id,amount_minor").eq("product_id", "marketing-ai").eq("tier", "starter").eq("cadence", "monthly").eq("currency", "XAF").eq("is_active", true).maybeSingle();
    return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / MARKETING AI</p><h1>{t.subscribe}</h1><p>{t.subscribeText}</p><p className="desk-price">{t.allCurrencies}: {plan ? moneyXaf(plan.amount_minor, locale) : "—"}</p>{plan && canManage && <CheckoutButton organizationId={membership.organization_id} planId={plan.id} locale={locale}>{t.starter} · {moneyXaf(plan.amount_minor, locale)}</CheckoutButton>}<Link className="button button-outline" href={fr ? "/fr/dashboard" : "/dashboard"}>{t.back}</Link></section></main>;
  }

  const [{ data: brand, error: brandError }, { data: drafts, error: draftsError }, { data: calendarItems, error: calendarError }, { data: subscription, error: subscriptionError }, { data: usageEvents, error: usageError }] = await Promise.all([
    supabase.from("marketing_brand_profiles").select("brand_name,voice,audience,offer,call_to_action,default_language").eq("organization_id", membership.organization_id).maybeSingle(),
    supabase.from("marketing_drafts").select("id,content_type,language,channel,title,brief,content,provider,model,input_tokens,output_tokens,estimated_cost_usd,created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(25),
    supabase.from("marketing_calendar_items").select("id,draft_id,title,channel,scheduled_at,status").eq("organization_id", membership.organization_id).order("scheduled_at", { ascending: true }).limit(50),
    supabase.from("subscriptions").select("plan_id").eq("organization_id", membership.organization_id).eq("product_id", "marketing-ai").in("status", ["active", "trialing"]).maybeSingle(),
    supabase.from("usage_events").select("quantity,estimated_cost_usd").eq("organization_id", membership.organization_id).eq("product_id", "marketing-ai").gte("occurred_at", new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString()),
  ]);
  if (brandError || draftsError || calendarError || subscriptionError || usageError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  const [planResult] = await Promise.all([subscription?.plan_id ? supabase.from("plans").select("limits").eq("id", subscription.plan_id).maybeSingle() : Promise.resolve({ data: null, error: null })]);
  const brandProfile = brand as Brand | null;
  const draftList = (drafts ?? []) as Draft[];
  const calendar = (calendarItems ?? []) as CalendarItem[];
  const limits = planResult.data?.limits as Record<string, unknown> | null;
  const tokenLimit = Number(limits?.monthly_ai_tokens ?? 0);
  const tokens = (usageEvents ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0);
  const cost = (usageEvents ?? []).reduce((sum, item) => sum + Number(item.estimated_cost_usd ?? 0), 0);
  const signup = fr ? "/fr" : "/";
  const returnTo = fr ? "/fr/dashboard" : "/dashboard";
  const isReady = isMarketingAiConfigured() && Boolean(brandProfile);
  const statusName = (status: CalendarItem["status"]) => status === "done" ? t.statusDone : status === "cancelled" ? t.statusCancelled : t.statusScheduled;

  return <main className="marketing-workspace-page">
    <header className="marketing-header"><Link href={signup} className="marketing-brand"><Image src="/brand/cyfer-logo-original.png" alt={t.home} width={1536} height={1024} priority /></Link><div><span>{typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : organization?.name}</span><form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline" type="submit">{t.signOut}</button></form></div></header>
    <div className="marketing-shell"><aside className="marketing-sidebar"><p className="eyebrow">{t.workspace.toUpperCase()}</p><a href="#overview">{t.title}</a><a href="#brand">{t.profile}</a><a href="#create">{t.create}</a><a href="#history">{t.history}</a><a href="#calendar">{t.calendar}</a><Link href={returnTo}>{t.back}</Link></aside>
      <div className="marketing-main"><section className="marketing-welcome" id="overview"><div><p className="eyebrow"><span className="pulse-dot" />{t.workspace.toUpperCase()}</p><h1>{t.title}</h1><p>{organization?.name} · {t.subtitle}</p></div><span className="workspace-role">{membership.role}</span></section>
        <div className="marketing-metrics"><article><span>{t.usage}</span><strong>{tokens.toLocaleString(fr ? "fr-FR" : "en-US")}{tokenLimit ? ` / ${tokenLimit.toLocaleString(fr ? "fr-FR" : "en-US")}` : ""}</strong></article><article><span>{t.cost}</span><strong>${cost.toFixed(4)}</strong></article><article><span>{t.history}</span><strong>{draftList.length}</strong></article><article><span>{t.calendar}</span><strong>{calendar.filter(item => item.status === "scheduled").length}</strong></article></div>

        <section className="marketing-panel" id="brand"><div className="marketing-panel-heading"><div><p className="eyebrow">{t.profile.toUpperCase()}</p><h2>{t.profile}</h2><p>{t.profileText}</p></div><span>{brandProfile?.brand_name ?? t.brandName}</span></div>
          {!brandProfile && <p className="marketing-note">{t.setupRequired}</p>}
          <MarketingBrandForm organizationId={membership.organization_id} locale={locale} profile={brandProfile} canManage={canManage} />
        </section>

        <section className="marketing-panel" id="create"><div className="marketing-panel-heading"><div><p className="eyebrow">{t.create.toUpperCase()}</p><h2>{t.generation}</h2><p>{t.generationText}</p></div></div>
          <p className="marketing-notice">{t.contentNotice}</p>
          <MarketingGenerator organizationId={membership.organization_id} locale={locale} defaultLanguage={brandProfile?.default_language ?? (fr ? "fr" : "en")} enabled={isReady} />
        </section>

        <section className="marketing-panel" id="history"><div className="marketing-panel-heading"><div><p className="eyebrow">{t.history.toUpperCase()}</p><h2>{t.history}</h2><p>{t.historyText}</p></div><span>{draftList.length} / 25</span></div>
          {!draftList.length && <p className="marketing-empty">{t.noDrafts}</p>}
          <div className="marketing-draft-list">{draftList.map(draft => <article className="marketing-draft" key={draft.id}><div className="marketing-draft-heading"><div><p className="eyebrow">{draft.channel.toUpperCase()} · {draft.language.toUpperCase()} · {draft.content_type.replaceAll("_", " ")}</p><h3>{draft.title}</h3></div><time dateTime={draft.created_at}>{dateLabel(draft.created_at, locale)}</time></div><details><summary>{fr ? "Afficher le brouillon" : "View draft"}</summary><div className="marketing-draft-content">{draft.content}</div></details><div className="marketing-draft-meta"><span>{t.model}: {draft.model}</span><span>{draft.input_tokens + draft.output_tokens} tokens · ${Number(draft.estimated_cost_usd).toFixed(4)}</span></div><details className="marketing-schedule-details"><summary>{t.schedule}</summary><MarketingCalendarForm organizationId={membership.organization_id} locale={locale} draftId={draft.id} title={draft.title} channel={draft.channel} /></details></article>)}</div>
        </section>

        <section className="marketing-panel" id="calendar"><div className="marketing-panel-heading"><div><p className="eyebrow">{t.calendar.toUpperCase()}</p><h2>{t.calendar}</h2><p>{t.calendarText}</p></div></div>
          {!calendar.length && <p className="marketing-empty">{t.noCalendar}</p>}
          <div className="marketing-calendar-list">{calendar.map(item => <article className="marketing-calendar-item" key={item.id}><div><span className={`admin-status status-${item.status}`}>{statusName(item.status)}</span><h3>{item.title}</h3><p>{item.channel} · {dateLabel(item.scheduled_at, locale)}</p></div><MarketingCalendarStatusForm organizationId={membership.organization_id} locale={locale} itemId={item.id} title={item.title} channel={item.channel} scheduledAt={item.scheduled_at} status={item.status} /></article>)}</div>
        </section>
      </div>
    </div>
  </main>;
}
