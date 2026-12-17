import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { AuditForm } from "@/components/audit-form";
import type { CSSProperties } from "react";
import { SiteHeader } from "@/components/site-header";
import { formatXafPrice, getPublicMonthlyXafPrices } from "@/lib/public-pricing";
import { products } from "@/lib/products";

export type CorporatePageKey = "about" | "solutions-ai" | "solutions-automation" | "products" | "pricing" | "contact" | "consultation" | "audit" | "resources" | "terms" | "privacy";

type Copy = {
  eyebrow: string;
  title: string;
  accent: string;
  intro: string;
  cards?: { title: string; text: string }[];
  bullets?: string[];
  cta: string;
};

const copy: Record<"en" | "fr", Record<CorporatePageKey, Copy>> = {
  en: {
    about: {
      eyebrow: "CYBER FUTURE EXCELLENCE & RELIABILITY",
      title: "Technology that gives your business room to move.",
      accent: "Built for practical progress.",
      intro: "CYFER brings useful AI, automation and focused business software into one workspace. Our mission is to help businesses and professionals save time, manage everyday work and adopt digital tools with care.",
      cards: [
        { title: "Practical by design", text: "We start with a real process and choose technology that makes the next step easier to complete and measure." },
        { title: "Built for the region", text: "XAF-first pricing and English and French experiences support businesses across Cameroon and French-speaking African markets." },
        { title: "One connected toolkit", text: "Five focused products share an account and billing foundation, so customers can add tools as their needs grow." },
      ],
      bullets: ["Improve productivity and reduce repetitive administration", "Adopt AI with business context and clear usage limits", "Secure customer and operational data with role-based access"],
      cta: "Get your free business automation audit",
    },
    "solutions-ai": {
      eyebrow: "AI SOLUTIONS",
      title: "Put useful AI to work across the customer journey.",
      accent: "Keep people in control.",
      intro: "Use your business knowledge to help answer routine questions, draft bilingual marketing content and give your team a faster starting point. AI outputs should be reviewed before they affect customers or business decisions.",
      cards: [
        { title: "Customer support assistant", text: "Create an assistant from your business information, add it to a website and review conversations, leads and handoffs." },
        { title: "Marketing content", text: "Draft posts, ads, product descriptions and emails in French or English using a reusable brand voice." },
        { title: "Business process discovery", text: "Map repetitive work and identify where AI can help alongside clear rules, staff review and escalation." },
      ],
      bullets: ["Ground responses in the information you provide", "Track AI use against account limits", "Escalate questions that need a person"],
      cta: "Explore CYFER AI Assistant",
    },
    "solutions-automation": {
      eyebrow: "AUTOMATION SOLUTIONS",
      title: "Connect routine work from first request to follow-up.",
      accent: "Make every handoff visible.",
      intro: "CYFER Flow turns supported form, webhook and scheduled triggers into recorded actions. Booking and Business Desk help organize the customer work that follows. Start small, inspect each run and expand only when the process is dependable.",
      cards: [
        { title: "Connect the steps", text: "Build workflows using available triggers, conditions and actions, and inspect execution history and errors." },
        { title: "Automate customer follow-up", text: "Collect appointment requests, send confirmations and keep customer activity organized." },
        { title: "Keep business records together", text: "Create quotations and invoices, track payments and review revenue in XAF-first workspaces." },
      ],
      bullets: ["Use execution limits to control workloads", "Keep a record of workflow results", "Review failures and retry only when appropriate"],
      cta: "Request a free automation audit",
    },
    products: {
      eyebrow: "THE CYFER TOOLKIT",
      title: "Five focused products. One CYFER account.",
      accent: "Choose the task you want to improve.",
      intro: "Each product has its own workspace and purpose. Sign in once, manage access centrally and add another product when it fits your operations.",
      cta: "Create your CYFER account",
    },
    pricing: {
      eyebrow: "PRICING",
      title: "Start with the plan your work needs.",
      accent: "Scale as usage grows.",
      intro: "Launch prices below are monthly XAF starting prices per product. Product access and AI usage are limited by plan. Quarterly and annual options, and EUR or USD prices, are configured separately.",
      cards: [
        { title: "Starter", text: "For individuals and small teams who need the core product features and a defined monthly usage allowance." },
        { title: "Professional", text: "For growing businesses that need higher limits, more active projects and additional seats." },
        { title: "Business", text: "For teams that need more seats, reporting and priority support." },
      ],
      bullets: ["No unlimited AI consumption", "Prices and limits are centrally managed", "Renewal and payment terms are shown before checkout"],
      cta: "Create an account to choose a plan",
    },
    contact: {
      eyebrow: "CONTACT CYFER",
      title: "Tell us what your team is working through.",
      accent: "We’ll follow up about next steps.",
      intro: "Share the process you want to improve and the best way to reach you. Use the form to ask a question, discuss a product or request a free business automation audit.",
      bullets: ["For a faster assessment, describe one repetitive task", "Include your industry and the tools involved", "A submitted request is recorded only when the form confirms success"],
      cta: "Send a business request",
    },
    consultation: {
      eyebrow: "BOOK A CONSULTATION",
      title: "Start with a focused conversation.",
      accent: "Request a time that works for you.",
      intro: "Tell us about your business and preferred availability. This form sends a consultation request; it does not reserve a calendar slot. CYFER will follow up to confirm a time.",
      bullets: ["Discuss your current process and constraints", "Review relevant CYFER products or service options", "Agree on a clear next step with no obligation"],
      cta: "Request a consultation",
    },
    audit: {
      eyebrow: "FREE BUSINESS AUTOMATION AUDIT",
      title: "Find the work your team can simplify.",
      accent: "Get a practical opportunity map.",
      intro: "Describe a repetitive process, who handles it and where work gets stuck. CYFER will review your request and follow up with practical opportunities. The audit is a discovery conversation, not a promise of specific savings.",
      bullets: ["Short business process discovery", "Written summary of potential improvement areas", "No purchase required"],
      cta: "Request my free audit",
    },
    resources: {
      eyebrow: "CYFER RESOURCES",
      title: "A practical starting point for better operations.",
      accent: "Clear steps before new software.",
      intro: "Use these working notes to prepare an automation conversation. They are general guidance, not a substitute for advice specific to your business.",
      cards: [
        { title: "Automation audit worksheet", text: "Choose one recurring task. Record its trigger, owner, steps, tools, time spent, exceptions and what a successful result looks like." },
        { title: "AI readiness checklist", text: "Collect approved source material, identify sensitive information, set a human review point and decide how to measure useful answers." },
        { title: "Appointment workflow checklist", text: "Define services, duration, opening hours, notice periods, cancellation rules, confirmation messages and the person responsible for exceptions." },
      ],
      bullets: ["Start with a process that happens often", "Write down exceptions before automating", "Measure completion quality as well as time"],
      cta: "Use the free audit to review a process",
    },
    terms: {
      eyebrow: "TERMS & CONDITIONS",
      title: "Service terms — working draft.",
      accent: "Requires business and legal review.",
      intro: "This page is a launch draft to help describe intended service terms. It is not final legal advice or an approved contract. CYFER’s operating entity, address, governing law and support contacts must be completed and reviewed before accepting paid customers.",
      cards: [
        { title: "Accounts and access", text: "Customers are responsible for accurate account details, protecting credentials and managing team member access. Account sharing or access to another customer’s data is not permitted." },
        { title: "Plans and payment", text: "Plan features, limits, currency, renewal interval, taxes and cancellation terms must be displayed before checkout. Access should be activated only after server-side payment verification." },
        { title: "Use of the services", text: "Customers must have rights to information they upload and must not use the services for unlawful, deceptive or harmful activity. AI-generated content requires customer review." },
        { title: "Availability and third parties", text: "Services may depend on infrastructure, AI and payment providers. Their operational terms and material service limits must be disclosed in final terms." },
        { title: "Cancellation and disputes", text: "The final agreement must define cancellation, refunds where applicable, suspension, liability, complaint handling, dispute resolution and governing law." },
      ],
      bullets: ["Draft status: not approved for production acceptance", "Add the legal entity name, address and support contact", "Have counsel review consumer, payment, privacy and jurisdiction terms"],
      cta: "Contact CYFER about these draft terms",
    },
    privacy: {
      eyebrow: "PRIVACY POLICY",
      title: "Privacy information — working draft.",
      accent: "Complete before production use.",
      intro: "This draft describes the data categories the CYFER platform is designed to handle. It is not a legal compliance statement. The operating entity, actual processors, retention periods, transfer locations and privacy contact must be confirmed before launch.",
      cards: [
        { title: "Information customers provide", text: "Account and profile details, business records, customer contacts, appointments, invoices, workflow data, assistant instructions, uploaded knowledge files and support requests." },
        { title: "Service and security records", text: "Usage and product events, timestamps, authentication events and technical logs needed to provide, secure and troubleshoot the platform." },
        { title: "How information is used", text: "To provide requested features, manage accounts and payments, respond to support, protect the service, measure plan usage and improve reliability." },
        { title: "Service providers", text: "Hosting, database, storage, email, AI and payment providers may process data needed for a requested feature. The final policy must name the providers actually enabled and describe relevant transfers." },
        { title: "Retention and customer choices", text: "The final policy must state exact retention and deletion periods, how customers export or remove data and how people can contact CYFER about privacy requests." },
      ],
      bullets: ["Do not upload information unless you have permission to use it", "Review AI and payment provider settings before enabling those features", "Publish actual privacy contact, retention and processor details before launch"],
      cta: "Contact CYFER with a privacy question",
    },
  },
  fr: {
    about: {
      eyebrow: "CYBER FUTURE EXCELLENCE & RELIABILITY",
      title: "La technologie qui donne de l’élan à votre activité.",
      accent: "Pensée pour des progrès concrets.",
      intro: "CYFER réunit IA utile, automatisation et logiciels métier dans un espace de travail. Notre mission est d’aider les entreprises et les professionnels à gagner du temps, mieux gérer leur quotidien et adopter le numérique avec discernement.",
      cards: [
        { title: "Du concret avant tout", text: "Nous partons d’un processus réel et choisissons les outils qui rendent l’étape suivante plus simple et mesurable." },
        { title: "Pensé pour la région", text: "Tarification en XAF et interfaces en français et en anglais pour accompagner les entreprises du Cameroun et d’Afrique francophone." },
        { title: "Un ensemble cohérent", text: "Cinq produits ciblés partagent un compte et une base de facturation, pour ajouter des outils selon vos besoins." },
      ],
      bullets: ["Améliorer la productivité et réduire les tâches administratives répétitives", "Adopter l’IA avec du contexte métier et des limites d’usage claires", "Protéger les données avec des accès selon les rôles"],
      cta: "Demander votre audit gratuit d’automatisation",
    },
    "solutions-ai": {
      eyebrow: "SOLUTIONS D’INTELLIGENCE ARTIFICIELLE",
      title: "Une IA utile tout au long du parcours client.",
      accent: "Gardez la maîtrise humaine.",
      intro: "Appuyez-vous sur vos connaissances métier pour répondre aux questions courantes, rédiger du contenu marketing bilingue et aider vos équipes à démarrer plus vite. Les contenus générés doivent être vérifiés avant d’être communiqués ou utilisés pour une décision.",
      cards: [
        { title: "Assistant de support client", text: "Créez un assistant à partir de vos informations, ajoutez-le à votre site et consultez conversations, prospects et transferts à un humain." },
        { title: "Contenu marketing", text: "Préparez des publications, annonces, fiches produit et e-mails en français ou en anglais avec une voix de marque réutilisable." },
        { title: "Analyse des processus", text: "Cartographiez les tâches répétitives et identifiez où l’IA peut aider avec des règles, une relecture humaine et une escalade." },
      ],
      bullets: ["Ancrer les réponses dans les informations fournies", "Suivre la consommation selon les limites du compte", "Transférer les demandes qui nécessitent une personne"],
      cta: "Découvrir CYFER AI Assistant",
    },
    "solutions-automation": {
      eyebrow: "SOLUTIONS D’AUTOMATISATION",
      title: "Reliez les tâches du premier contact au suivi.",
      accent: "Rendez chaque étape visible.",
      intro: "CYFER Flow transforme les formulaires, webhooks et déclencheurs planifiés pris en charge en actions enregistrées. Booking et Business Desk organisent ensuite le travail client. Commencez simplement, vérifiez les exécutions et élargissez un processus fiable.",
      cards: [
        { title: "Relier les étapes", text: "Créez des flux avec les déclencheurs, conditions et actions disponibles, puis consultez l’historique et les erreurs." },
        { title: "Automatiser le suivi client", text: "Collectez les demandes de rendez-vous, envoyez des confirmations et organisez l’activité client." },
        { title: "Centraliser les dossiers métier", text: "Créez des devis et factures, suivez les paiements et consultez les recettes dans un espace prioritairement XAF." },
      ],
      bullets: ["Contrôler la charge grâce aux limites d’exécution", "Conserver une trace des résultats", "Vérifier les échecs avant toute nouvelle tentative"],
      cta: "Demander un audit gratuit",
    },
    products: {
      eyebrow: "LES OUTILS CYFER",
      title: "Cinq produits ciblés. Un compte CYFER.",
      accent: "Choisissez le besoin à traiter.",
      intro: "Chaque produit dispose de son espace et de sa fonction. Connectez-vous une seule fois, gérez les accès au même endroit et ajoutez un outil lorsqu’il correspond à vos opérations.",
      cta: "Créer votre compte CYFER",
    },
    pricing: {
      eyebrow: "TARIFS",
      title: "Commencez avec l’offre adaptée.",
      accent: "Évoluez selon vos usages.",
      intro: "Les prix de lancement affichés sont des tarifs mensuels XAF à partir de, par produit. L’accès et l’usage de l’IA sont limités selon l’offre. Les options trimestrielles et annuelles, ainsi que les tarifs en EUR ou USD, sont configurés séparément.",
      cards: [
        { title: "Starter", text: "Pour les indépendants et petites équipes qui ont besoin des fonctions essentielles et d’un quota mensuel défini." },
        { title: "Professional", text: "Pour les entreprises en croissance qui ont besoin de limites plus élevées, de projets actifs et d’utilisateurs supplémentaires." },
        { title: "Business", text: "Pour les équipes qui ont besoin de davantage d’utilisateurs, de rapports et d’un support prioritaire." },
      ],
      bullets: ["Pas de consommation IA illimitée", "Prix et limites gérés de façon centralisée", "Renouvellement et conditions visibles avant le paiement"],
      cta: "Créer un compte pour choisir une offre",
    },
    contact: {
      eyebrow: "CONTACTER CYFER",
      title: "Parlez-nous des défis de votre équipe.",
      accent: "Nous vous répondrons sur les prochaines étapes.",
      intro: "Décrivez le processus à améliorer et le meilleur moyen de vous joindre. Utilisez le formulaire pour poser une question, parler d’un produit ou demander un audit gratuit.",
      bullets: ["Pour une analyse plus rapide, décrivez une tâche répétitive", "Indiquez votre secteur et les outils concernés", "Une demande est enregistrée uniquement si le formulaire confirme son envoi"],
      cta: "Envoyer une demande",
    },
    consultation: {
      eyebrow: "PRENDRE RENDEZ-VOUS",
      title: "Commençons par un échange ciblé.",
      accent: "Demandez un horaire qui vous convient.",
      intro: "Présentez votre activité et vos disponibilités. Ce formulaire transmet une demande de consultation ; il ne réserve pas de créneau. CYFER vous recontactera pour confirmer l’horaire.",
      bullets: ["Discuter de vos processus et contraintes actuels", "Découvrir les produits ou services pertinents", "Définir une prochaine étape claire, sans engagement"],
      cta: "Demander une consultation",
    },
    audit: {
      eyebrow: "AUDIT GRATUIT D’AUTOMATISATION",
      title: "Repérez les tâches à simplifier.",
      accent: "Obtenez une carte des opportunités.",
      intro: "Décrivez une tâche répétitive, les personnes impliquées et les points de blocage. CYFER étudiera votre demande et reviendra vers vous avec des pistes concrètes. L’audit est un échange de découverte, pas une promesse d’économies précises.",
      bullets: ["Découverte rapide d’un processus métier", "Synthèse écrite de pistes d’amélioration", "Sans obligation d’achat"],
      cta: "Demander mon audit gratuit",
    },
    resources: {
      eyebrow: "RESSOURCES CYFER",
      title: "Un point de départ pour mieux travailler.",
      accent: "Des étapes claires avant le logiciel.",
      intro: "Ces notes pratiques vous aident à préparer une discussion sur l’automatisation. Elles donnent des repères généraux, pas un conseil adapté à votre entreprise.",
      cards: [
        { title: "Fiche d’audit d’automatisation", text: "Choisissez une tâche récurrente. Notez son déclencheur, son responsable, ses étapes, ses outils, le temps passé, les exceptions et le résultat attendu." },
        { title: "Préparer un projet IA", text: "Rassemblez les sources approuvées, repérez les données sensibles, définissez un point de relecture humaine et une mesure d’utilité." },
        { title: "Préparer un flux de rendez-vous", text: "Définissez les services, durées, horaires, délais, règles d’annulation, confirmations et responsable des exceptions." },
      ],
      bullets: ["Commencer par une tâche fréquente", "Documenter les exceptions avant d’automatiser", "Mesurer la qualité en plus du temps passé"],
      cta: "Faire examiner un processus gratuitement",
    },
    terms: {
      eyebrow: "CONDITIONS D’UTILISATION",
      title: "Conditions de service — projet de travail.",
      accent: "À revoir avec l’entreprise et un juriste.",
      intro: "Cette page est un projet de lancement pour décrire les conditions envisagées. Elle ne constitue pas un avis juridique ni un contrat approuvé. L’entité exploitante, son adresse, le droit applicable et les contacts d’assistance doivent être complétés et vérifiés avant toute vente.",
      cards: [
        { title: "Comptes et accès", text: "Les clients fournissent des informations exactes, protègent leurs identifiants et gèrent les accès de leur équipe. Le partage de compte ou l’accès aux données d’un autre client est interdit." },
        { title: "Offres et paiements", text: "Les fonctions, limites, devise, échéance, taxes et modalités de résiliation doivent être affichées avant paiement. L’accès n’est activé qu’après vérification serveur du paiement." },
        { title: "Utilisation des services", text: "Les clients doivent avoir le droit d’utiliser les contenus importés et ne pas utiliser le service à des fins illicites, trompeuses ou nuisibles. Les résultats d’IA doivent être vérifiés." },
        { title: "Disponibilité et tiers", text: "Les services peuvent dépendre de fournisseurs d’hébergement, d’IA et de paiement. Les conditions et limites importantes doivent figurer dans la version finale." },
        { title: "Résiliation et litiges", text: "Le contrat final doit préciser résiliation, remboursements éventuels, suspension, responsabilité, réclamations, règlement des litiges et droit applicable." },
      ],
      bullets: ["Projet : ne pas utiliser pour une acceptation contractuelle en production", "Ajouter l’entité juridique, son adresse et le contact support", "Faire vérifier les règles applicables aux consommateurs, paiements et données"],
      cta: "Poser une question sur ce projet",
    },
    privacy: {
      eyebrow: "POLITIQUE DE CONFIDENTIALITÉ",
      title: "Informations sur la vie privée — projet.",
      accent: "À compléter avant la mise en production.",
      intro: "Ce projet décrit les catégories de données que la plateforme CYFER est conçue pour traiter. Il ne constitue pas une déclaration de conformité juridique. L’entité exploitante, les sous-traitants, les durées de conservation, les lieux de transfert et le contact confidentialité doivent être confirmés avant lancement.",
      cards: [
        { title: "Informations fournies", text: "Coordonnées de compte, profil, dossiers métier, clients, rendez-vous, factures, flux, instructions d’assistant, documents importés et demandes d’assistance." },
        { title: "Données techniques et sécurité", text: "Événements d’usage, horodatages, événements d’authentification et journaux techniques nécessaires au service, à sa sécurité et au diagnostic." },
        { title: "Utilisation des informations", text: "Fournir les fonctions demandées, gérer comptes et paiements, répondre à l’assistance, protéger le service, mesurer l’usage et améliorer sa fiabilité." },
        { title: "Fournisseurs", text: "Les fournisseurs d’hébergement, base de données, stockage, e-mail, IA et paiement peuvent traiter les données nécessaires à une fonction. La politique finale doit nommer les prestataires activés et décrire les transferts pertinents." },
        { title: "Conservation et choix", text: "La politique finale doit indiquer les durées exactes, les moyens d’export ou de suppression et le contact pour les demandes relatives aux données." },
      ],
      bullets: ["N’importez que des données que vous avez le droit d’utiliser", "Vérifiez la configuration des fournisseurs d’IA et de paiement avant activation", "Publiez le contact, les durées et les prestataires réels avant lancement"],
      cta: "Poser une question sur la confidentialité",
    },
  },
};

