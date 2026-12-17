import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { signOutAction } from "@/app/actions/auth";
import { CheckoutButton } from "@/components/checkout-button";
import { FlowBuilderForm, FlowRunForm, FlowWorkflowControls } from "@/components/flow-forms";
import { getSupabaseConfig } from "@/lib/supabase/config";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { FlowTriggerType } from "@/lib/flow/validation";

type Locale = "en" | "fr";
type FlowWorkflow = { id: string; organization_id: string; name: string; description: string; enabled: boolean; trigger_type: FlowTriggerType; trigger_config: { allowed_domains?: string[]; every_minutes?: number } | null; public_key: string; next_run_at: string | null; archived_at: string | null; revision: number; created_at: string };
type FlowStep = { id: string; organization_id: string; workflow_id: string; revision: number; position: number; step_type: string; config: Record<string, unknown> };
type FlowRun = { id: string; workflow_id: string; status: string; trigger_payload: Record<string, unknown>; started_at: string | null; finished_at: string | null; error_message: string | null; created_at: string };
type FlowRunStep = { id: string; run_id: string; position: number; status: string; output: Record<string, unknown>; error_message: string | null };

const words = {
  en: { setup: "CYFER Flow is not connected yet", setupText: "Configure Supabase and apply migrations 0001–0006 to enable workflow data and run history.", home: "CYFER home", signOut: "Sign out", title: "CYFER Flow", subtitle: "Build reliable business workflows from forms, webhooks and schedules.", workspace: "Flow workspace", workflows: "Workflows", runs: "Runs this month", monthly: "Monthly run limit", contacts: "Captured leads", savedContacts: "Saved Flow contacts", newWorkflow: "Build a workflow", noWorkflows: "No workflows yet. Choose a template and add your first workflow.", noRuns: "No runs have been recorded.", noContacts: "No contacts captured yet.", active: "Active", paused: "Paused", archived: "Archived", form: "Web form", webhook: "Signed webhook", schedule: "Scheduled interval", manual: "Manual", steps: "Steps", trigger: "Trigger endpoint", frequency: "Next scheduled run", open: "Open", success: "Succeeded", failed: "Failed", running: "Running", queued: "Queued", cancelled: "Cancelled", description: "Description", configuration: "Configuration", history: "Execution history", viewAll: "Customer workspace", subscribe: "Subscribe to unlock CYFER Flow", subscribeText: "Workflow access requires an active Flow plan. Checkout starts with XAF.", buy: "Choose Starter plan", billing: "XAF monthly Starter plan", unavailable: "Flow data is unavailable", unavailableText: "Apply migrations 0001–0006 and verify your workspace and active CYFER Flow subscription.", noPlan: "No active CYFER Flow subscription.", archivedNotice: "Archived workflows retain their run history and no longer use a workflow slot.", enabledHelp: "Enable a workflow after validating its actions and external credentials." },
  fr: { setup: "CYFER Flow n’est pas encore connecté", setupText: "Configurez Supabase et appliquez les migrations 0001 à 0006 pour activer les flux et leur historique.", home: "Accueil CYFER", signOut: "Déconnexion", title: "CYFER Flow", subtitle: "Créez des flux fiables à partir de formulaires, webhooks et planifications.", workspace: "Espace Flow", workflows: "Flux", runs: "Exécutions ce mois", monthly: "Limite mensuelle", contacts: "Prospects capturés", savedContacts: "Contacts Flow enregistrés", newWorkflow: "Construire un flux", noWorkflows: "Aucun flux. Choisissez un modèle et créez votre premier flux.", noRuns: "Aucune exécution enregistrée.", noContacts: "Aucun contact capturé.", active: "Actif", paused: "En pause", archived: "Archivé", form: "Formulaire web", webhook: "Webhook signé", schedule: "Intervalle planifié", manual: "Manuel", steps: "Étapes", trigger: "Endpoint de déclenchement", frequency: "Prochaine exécution", open: "Ouvert", success: "Réussi", failed: "Échec", running: "En cours", queued: "En attente", cancelled: "Annulé", description: "Description", configuration: "Configuration", history: "Historique des exécutions", viewAll: "Espace client", subscribe: "Abonnez-vous pour activer CYFER Flow", subscribeText: "L’accès aux flux nécessite un forfait actif. Le paiement initial accepte le XAF.", buy: "Choisir Starter", billing: "Forfait Starter mensuel XAF", unavailable: "Données Flow indisponibles", unavailableText: "Appliquez les migrations 0001 à 0006 et vérifiez l’espace et l’abonnement CYFER Flow.", noPlan: "Aucun abonnement CYFER Flow actif.", archivedNotice: "Les flux archivés conservent leur historique et libèrent un emplacement.", enabledHelp: "Activez un flux après vérification des actions et des identifiants externes." },
} as const;

