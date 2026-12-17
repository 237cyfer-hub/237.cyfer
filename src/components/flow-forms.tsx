"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { archiveFlowWorkflowAction, runFlowNowAction, saveFlowWorkflowAction, setFlowEnabledAction, type FlowActionState } from "@/app/actions/flow";
import type { FlowStepDefinition, FlowTriggerType } from "@/lib/flow/validation";

type Locale = "en" | "fr";
type WorkflowSeed = { id?: string; name?: string; description?: string; trigger_type?: FlowTriggerType; trigger_config?: { allowed_domains?: string[]; every_minutes?: number } | null; enabled?: boolean; revision?: number; archived_at?: string | null };
type SavedStep = { id: string; position: number; step_type: string; config: Record<string, unknown>; revision?: number };

const templates = {
  lead: { name: "Lead capture form", trigger: "form_submission" as const, steps: [{ type: "create_lead", config: {} }] as FlowStepDefinition[] },
  email: { name: "Notify my team about a form", trigger: "form_submission" as const, steps: [
    { type: "condition", config: { path: "email", operator: "exists", value: "" } },
    { type: "email", config: { to: "", subject: "New inquiry from {{name}}", body: "Name: {{name}}\nEmail: {{email}}\nPhone: {{phone}}\nCompany: {{company}}\nMessage: {{message}}" } },
    { type: "create_lead", config: {} },
  ] as FlowStepDefinition[] },
  webhook: { name: "Receive a signed webhook", trigger: "webhook" as const, steps: [{ type: "webhook", config: { url: "" } }] as FlowStepDefinition[] },
  schedule: { name: "Scheduled HTTPS check", trigger: "schedule" as const, steps: [{ type: "webhook", config: { url: "" } }] as FlowStepDefinition[] },
} as const;

const emptyStep = (): FlowStepDefinition => ({ type: "create_lead", config: {} });

function Status({ state }: { state: FlowActionState | undefined }) {
  if (!state?.message) return null;
  return <p className={state.success ? "flow-success" : "flow-error"} role="status">{state.message}</p>;
}