export async function CorporatePageContent({ page, locale = "en" }: { page: CorporatePageKey; locale?: "en" | "fr" }) {
  const fr = locale === "fr";
  const text = copy[locale][page];
  const prices = page === "pricing" ? await getPublicMonthlyXafPrices() : null;
  const auditPage = page === "audit" || page === "contact" || page === "consultation";
  const ctaHref = page === "solutions-ai" ? (fr ? "/fr/assistant" : "/assistant")
    : page === "products" ? (fr ? "/fr/register" : "/register")
    : page === "pricing" ? (fr ? "/fr/register" : "/register")
    : auditPage ? "#request-form"
    : (fr ? "/fr/audit" : "/audit");
  return (
    <>
      <SiteHeader locale={locale} />
      <main className="corporate-page">
        <section className="corporate-hero shell">
          <p className="eyebrow"><span className="pulse-dot" />{text.eyebrow}</p>
          <h1>{text.title}<span>{text.accent}</span></h1>
          <p className="corporate-intro">{text.intro}</p>
          <div className="hero-actions">
            <Link className="button button-primary" href={ctaHref}>{text.cta}<ArrowRight size={16} /></Link>
            {page !== "terms" && page !== "privacy" && <Link className="button button-quiet" href={fr ? "/fr/products" : "/products"}>{fr ? "Voir les produits" : "Explore the products"}</Link>}
          </div>
        </section>
        {page === "products" && <section className="corporate-section shell">
          <div className="product-grid">{products.map(product => <Link className="product-card" href={fr ? `/fr/${product.slug}` : `/${product.slug}`} key={product.slug} style={{ "--card-accent": product.accent } as CSSProperties}>
            <div className="product-card-top"><span>{product.number} / CYFER</span><span>↗</span></div><span className="product-symbol">{product.number}</span><h3>{product.name}</h3><p>{product.tagline}</p><span className="product-card-link">{fr ? "Découvrir" : "Explore product"}<ArrowRight size={14} /></span>
          </Link>)}</div>
        </section>}
        {page === "pricing" && prices && <section className="corporate-section shell">
          <div className="pricing-grid">{[
            { name: "Starter", price: prices.starter, description: fr ? "Pour un indépendant ou une petite équipe." : "For an individual or small team.", points: fr ? ["1 utilisateur", "Fonctions essentielles", "Limites mensuelles"] : ["1 seat", "Core features", "Monthly usage limits"] },
            { name: "Professional", price: prices.professional, description: fr ? "Pour une entreprise en croissance." : "For a growing business.", points: fr ? ["Jusqu’à 3 utilisateurs", "Limites supérieures", "Plus de projets actifs"] : ["Up to 3 seats", "Higher usage limits", "More active projects"], featured: true },
            { name: "Business", price: prices.business, description: fr ? "Pour les équipes et opérations." : "For teams and operations.", points: fr ? ["Jusqu’à 10 utilisateurs", "Rapports avancés", "Support prioritaire"] : ["Up to 10 seats", "Advanced reports", "Priority support"] },
          ].map(plan => <article className={`price-card ${plan.featured ? "price-featured" : ""}`} key={plan.name}>
            {plan.featured && <span className="popular-tag">{fr ? "POPULAIRE" : "POPULAR"}</span>}<h2>{plan.name}</h2><p className="price-subtitle">{plan.description}</p><p className="price-amount"><span className="currency">XAF</span> {formatXafPrice(plan.price, locale)}<span className="price-period"> / {fr ? "produit / mois" : "product / month"}</span></p>
            <ul>{plan.points.map(point => <li key={point}><Check size={15} />{point}</li>)}</ul><Link className={`button ${plan.featured ? "button-primary" : "button-outline"}`} href={fr ? "/fr/register" : "/register"}>{fr ? "Choisir une offre" : "Choose a plan"}<ArrowRight size={15} /></Link>
          </article>)}</div>
          <p className="price-note">{fr ? "Tarifs mensuels indicatifs par produit. Vérifiez les prix finaux avant paiement." : "Indicative monthly pricing per product. Confirm the final price before checkout."}</p>
        </section>}
        {text.cards && page !== "pricing" && <section className="corporate-section shell"><div className="corporate-grid">{text.cards.map((card, index) => <article className="corporate-card" key={card.title}><span className="feature-number">0{index + 1}</span><h2>{card.title}</h2><p>{card.text}</p></article>)}</div></section>}
        {text.bullets && <section className="corporate-section shell corporate-checklist"><div><p className="eyebrow">{fr ? "À RETENIR" : "WHAT TO EXPECT"}</p><h2>{fr ? "Des étapes utiles, expliquées clairement." : "Useful steps, clearly explained."}</h2></div><ul>{text.bullets.map(item => <li key={item}><span><Check size={16} /></span>{item}</li>)}</ul></section>}
        {auditPage && <section className="audit-band" id="request-form"><div className="shell audit-layout"><div className="audit-copy"><p className="eyebrow">{text.eyebrow}</p><h2>{page === "consultation" ? (fr ? "Demandez un créneau." : "Request a time.") : page === "contact" ? (fr ? "Comment pouvons-nous vous aider ?" : "How can we help?") : (fr ? "Votre demande commence ici." : "Start your request here.")}</h2><p>{fr ? "Les détails soumis sont utilisés pour répondre à votre demande. Nous confirmerons la suite par e-mail ou téléphone." : "Details are used to respond to your request. We will confirm next steps by email or phone."}</p></div><div className="audit-panel"><AuditForm locale={locale} /></div></div></section>}
        <section className="corporate-cta shell"><div><p className="eyebrow">{fr ? "CYFER — VOTRE ARME SECRÈTE TECHNOLOGIQUE" : "CYFER — YOUR TECHNOLOGICAL SECRET WEAPON"}</p><h2>{fr ? "Un processus à améliorer ?" : "Have a process to improve?"}</h2></div><Link className="button button-primary" href={fr ? "/fr/audit" : "/audit"}>{fr ? "Demander un audit gratuit" : "Get a free audit"}<ArrowRight size={16} /></Link></section>
      </main>
      <footer className="site-footer"><div className="shell corporate-footer">
        <div><Link className="corporate-footer-brand" href={fr ? "/fr" : "/"}>CYFER</Link><p>{fr ? "Cyber Future Excellence & Reliability" : "Cyber Future Excellence & Reliability"}</p></div>
        <nav aria-label={fr ? "Liens du pied de page" : "Footer links"}>
          <Link href={fr ? "/fr/about" : "/about"}>{fr ? "À propos" : "About"}</Link><Link href={fr ? "/fr/solutions/ai" : "/solutions/ai"}>{fr ? "Solutions IA" : "AI solutions"}</Link><Link href={fr ? "/fr/solutions/automation" : "/solutions/automation"}>{fr ? "Automatisation" : "Automation"}</Link><Link href={fr ? "/fr/products" : "/products"}>{fr ? "Produits" : "Products"}</Link><Link href={fr ? "/fr/pricing" : "/pricing"}>{fr ? "Tarifs" : "Pricing"}</Link><Link href={fr ? "/fr/consultation" : "/consultation"}>{fr ? "Consultation" : "Consultation"}</Link><Link href={fr ? "/fr/resources" : "/resources"}>{fr ? "Ressources" : "Resources"}</Link><Link href={fr ? "/fr/terms" : "/terms"}>{fr ? "Conditions" : "Terms"}</Link><Link href={fr ? "/fr/privacy" : "/privacy"}>{fr ? "Confidentialité" : "Privacy"}</Link>
        </nav>
        <span>© 2026 CYFER</span>
      </div></footer>
    </>
  );
}
