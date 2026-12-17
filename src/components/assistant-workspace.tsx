import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { AssistantCloseConversationForm, AssistantDocumentUpload, AssistantHumanReplyForm, AssistantSettingsForm } from "@/components/assistant-forms";
import { CheckoutButton } from "@/components/checkout-button";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";

type Locale = "en" | "fr";
type Assistant = { id: string; organization_id: string; name: string; personality: string; instructions: string; timezone: string; opening_hours: { weekly?: Record<string, { enabled?: boolean; open?: string; close?: string }> } | null; capture_leads: boolean; allowed_domains: string[]; status: string; public_key: string; created_at: string };
type Conversation = { id: string; assistant_id: string; status: string; visitor_name: string | null; visitor_email: string | null; lead_captured_at: string | null; started_at: string };
type Message = { id: string; conversation_id: string; role: string; content: string; created_at: string };

const text = {
  en: { setup: "AI Assistant is not connected yet", setupText: "Configure Supabase and apply migrations 0001–0005 to create assistants, private knowledge files and conversations.", home: "CYFER home", signOut: "Sign out", title: "CYFER AI Assistant", subtitle: "Build a support assistant from your business knowledge and publish it on your website.", workspace: "Assistant workspace", customers: "Conversations", assistants: "Assistants", documents: "Knowledge documents", usage: "AI usage this month", usageCost: "Estimated AI cost", newAssistant: "Create an assistant", settings: "Assistant configuration", upload: "Upload knowledge", publish: "Published assistants only answer on allowed websites and need at least one processed document.", status: "Status", domains: "Allowed domains", embed: "Website embed code", copy: "Copy this script tag into your website before </body>.", noAssistants: "No assistants yet. Create one to get started.", noDocs: "No knowledge documents uploaded.", noConversations: "No conversations yet.", customer: "Visitor", handoff: "Needs a person", open: "Open", close: "Closed", reply: "Reply", captured: "Contact shared with consent", starter: "Subscribe to unlock AI Assistant", starterText: "AI Assistant access requires an active plan. The initial hosted checkout accepts XAF.", buyStarter: "Start Starter plan", billing: "XAF monthly Starter plan", backWorkspace: "Customer workspace", unavailable: "Assistant data is unavailable", unavailableText: "Apply migrations 0001–0005 and confirm that your workspace and AI Assistant subscription are active.", noPlan: "No active AI Assistant subscription.", characters: "characters", published: "Published", draft: "Draft", paused: "Paused", pending: "Processing", ready: "Ready", failed: "Failed", processing: "Processing", closeConversation: "Close conversation", date: "Started", messages: "Messages", captures: "Leads with consent", embedInstructions: "After publishing, add the domain above to the website's allowlist before using this snippet." },
  fr: { setup: "AI Assistant n’est pas encore connecté", setupText: "Configurez Supabase et appliquez les migrations 0001 à 0005 pour créer des assistants, fichiers privés et conversations.", home: "Accueil CYFER", signOut: "Déconnexion", title: "CYFER AI Assistant", subtitle: "Créez un assistant de support à partir de vos connaissances et publiez-le sur votre site.", workspace: "Espace assistant", customers: "Conversations", assistants: "Assistants", documents: "Documents de connaissances", usage: "Utilisation IA ce mois", usageCost: "Coût IA estimé", newAssistant: "Créer un assistant", settings: "Configuration de l’assistant", upload: "Importer des connaissances", publish: "Seuls les assistants publiés répondent sur les sites autorisés; un document traité est requis.", status: "État", domains: "Domaines autorisés", embed: "Code d’intégration web", copy: "Copiez cette balise script dans votre site avant </body>.", noAssistants: "Aucun assistant. Créez-en un pour commencer.", noDocs: "Aucun document de connaissances importé.", noConversations: "Aucune conversation pour le moment.", customer: "Visiteur", handoff: "À traiter par un humain", open: "Ouverte", close: "Clôturée", reply: "Répondre", captured: "Coordonnées partagées avec consentement", starter: "Abonnez-vous pour activer AI Assistant", starterText: "L’accès à AI Assistant nécessite un forfait actif. Le paiement initial accepte le XAF.", buyStarter: "Choisir le forfait Starter", billing: "Forfait Starter mensuel en XAF", backWorkspace: "Espace client", unavailable: "Données Assistant indisponibles", unavailableText: "Appliquez les migrations 0001 à 0005 et vérifiez que l’espace et l’abonnement AI Assistant sont actifs.", noPlan: "Aucun abonnement AI Assistant actif.", characters: "caractères", published: "Publié", draft: "Brouillon", paused: "En pause", pending: "En traitement", ready: "Prêt", failed: "Échec", processing: "En traitement", closeConversation: "Clôturer la conversation", date: "Débutée", messages: "Messages", captures: "Prospects avec consentement", embedInstructions: "Après publication, autorisez le domaine ci-dessus avant d’utiliser cet extrait." },
} as const;