export function FlowBuilderForm({ organizationId, locale = "en", workflow, steps = [], siteOrigin = "" }: { organizationId: string; locale?: Locale; workflow?: WorkflowSeed; steps?: SavedStep[]; siteOrigin?: string }) {
  const fr = locale === "fr";
  const router = useRouter();
  const [state, action, pending] = useActionState(saveFlowWorkflowAction, undefined);
  const defaultTrigger = workflow?.trigger_type ?? "form_submission";
  const [templateKey, setTemplateKey] = useState("lead");
  const [name, setName] = useState(workflow?.name ?? templates.lead.name);
  const [description, setDescription] = useState(workflow?.description ?? "");
  const [triggerType, setTriggerType] = useState<FlowTriggerType>(defaultTrigger);
  const [allowedDomains, setAllowedDomains] = useState((workflow?.trigger_config?.allowed_domains ?? []).join("\n"));
  const [everyMinutes, setEveryMinutes] = useState(String(workflow?.trigger_config?.every_minutes ?? 60));
  const currentSteps = [...steps].filter(step => workflow?.revision === undefined || step.revision === workflow.revision).sort((a, b) => a.position - b.position).map(step => ({ type: step.step_type, config: step.config } as FlowStepDefinition));
  const [flowSteps, setFlowSteps] = useState<FlowStepDefinition[]>(currentSteps.length ? currentSteps : [emptyStep()]);

  useEffect(() => { if (state?.success && !state.webhookSecret) router.refresh(); }, [state?.success, state?.webhookSecret, router]);

  function changeTemplate(key: string) {
    const selected = templates[key as keyof typeof templates];
    if (!selected) return;
    setTemplateKey(key); setName(selected.name); setTriggerType(selected.trigger); setFlowSteps(selected.steps.map(step => ({ type: step.type, config: { ...step.config } }) as FlowStepDefinition));
    if (selected.trigger === "form_submission") setAllowedDomains("");
    if (selected.trigger === "schedule") setEveryMinutes("60");
  }

  function replaceStep(index: number, value: FlowStepDefinition) { setFlowSteps(current => current.map((step, i) => i === index ? value : step)); }
  function changeStepType(index: number, value: FlowStepDefinition["type"]) {
    const next: FlowStepDefinition = value === "condition" ? { type: value, config: { path: "email", operator: "exists", value: "" } }
      : value === "email" ? { type: value, config: { to: "", subject: "New inquiry", body: "{{name}}: {{message}}" } }
      : value === "webhook" ? { type: value, config: { url: "" } }
      : value === "delay" ? { type: value, config: { seconds: 1 } }
      : { type: value, config: {} };
    replaceStep(index, next);
  }
  function setConfigField(index: number, key: string, value: string) {
    const step = flowSteps[index];
    if (!step) return;
    const config = { ...step.config, [key]: key === "seconds" ? Number(value) : value };
    replaceStep(index, { ...step, config } as FlowStepDefinition);
  }
  function moveStep(index: number, direction: -1 | 1) {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= flowSteps.length) return;
    const updated = [...flowSteps]; [updated[index], updated[nextIndex]] = [updated[nextIndex], updated[index]]; setFlowSteps(updated);
  }

  const endpoint = state?.publicKey ? `${siteOrigin}/api/flow/${state.publicKey}` : "";
  const formSnippet = endpoint && defaultTrigger !== "webhook" && triggerType === "form_submission"
    ? `fetch(${JSON.stringify(endpoint)}, {\n  method: "POST",\n  headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },\n  body: JSON.stringify({ name, email, phone, company, message, consent: consentCheckboxChecked })\n});`
    : "";
  const webhookSnippet = endpoint && state?.webhookSecret
    ? `fetch(${JSON.stringify(endpoint)}, {\n  method: "POST",\n  headers: { "Content-Type": "application/json", "Authorization": "Bearer ${state.webhookSecret}", "Idempotency-Key": event.id },\n  body: JSON.stringify(event)\n});`
    : "";

  return <form action={action} className="flow-builder-form">
    <input type="hidden" name="organizationId" value={organizationId} />
    <input type="hidden" name="workflowId" value={workflow?.id ?? ""} />
    <input type="hidden" name="locale" value={locale} />
    <input type="hidden" name="stepsJson" value={JSON.stringify(flowSteps)} />
    {!workflow && <label className="flow-field">{fr ? "Modèle de départ" : "Start from a template"}<select value={templateKey} onChange={event => changeTemplate(event.target.value)}><option value="lead">{fr ? "Capturer un prospect depuis un formulaire" : "Capture a lead from a form"}</option><option value="email">{fr ? "Notifier l’équipe d’un nouveau formulaire" : "Notify my team about a form"}</option><option value="webhook">{fr ? "Recevoir un webhook signé" : "Receive a signed webhook"}</option><option value="schedule">{fr ? "Appel HTTPS planifié" : "Scheduled HTTPS call"}</option></select></label>}
    <label className="flow-field">{fr ? "Nom du flux" : "Workflow name"}<input name="name" value={name} minLength={2} maxLength={80} onChange={event => setName(event.target.value)} required /></label>
    <label className="flow-field">{fr ? "Description" : "Description"}<input name="description" value={description} maxLength={500} onChange={event => setDescription(event.target.value)} placeholder={fr ? "Ce que ce flux automatise" : "What this workflow automates"} /></label>
    <label className="flow-field">{fr ? "Déclencheur" : "Trigger"}<select name="triggerType" value={triggerType} disabled={Boolean(workflow)} onChange={event => setTriggerType(event.target.value as FlowTriggerType)}><option value="form_submission">{fr ? "Envoi de formulaire web" : "Website form submission"}</option><option value="webhook">Webhook signé</option><option value="schedule">{fr ? "Planification périodique (UTC)" : "Scheduled interval (UTC)"}</option><option value="manual">{fr ? "Manuel depuis l’espace" : "Manual from workspace"}</option></select>{workflow && <input type="hidden" name="triggerType" value={workflow.trigger_type} />}</label>
    {triggerType === "form_submission" && <label className="flow-field flow-field-wide">{fr ? "Domaines web autorisés" : "Allowed website domains"}<textarea name="allowedDomains" rows={2} maxLength={2000} value={allowedDomains} onChange={event => setAllowedDomains(event.target.value)} placeholder={fr ? "exemple.com\n*.exemple.com" : "example.com\n*.example.com"} required /><small>{fr ? "Un domaine par ligne. Les soumissions nécessitent HTTPS et une origine autorisée." : "One domain per line. Form submissions require HTTPS and an allowed origin."}</small></label>}
    {triggerType === "schedule" && <label className="flow-field">{fr ? "Intervalle en minutes" : "Interval in minutes"}<input name="everyMinutes" type="number" min={5} max={10080} step={1} value={everyMinutes} onChange={event => setEveryMinutes(event.target.value)} required /><small>{fr ? "De 5 minutes à 7 jours, heure UTC. Le planificateur démarre après déploiement en production." : "5 minutes to 7 days, UTC. The scheduler runs after a production deployment."}</small></label>}

    <section className="flow-step-editor flow-field-wide"><div className="flow-section-heading"><div><p className="eyebrow">{fr ? "CONSTRUCTION DU FLUX" : "WORKFLOW BUILDER"}</p><h3>{fr ? "Étapes d’action" : "Action steps"}</h3></div><button className="button button-small button-outline" type="button" disabled={flowSteps.length >= 6} onClick={() => setFlowSteps(current => [...current, emptyStep()])}>{fr ? "+ Ajouter une étape" : "+ Add step"}</button></div>
      <div className="flow-step-list">{flowSteps.map((step, index) => <article className="flow-step-editor-card" key={index}><div className="flow-step-title"><strong>{String(index + 1).padStart(2, "0")}</strong><select aria-label={fr ? `Type d’étape ${index + 1}` : `Step ${index + 1} type`} value={step.type} onChange={event => changeStepType(index, event.target.value as FlowStepDefinition["type"])}><option value="condition">{fr ? "Condition" : "Condition"}</option><option value="email">{fr ? "Notifier par e-mail" : "Send email notification"}</option><option value="webhook">Webhook HTTPS</option><option value="create_lead">{fr ? "Enregistrer le prospect" : "Save lead"}</option><option value="delay">{fr ? "Courte attente" : "Short delay"}</option></select><div><button type="button" aria-label={fr ? "Monter" : "Move up"} onClick={() => moveStep(index, -1)} disabled={index === 0}>↑</button><button type="button" aria-label={fr ? "Descendre" : "Move down"} onClick={() => moveStep(index, 1)} disabled={index === flowSteps.length - 1}>↓</button><button type="button" aria-label={fr ? "Supprimer" : "Remove"} onClick={() => setFlowSteps(current => current.filter((_, i) => i !== index))} disabled={flowSteps.length <= 1}>×</button></div></div>
        {step.type === "condition" && <div className="flow-step-fields"><label>{fr ? "Champ du déclencheur" : "Trigger field"}<input value={step.config.path} onChange={event => setConfigField(index, "path", event.target.value)} placeholder="email" required /></label><label>{fr ? "Opérateur" : "Operator"}<select value={step.config.operator} onChange={event => setConfigField(index, "operator", event.target.value)}><option value="exists">{fr ? "existe" : "exists"}</option><option value="equals">{fr ? "est égal à" : "equals"}</option><option value="contains">{fr ? "contient" : "contains"}</option></select></label>{step.config.operator !== "exists" && <label>{fr ? "Valeur" : "Value"}<input value={step.config.value} onChange={event => setConfigField(index, "value", event.target.value)} maxLength={200} /></label>}<small className="flow-field-wide">{fr ? "Si la condition échoue, les étapes suivantes sont ignorées." : "If this condition fails, remaining steps are skipped."}</small></div>}
        {step.type === "email" && <div className="flow-step-fields"><label>{fr ? "Adresse de notification" : "Notification recipient"}<input type="email" value={step.config.to} onChange={event => setConfigField(index, "to", event.target.value)} maxLength={254} required /></label><label>{fr ? "Objet" : "Subject"}<input value={step.config.subject} onChange={event => setConfigField(index, "subject", event.target.value)} maxLength={160} required /></label><label className="flow-field-wide">{fr ? "Message en texte brut" : "Plain-text message"}<textarea rows={4} value={step.config.body} onChange={event => setConfigField(index, "body", event.target.value)} maxLength={3000} required /><small>{fr ? "Variables disponibles : {{name}}, {{email}}, {{phone}}, {{company}}, {{message}}." : "Available placeholders: {{name}}, {{email}}, {{phone}}, {{company}}, {{message}}."}</small></label></div>}
        {step.type === "webhook" && <div className="flow-step-fields"><label className="flow-field-wide">{fr ? "URL HTTPS de destination" : "HTTPS destination URL"}<input type="url" value={step.config.url} onChange={event => setConfigField(index, "url", event.target.value)} placeholder="https://hooks.example.com/receive" maxLength={2048} required /><small>{fr ? "Les destinations privées, locales, avec port personnalisé ou les redirections sont bloquées." : "Private/local addresses, custom ports and redirects are blocked."}</small></label></div>}
        {step.type === "delay" && <div className="flow-step-fields"><label>{fr ? "Attente en secondes" : "Delay in seconds"}<input type="number" value={step.config.seconds} min={1} max={5} step={1} onChange={event => setConfigField(index, "seconds", event.target.value)} required /></label><small>{fr ? "L’attente est limitée à 5 secondes par étape." : "Wait is capped at 5 seconds per step."}</small></div>}
        {step.type === "create_lead" && <p className="flow-step-help">{fr ? "Enregistre nom, e-mail, téléphone et entreprise uniquement si le champ consent:true est fourni." : "Saves name, email, phone and company only when the payload includes consent:true."}</p>}
      </article>)}</div>
    </section>
    <label className="flow-enabled-toggle"><input name="enabled" type="checkbox" defaultChecked={workflow?.enabled ?? false} />{fr ? "Activer après l’enregistrement" : "Enable after saving"}</label>
    <button className="button button-small button-primary" type="submit" disabled={pending}>{pending ? (fr ? "Enregistrement…" : "Saving…") : (workflow ? (fr ? "Enregistrer les modifications" : "Save changes") : (fr ? "Créer le flux" : "Create workflow"))}</button>
    <Status state={state} />
    {(formSnippet || webhookSnippet) && <div className="flow-one-time-secret"><strong>{state?.webhookSecret ? (fr ? "Secret affiché une seule fois — copiez-le dans votre gestionnaire de secrets." : "One-time webhook secret — copy it to your secret manager.") : (fr ? "Intégration du formulaire" : "Form integration")}</strong><textarea readOnly rows={6} value={webhookSnippet || formSnippet} onFocus={event => event.currentTarget.select()} /><small>{state?.webhookSecret ? (fr ? "La base ne conserve que le condensat du secret. Si vous le perdez, archivez ce flux et créez-en un nouveau." : "Only a hash is stored. If you lose it, archive this workflow and create another.") : (fr ? "Les origines non autorisées sont refusées. Les contacts nécessitent consent:true." : "Unapproved origins are denied. Contact capture requires consent:true.")}</small></div>}
  </form>;
}