function moneyXaf(amount: number | string, locale: Locale) {
  return new Intl.NumberFormat(locale === "fr" ? "fr-FR" : "en-US", { style: "currency", currency: "XAF", maximumFractionDigits: 0 }).format(Number(amount));
}

function translateType(type: string, t: typeof words.en | typeof words.fr) {
  if (type === "form_submission") return t.form;
  if (type === "webhook") return t.webhook;
  if (type === "schedule") return t.schedule;
  return t.manual;
}

function translateStatus(status: string, t: typeof words.en | typeof words.fr) {
  if (status === "succeeded") return t.success;
  if (status === "failed") return t.failed;
  if (status === "running") return t.running;
  if (status === "queued") return t.queued;
  return t.cancelled;
}

export async function FlowWorkspace({ locale = "en" }: { locale?: Locale }) {
  const fr = locale === "fr";
  const t = words[locale];
  if (!getSupabaseConfig()) return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / FLOW</p><h1>{t.setup}</h1><p>{t.setupText}</p><Link className="button button-outline" href={fr ? "/fr" : "/"}>{t.home}</Link></section></main>;
  const supabase = await createSupabaseServerClient();
  const { data: claimsData, error: claimsError } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (claimsError || typeof userId !== "string") redirect(fr ? "/fr/login" : "/login");
  const { data: memberships, error: membershipError } = await supabase.from("organization_members").select("organization_id,role").eq("user_id", userId).limit(1);
  if (membershipError) return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  const membership = memberships?.[0];
  if (!membership) redirect(fr ? "/fr/onboarding" : "/onboarding");
  const [{ data: organization, error: organizationError }, { data: access, error: accessError }] = await Promise.all([
    supabase.from("organizations").select("name,status").eq("id", membership.organization_id).maybeSingle(),
    supabase.rpc("has_product_access", { p_organization_id: membership.organization_id, p_product_id: "flow" }),
  ]);
  if (organizationError || accessError || organization?.status !== "active") return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  const canManage = membership.role === "owner" || membership.role === "admin";
  if (access !== true) {
    const { data: plan } = await supabase.from("plans").select("id,amount_minor").eq("product_id", "flow").eq("tier", "starter").eq("cadence", "monthly").eq("currency", "XAF").eq("is_active", true).maybeSingle();
    return <main className="auth-page"><section className="auth-card"><p className="eyebrow">CYFER / FLOW</p><h1>{t.subscribe}</h1><p>{t.subscribeText}</p><p className="desk-price">{t.billing}: {plan ? moneyXaf(plan.amount_minor, locale) : "—"}</p>{plan && canManage && <CheckoutButton organizationId={membership.organization_id} planId={plan.id} locale={locale}>{t.buy} · {moneyXaf(plan.amount_minor, locale)}</CheckoutButton>}<Link className="button button-outline" href={fr ? "/fr/dashboard" : "/dashboard"}>{t.viewAll}</Link></section></main>;
  }

  const currentMonthStart = new Date(); currentMonthStart.setDate(1); currentMonthStart.setHours(0, 0, 0, 0);
  const [workflowResult, stepResult, runResult, runStepResult, contactResult, subscriptionResult, usageResult] = await Promise.all([
    supabase.from("workflows").select("id,organization_id,name,description,enabled,trigger_type,trigger_config,public_key,next_run_at,archived_at,revision,created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(100),
    supabase.from("workflow_steps").select("id,organization_id,workflow_id,revision,position,step_type,config").eq("organization_id", membership.organization_id).order("position", { ascending: true }).limit(600),
    supabase.from("workflow_runs").select("id,workflow_id,status,trigger_payload,started_at,finished_at,error_message,created_at").eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(100),
    supabase.from("workflow_run_steps").select("id,run_id,position,status,output,error_message").eq("organization_id", membership.organization_id).order("position", { ascending: true }).limit(600),
    supabase.from("workflow_contacts").select("id,name,email,phone,company,created_at", { count: "exact" }).eq("organization_id", membership.organization_id).order("created_at", { ascending: false }).limit(100),
    supabase.from("subscriptions").select("plan_id,period_ends_at").eq("organization_id", membership.organization_id).eq("product_id", "flow").in("status", ["trialing", "active"]).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("usage_events").select("id", { count: "exact", head: true }).eq("organization_id", membership.organization_id).eq("product_id", "flow").eq("event_type", "flow.run").gte("occurred_at", currentMonthStart.toISOString()),
  ]);
  if (workflowResult.error || stepResult.error || runResult.error || runStepResult.error || contactResult.error || subscriptionResult.error || usageResult.error) {
    console.error("flow_workspace_load_failed", { codes: [workflowResult.error?.code, stepResult.error?.code, runResult.error?.code, runStepResult.error?.code, contactResult.error?.code, subscriptionResult.error?.code, usageResult.error?.code].filter(Boolean) });
    return <main className="auth-page"><section className="auth-card"><h1>{t.unavailable}</h1><p>{t.unavailableText}</p></section></main>;
  }
  const workflows = (workflowResult.data ?? []) as FlowWorkflow[];
  const steps = (stepResult.data ?? []) as FlowStep[];
  const runs = (runResult.data ?? []) as FlowRun[];
  const runSteps = (runStepResult.data ?? []) as FlowRunStep[];
  const contacts = contactResult.data ?? [];
  const activeWorkflows = workflows.filter(workflow => workflow.archived_at === null);
  const monthRunCount = usageResult.count ?? 0;
  const contactCount = contactResult.count ?? 0;
  let runLimit = 0;
  let workflowLimit = 0;
  if (subscriptionResult.data?.plan_id) {
    const { data: plan } = await supabase.from("plans").select("limits").eq("id", subscriptionResult.data.plan_id).maybeSingle();
    runLimit = Number((plan?.limits as Record<string, unknown> | null)?.monthly_workflow_runs ?? 0);
    workflowLimit = Number((plan?.limits as Record<string, unknown> | null)?.projects ?? 0);
  }
  const userEmail = typeof claimsData?.claims?.email === "string" ? claimsData.claims.email : "CYFER";
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
  const runsByWorkflow = new Map<string, FlowRun[]>();
  for (const run of runs) runsByWorkflow.set(run.workflow_id, [...(runsByWorkflow.get(run.workflow_id) ?? []), run]);
  const runStepsByRun = new Map<string, FlowRunStep[]>();
  for (const runStep of runSteps) runStepsByRun.set(runStep.run_id, [...(runStepsByRun.get(runStep.run_id) ?? []), runStep]);
  const stepsByWorkflow = new Map<string, FlowStep[]>();
  for (const step of steps) stepsByWorkflow.set(step.workflow_id, [...(stepsByWorkflow.get(step.workflow_id) ?? []), step]);

  return <main className="flow-page">
    <header className="flow-header"><Link href={fr ? "/fr" : "/"} className="flow-brand"><Image src="/brand/cyfer-logo-original.png" alt="CYFER" width={1536} height={1024} priority /></Link><div><span>{userEmail}</span><form action={signOutAction}><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline" type="submit">{t.signOut}</button></form></div></header>
    <div className="flow-shell"><aside className="flow-sidebar"><p className="eyebrow">{t.workspace.toUpperCase()}</p><a href="#overview">{t.title}</a><a href="#workflows">{t.workflows}</a><a href="#contacts">{t.contacts}</a><Link href={fr ? "/fr/dashboard" : "/dashboard"}>{t.viewAll}</Link></aside>
      <div className="flow-main">
        <section className="flow-welcome" id="overview"><div><p className="eyebrow"><span className="pulse-dot" />CYFER / FLOW</p><h1>{t.title}</h1><p>{organization?.name} · {t.subtitle}</p></div><span className="workspace-role">{membership.role}</span></section>
        <div className="flow-metrics"><article><span>{t.workflows}</span><strong>{activeWorkflows.length}</strong></article><article><span>{t.runs}</span><strong>{monthRunCount.toLocaleString(fr ? "fr-FR" : "en-US")}</strong></article><article><span>{t.monthly}</span><strong>{runLimit.toLocaleString(fr ? "fr-FR" : "en-US")}</strong></article><article><span>{t.contacts}</span><strong>{contactCount.toLocaleString(fr ? "fr-FR" : "en-US")}</strong></article></div>

        <section className="flow-panel" id="workflows"><div className="flow-panel-heading"><div><p className="eyebrow">{t.workflows.toUpperCase()}</p><h2>{t.workflows}</h2></div><span>{activeWorkflows.length} / {workflowLimit > 0 ? workflowLimit : "—"}</span></div>
          {canManage && <details className="flow-new-workflow"><summary>{t.newWorkflow}</summary><FlowBuilderForm organizationId={membership.organization_id} locale={locale} siteOrigin={origin} />{!origin && <p className="flow-hint">{fr ? "Définissez NEXT_PUBLIC_APP_URL pour générer les URL complètes d’intégration." : "Set NEXT_PUBLIC_APP_URL to generate complete integration URLs."}</p>}</details>}
          {!workflows.length && <p className="flow-empty">{t.noWorkflows}</p>}
          <div className="flow-workflow-list">{workflows.map(workflow => {
            const workflowSteps = (stepsByWorkflow.get(workflow.id) ?? []).filter(step => step.revision === workflow.revision);
            const workflowRuns = (runsByWorkflow.get(workflow.id) ?? []).slice(0, 10);
            return <article className={`flow-workflow-card${workflow.archived_at ? " is-archived" : ""}`} key={workflow.id}>
              <div className="flow-workflow-card-heading"><div><p className="eyebrow">{translateType(workflow.trigger_type, t)} · {workflowSteps.length} {t.steps.toLowerCase()}</p><h3>{workflow.name}</h3><p>{workflow.description}</p></div><span className={`admin-status status-${workflow.archived_at ? "archived" : workflow.enabled ? "active" : "paused"}`}>{workflow.archived_at ? t.archived : workflow.enabled ? t.active : t.paused}</span></div>
              {workflow.trigger_type === "form_submission" && <div className="flow-endpoint"><span>{t.trigger}</span><code>{origin || "https://your-cyfer-domain.com"}/api/flow/{workflow.public_key}</code><small>{fr ? "Origines autorisées :" : "Allowed origins:"} {workflow.trigger_config?.allowed_domains?.join(", ") || "—"}</small></div>}
              {workflow.trigger_type === "webhook" && <div className="flow-endpoint"><span>{t.trigger}</span><code>{origin || "https://your-cyfer-domain.com"}/api/flow/{workflow.public_key}</code><small>{fr ? "Utilisez Authorization: Bearer et un Idempotency-Key stable. Le secret est affiché une seule fois à la création." : "Use Authorization: Bearer and a stable Idempotency-Key. The secret is shown once when the workflow is created."}</small></div>}
              {workflow.trigger_type === "schedule" && <div className="flow-endpoint"><span>{t.frequency}</span><code>{workflow.trigger_config?.every_minutes ?? "—"} min · UTC</code><small>{workflow.next_run_at ? new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(workflow.next_run_at)) : (fr ? "En attente de la prochaine exécution planifiée." : "Waiting for the next scheduled run.")}</small></div>}
              <div className="flow-step-summary">{workflowSteps.map(step => <div key={step.id}><span>{String(step.position + 1).padStart(2, "0")}</span><strong>{step.step_type === "condition" ? (fr ? "Condition" : "Condition") : step.step_type === "email" ? (fr ? "E-mail" : "Email") : step.step_type === "webhook" ? "HTTPS webhook" : step.step_type === "delay" ? (fr ? "Attente" : "Delay") : (fr ? "Enregistrer le prospect" : "Save lead")}</strong></div>)}</div>
              {workflow.archived_at && <p className="flow-hint">{t.archivedNotice}</p>}
              {canManage && !workflow.archived_at && <details className="flow-edit-workflow"><summary>{t.configuration}</summary><FlowBuilderForm organizationId={membership.organization_id} locale={locale} workflow={workflow} steps={stepsByWorkflow.get(workflow.id) ?? []} siteOrigin={origin} /></details>}
              {canManage && !workflow.archived_at && <div className="flow-workflow-actions"><FlowRunForm workflowId={workflow.id} locale={locale} /><FlowWorkflowControls organizationId={membership.organization_id} workflowId={workflow.id} enabled={workflow.enabled} archived={Boolean(workflow.archived_at)} locale={locale} /></div>}
              <section className="flow-history"><div className="flow-history-heading"><h4>{t.history}</h4><span>{workflowRuns.length}</span></div>{workflowRuns.length ? workflowRuns.map(run => <article className="flow-run-entry" key={run.id}><div><span className={`admin-status status-${run.status}`}>{translateStatus(run.status, t)}</span><time>{new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { dateStyle: "short", timeStyle: "short" }).format(new Date(run.created_at))}</time></div>{run.error_message && <p className="flow-run-error">{run.error_message}</p>}{(runStepsByRun.get(run.id) ?? []).sort((a, b) => a.position - b.position).map(runStep => <small key={runStep.id}>{fr ? "Étape" : "Step"} {runStep.position + 1}: {translateStatus(runStep.status, t)}{runStep.error_message ? ` · ${runStep.error_message}` : ""}</small>)}</article>) : <p className="flow-empty">{t.noRuns}</p>}</section>
            </article>;
          })}</div>
        </section>

        <section className="flow-panel" id="contacts"><div className="flow-panel-heading"><div><p className="eyebrow">{t.contacts.toUpperCase()}</p><h2>{t.savedContacts}</h2></div><span>{contactCount.toLocaleString(fr ? "fr-FR" : "en-US")}</span></div>{contacts.length ? <div className="flow-contact-list">{contacts.map(contact => <article key={contact.id}><strong>{contact.name}</strong><span>{[contact.email, contact.phone, contact.company].filter(Boolean).join(" · ")}</span><time>{new Intl.DateTimeFormat(fr ? "fr-FR" : "en-US", { dateStyle: "medium" }).format(new Date(contact.created_at))}</time></article>)}</div> : <p className="flow-empty">{t.noContacts}</p>}</section>
      </div>
    </div>
  </main>;
}