function moneyXaf(amount: number | string, locale: Locale) {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency: "XAF", maximumFractionDigits: 0 }).format(Number(amount));
}

function statusLabel(status: string, words: typeof text.en | typeof text.fr) {
  if (status === "published") return words.published;
  if (status === "draft") return words.draft;
  if (status === "paused") return words.paused;
  if (status === "handed_off") return words.handoff;
  if (status === "closed") return words.close;
  if (status === "open") return words.open;
  if (status === "ready") return words.ready;
  if (status === "failed") return words.failed;
  return words.pending;
}

export async function AssistantWorkspace({ locale = "en" }: { locale?: Locale }) {
  const fr = locale === "fr";
  const words = text[locale];
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / AI ASSISTANT</p><h1>{words.setup}</h1><p>{words.setupText}</p><Link className="button button-outline" href={fr ? "/fr" : "/"}>{words.home}</Link></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: memberships, error: memberError } = await supabase.from("organization_members").select("organization_id,role").eq("user_id", userId).limit(1);
  const membership = memberships?.[0];
  if (memberError) return <main className="auth-page"><section className="auth-card"><h1>{words.unavailable}</h1><p>{words.unavailableText}</p></section></main>;
  if (!membership) redirect(fr ? "/fr/onboarding" : "/onboarding");
  const [{ data: organization, error: orgError }, { data: productAccess, error: accessError }] = await Promise.all([
    supabase.from("organizations").select("name,status").eq("id", membership.organization_id).maybeSingle(),
    supabase.rpc("has_product_access", { p_organization_id: membership.organization_id, p_product_id: "assistant" }),
  ]);
  if (orgError || accessError || organization?.status !== "active") return <main className="auth-page"><section className="auth-card"><h1>{words.unavailable}</h1><p>{words.unavailableText}</p></section></main>;
  const canManage = membership.role === "owner" || membership.role === "admin";
  if (productAccess !== true) {
    const { data: plan } = await supabase.from("plans").select("id,amount_minor").eq("product_id", "assistant").eq("tier", "starter").eq("cadence", "monthly").eq("currency", "XAF").eq("is_active", true).maybeSingle();
    return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / AI ASSISTANT</p><h1>{words.starter}</h1><p>{words.starterText}</p><p className="desk-price">{words.billing}: {plan ? moneyXaf(plan.amount_minor, locale) : "—"}</p>{plan && canManage && <CheckoutButton organizationId={membership.organization_id} planId={plan.id} locale={locale}>{words.buyStarter} · {moneyXaf(plan.amount_minor, locale)}</CheckoutButton>}<Link className="button button-outline" href={fr ? "/fr/dashboard" : "/dashboard"}>{words.backWorkspace}</Link></section></main>;
  }

  const [assistantsResult, documentsResult, conversationsResult, messagesResult, usageResult, subscriptionResult] = await Promise.all([
    supabase.from("assistants").select("id,organization_id,name,personality,instructions,timezone,opening_hours,capture_leads,allowed_domains,status,public_key,created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(50),
    supabase.from("assistant_documents").select("id,assistant_id,filename,mime_type,file_size_bytes,extracted_text,status,error_message,uploaded_at").eq("organization_id", membership.organization_id).order("uploaded_at", { ascending: false }).limit(100),
    supabase.from("conversations").select("id,assistant_id,status,visitor_name,visitor_email,lead_captured_at,started_at").eq("organization_id", membership.organization_id).order("started_at", { ascending: false }).limit(50),
    supabase.from("conversation_messages").select("id,conversation_id,role,content,created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(500),
    supabase.from("usage_events").select("quantity,estimated_cost_usd,occurred_at").eq("organization_id", membership.organization_id).eq("product_id", "assistant").eq("event_type", "assistant.generation").order("occurred_at", { ascending: false }).limit(1000),
    supabase.from("subscriptions").select("plan_id,period_ends_at").eq("organization_id", membership.organization_id).eq("product_id", "assistant").in("status", ["active", "trialing"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (assistantsResult.error || documentsResult.error || conversationsResult.error || messagesResult.error || usageResult.error || subscriptionResult.error) {
    console.error("assistant_workspace_load_failed", { codes: [assistantsResult.error?.code, documentsResult.error?.code, conversationsResult.error?.code, messagesResult.error?.code, usageResult.error?.code, subscriptionResult.error?.code].filter(Boolean) });
    return <main className="auth-page"><section className="auth-card"><h1>{words.unavailable}</h1><p>{words.unavailableText}</p></section></main>;
  }
  const assistants = (assistantsResult.data ?? []) as Assistant[];
  const documents = documentsResult.data ?? [];
  const conversations = (conversationsResult.data ?? []) as Conversation[];
  const messages = (messagesResult.data ?? []) as Message[];
  const usage = usageResult.data ?? [];
  const currentMonthStart = new Date(); currentMonthStart.setDate(1); currentMonthStart.setHours(0, 0, 0, 0);
  const monthUsage = usage.filter(event => new Date(event.occurred_at) >= currentMonthStart);
  const tokensUsed = monthUsage.reduce((sum, event) => sum + Number(event.quantity ?? 0), 0);
  const estimatedCost = monthUsage.reduce((sum, event) => sum + Number(event.estimated_cost_usd ?? 0), 0);
  let tokenLimit = 0;
  if (subscriptionResult.data?.plan_id) {
    const { data: plan } = await supabase.from("plans").select("limits").eq("id", subscriptionResult.data.plan_id).maybeSingle();
    tokenLimit = Number((plan?.limits as Record<string, unknown> | null)?.monthly_ai_tokens ?? 0);
  }
  const assistantMap = new Map(assistants.map(assistant => [assistant.id, assistant]));
  const documentMap = new Map<string, typeof documents>();
  for (const document of documents) documentMap.set(document.assistant_id, [...(documentMap.get(document.assistant_id) ?? []), document]);
  const messagesMap = new Map<string, Message[]>();
  for (const message of [...messages].reverse()) messagesMap.set(message.conversation_id, [...(messagesMap.get(message.conversation_id) ?? []), message]);
  const email = typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : "CYFER";
  const siteOrigin = (process.env.NEXT_PUBLIC_APP_URL ?? "https://your-cyfer-domain.com").replace(/\/$/, "");
  const openConversations = conversations.filter(conversation => conversation.status !== "closed");

  return <main className="assistant-page">
    <header className="assistant-header"><Link href={fr ? "/fr" : "/"} className="assistant-brand"><Image src="/brand/cyfer-logo-original.png" alt={words.home} width={1536} height={1024} priority /></Link><div><span>{email}</span><form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline">{words.signOut}</button></form></div></header>
    <div className="assistant-shell"><aside className="assistant-sidebar"><p className="eyebrow">{words.workspace.toUpperCase()}</p><a href="#overview">{words.title}</a><a href="#assistants">{words.assistants}</a><a href="#conversations">{words.customers}</a><Link href={fr ? "/fr/dashboard" : "/dashboard"}>{words.backWorkspace}</Link></aside>
      <div className="assistant-main">
        <section className="assistant-welcome" id="overview"><div><p className="eyebrow"><span className="pulse-dot" />{words.workspace.toUpperCase()}</p><h1>{words.title}</h1><p>{organization?.name} · {words.subtitle}</p></div><span className="workspace-role">{membership.role}</span></section>
        <div className="assistant-metrics"><article><span>{words.assistants}</span><strong>{assistants.length}</strong></article><article><span>{words.customers}</span><strong>{conversations.length}</strong></article><article><span>{words.usage}</span><strong>{tokensUsed.toLocaleString(fr ? "fr-FR" : "en-US")}{tokenLimit ? ` / ${tokenLimit.toLocaleString(fr ? "fr-FR" : "en-US")}` : ""}</strong></article><article><span>{words.usageCost}</span><strong>${estimatedCost.toFixed(4)}</strong></article></div>

        <section className="assistant-panel" id="assistants"><div className="assistant-panel-heading"><div><p className="eyebrow">{words.assistants.toUpperCase()}</p><h2>{words.assistants}</h2></div><span>{assistants.length} / 50</span></div>
          {canManage && <details className="assistant-create"><summary>{words.newAssistant}</summary><AssistantSettingsForm organizationId={membership.organization_id} locale={locale} /></details>}
          {!assistants.length && <p className="assistant-empty">{words.noAssistants}</p>}
          <div className="assistant-card-list">{assistants.map(assistant => {
            const assistantDocs = documentMap.get(assistant.id) ?? [];
            const embedCode = `<script defer src="${siteOrigin}/assistant/widget/${assistant.public_key}.js"></script>`;
            return <article className="assistant-card" key={assistant.id}>
              <div className="assistant-card-heading"><div><p className="eyebrow">{words.title.toUpperCase()}</p><h3>{assistant.name}</h3></div><span className={`admin-status status-${assistant.status}`}>{statusLabel(assistant.status, words)}</span></div>
              <p className="assistant-hint">{words.publish}</p>
              <div className="assistant-card-columns"><section><h4>{words.documents} · {assistantDocs.length}</h4>{canManage && <AssistantDocumentUpload assistantId={assistant.id} locale={locale} />}<div className="assistant-doc-list">{assistantDocs.map(document => <div className="assistant-doc" key={document.id}><span>{document.filename}<small>{statusLabel(document.status, words)} · {Math.round(Number(document.file_size_bytes) / 1024)} KB</small>{document.error_message && <small className="assistant-error-text">{document.error_message}</small>}</span><b className={`admin-status status-${document.status}`}>{statusLabel(document.status, words)}</b></div>)}{!assistantDocs.length && <p className="assistant-empty">{words.noDocs}</p>}</div></section>
                <section><h4>{words.embed}</h4><p className="assistant-hint">{words.copy}</p><textarea className="assistant-embed-code" readOnly value={embedCode} onFocus={event => event.currentTarget.select()} /><p className="assistant-hint">{words.embedInstructions}</p><p className="assistant-domain-list"><strong>{words.domains}:</strong> {assistant.allowed_domains.join(", ") || "—"}</p></section></div>
              {canManage && <details className="assistant-settings"><summary>{words.settings}</summary><AssistantSettingsForm organizationId={membership.organization_id} assistant={assistant} locale={locale} /></details>}
            </article>;
          })}</div>
        </section>

        <section className="assistant-panel" id="conversations"><div className="assistant-panel-heading"><div><p className="eyebrow">{words.customers.toUpperCase()}</p><h2>{words.customers}</h2></div><span>{openConversations.length} {words.open.toLowerCase()}</span></div>
          {!conversations.length && <p className="assistant-empty">{words.noConversations}</p>}
          <div className="assistant-conversation-list">{conversations.map(conversation => {
            const assistant = assistantMap.get(conversation.assistant_id);
            const threadMessages = (messagesMap.get(conversation.id) ?? []).slice(-8);
            return <article className="assistant-conversation" key={conversation.id}><div className="assistant-conversation-heading"><div><h3>{conversation.visitor_name || words.customer}{conversation.visitor_email ? ` · ${conversation.visitor_email}` : ""}</h3><small>{assistant?.name ?? "—"} · {new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(conversation.started_at))}</small></div><span className={`admin-status status-${conversation.status}`}>{statusLabel(conversation.status, words)}</span></div>
              {conversation.lead_captured_at && <p className="assistant-consent-badge">{words.captured}</p>}
              <div className="assistant-thread">{threadMessages.map(message => <div className={`assistant-thread-message role-${message.role}`} key={message.id}><strong>{message.role === "human" ? (fr ? "Équipe" : "Team") : message.role === "assistant" ? "AI" : words.customer}</strong><p>{message.content}</p></div>)}</div>
              {canManage && conversation.status !== "closed" && <div className="assistant-conversation-actions"><AssistantHumanReplyForm organizationId={membership.organization_id} conversationId={conversation.id} locale={locale} /><AssistantCloseConversationForm organizationId={membership.organization_id} conversationId={conversation.id} locale={locale} /></div>}
            </article>;
          })}</div>
        </section>
      </div>
    </div>
  </main>;
}