export function FlowWorkflowControls({ organizationId, workflowId, enabled, archived, locale = "en" }: { organizationId: string; workflowId: string; enabled: boolean; archived: boolean; locale?: Locale }) {
  const [toggleState, toggleAction, togglePending] = useActionState(setFlowEnabledAction, undefined);
  const [archiveState, archiveAction, archivePending] = useActionState(archiveFlowWorkflowAction, undefined);
  const fr = locale === "fr";
  if (archived) return <Status state={archiveState} />;
  return <div className="flow-controls"><form action={toggleAction}><input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="workflowId" value={workflowId} /><input type="hidden" name="locale" value={locale} /><input type="hidden" name="enabled" value={String(!enabled)} /><button className="button button-small button-outline" disabled={togglePending}>{togglePending ? (fr ? "Mise à jour…" : "Updating…") : (enabled ? (fr ? "Mettre en pause" : "Pause") : (fr ? "Activer" : "Enable"))}</button><Status state={toggleState} /></form><form action={archiveAction}><input type="hidden" name="organizationId" value={organizationId} /><input type="hidden" name="workflowId" value={workflowId} /><input type="hidden" name="locale" value={locale} /><button className="button button-small button-outline" disabled={archivePending}>{archivePending ? (fr ? "Archivage…" : "Archiving…") : (fr ? "Archiver" : "Archive")}</button><Status state={archiveState} /></form></div>;
}

export function FlowRunForm({ workflowId, locale = "en" }: { workflowId: string; locale?: Locale }) {
  const [state, action, pending] = useActionState(runFlowNowAction, undefined);
  const fr = locale === "fr";
  return <form action={action} className="flow-run-form"><input type="hidden" name="workflowId" value={workflowId} /><input type="hidden" name="locale" value={locale} /><label>{fr ? "Charge utile de test (JSON)" : "Test payload (JSON)"}<textarea name="testPayload" rows={3} defaultValue={'{"name":"Sample visitor","email":"visitor@example.test","message":"Please contact me","consent":true}'} maxLength={8000} /></label><button className="button button-small button-outline" disabled={pending}>{pending ? (fr ? "Exécution…" : "Running…") : (fr ? "Lancer un test" : "Run a test")}</button><Status state={state} /></form>;
}
