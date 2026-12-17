import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Bot, CalendarDays, Check, Cpu, FileText, GitBranch, Sparkles, Workflow } from "lucide-react";
import { AuditForm } from "@/components/audit-form";
import { SiteHeader } from "@/components/site-header";
import { products } from "@/lib/products";
import { formatXafPrice, getPublicMonthlyXafPrices } from "@/lib/public-pricing";

export async function HomePage({ locale = "en" }: { locale?: "en" | "fr" }) {
  const fr = locale === "fr";
  const t = (en: string, french: string) => fr ? french : en;
  const prices = await getPublicMonthlyXafPrices();
  const features = [
    { icon: Bot, title: t("AI that works with your knowledge", "Une IA qui connaît votre activité"), text: t("Give teams and customers practical answers grounded in your own business information.", "Apportez à vos équipes et à vos clients des réponses utiles, basées sur vos informations.") },
    { icon: Workflow, title: t("Automation your team can trust", "Des automatisations fiables"), text: t("Connect the repetitive steps around forms, bookings and customer follow-up.", "Reliez les tâches répétitives autour des formulaires, rendez-vous et suivis clients.") },
    { icon: Cpu, title: t("One workspace for daily operations", "Un espace pour vos opérations"), text: t("Manage conversations, appointments, invoices and marketing from a shared account.", "Gérez conversations, rendez-vous, factures et marketing dans un compte partagé.") },
  ];

  return (
    <>
      <SiteHeader locale={locale} />
      <main>
        <section className="hero shell">
          <div className="hero-copy">
            <p className="eyebrow"><span className="pulse-dot" />{t("BUILT FOR BUSINESS IN MOTION", "PENSÉ POUR LES ENTREPRISES EN MOUVEMENT")}</p>
            <h1>{t("Turn repeat work into", "Transformez les tâches répétitives en")} <span>{t("real momentum.", "vrai progrès.")}</span></h1>
            <p className="hero-lede">{t("CYFER brings practical AI, automation and business tools together so your people can spend more time on work that moves the business forward.", "CYFER réunit IA, automatisation et outils métier pour libérer du temps et faire avancer votre activité.")}</p>
            <div className="hero-actions">
              <a className="button button-primary" href="#contact">{t("Get your free automation audit", "Obtenir votre audit d’automatisation gratuit")}<ArrowRight size={17} /></a>
              <a className="button button-quiet" href="#products">{t("Explore the products", "Découvrir les produits")}<ArrowDown size={16} /></a>
            </div>
            <div className="hero-proof"><span><Check size={14} />{t("Cameroon-first", "Pensé au Cameroun")}</span><span><Check size={14} />XAF · EUR · USD</span><span><Check size={14} />EN · FR</span></div>
          </div>
          <div className="hero-art" aria-label={t("CYFER product workspace preview", "Aperçu de l’espace CYFER")}>
            <div className="orbit orbit-one" /><div className="orbit orbit-two" />
            <div className="hero-core"><span className="core-glow" /><Image src="/brand/cyfer-logo-original.png" alt="CYFER — Your Technological Secret Weapon" width={1536} height={1024} priority className="hero-brand-image" /><span className="core-label">CYFER / SYSTEMS</span></div>
            <div className="float-card float-card-top"><span className="float-icon cyan"><Sparkles size={16} /></span><span><b>{t("AI, with context", "IA contextualisée")}</b><small>{t("Your knowledge, ready", "Vos connaissances, prêtes")}</small></span><span className="live-dot" /></div>
            <div className="float-card float-card-right"><span className="float-icon violet"><GitBranch size={16} /></span><span><b>{t("Workflow complete", "Flux terminé")}</b><small>{t("Form → follow-up", "Formulaire → suivi")}</small></span><span className="mini-check">✓</span></div>
            <div className="float-card float-card-bottom"><span className="float-icon green"><CalendarDays size={16} /></span><span><b>{t("Booking confirmed", "Rendez-vous confirmé")}</b><small>{t("A free moment for your team", "Du temps libéré pour l’équipe")}</small></span></div>
            <div className="art-grid" />
          </div>
          <a className="scroll-cue" href="#solutions"><span />{t("SCROLL TO EXPLORE", "DÉFILER POUR EXPLORER")}</a>
        </section>

        <section className="section shell" id="solutions">
          <div className="section-heading"><div><p className="eyebrow">{t("A STRONGER WAY TO WORK", "UNE MEILLEURE FAÇON DE TRAVAILLER")}</p><h2>{t("Less admin. More forward.", "Moins d’administratif. Plus d’élan.")}</h2></div><p>{t("From the first customer question to the final invoice, CYFER helps make everyday operations simpler.", "De la première question client à la dernière facture, CYFER simplifie les opérations du quotidien.")}</p></div>
          <div className="feature-grid">{features.map(({ icon: Icon, title, text }, index) => <article className="feature-card" key={title}><span className="feature-number">0{index + 1}</span><span className="feature-icon"><Icon size={20} /></span><h3>{title}</h3><p>{text}</p><span className="feature-line" /></article>)}</div>
        </section>

        <section className="products-band" id="products">
          <div className="shell section">
            <div className="section-heading"><div><p className="eyebrow">{t("THE CYFER TOOLKIT", "L’ÉCOSYSTÈME CYFER")}</p><h2>{t("Five tools. One calmer workday.", "Cinq outils. Des journées plus simples.")}</h2></div><Link className="text-link" href="#pricing">{t("See pricing", "Voir les tarifs")}<ArrowUpRight size={16} /></Link></div>
            <div className="product-grid">{products.map(product => <Link className="product-card" href={fr ? `/fr/${product.slug}` : `/${product.slug}`} key={product.slug} style={{ "--card-accent": product.accent } as CSSProperties}>
              <div className="product-card-top"><span className="product-number">{product.number} / CYFER</span><span className="product-open"><ArrowUpRight size={17} /></span></div>
              <span className="product-symbol">{product.slug === "assistant" ? <Bot /> : product.slug === "flow" ? <Workflow /> : product.slug === "booking" ? <CalendarDays /> : product.slug === "business-desk" ? <FileText /> : <Sparkles />}</span>
              <h3>{product.name}</h3><p>{product.tagline}</p><span className="product-card-link">{t("Explore product", "Découvrir")}<ArrowRight size={14} /></span>
            </Link>)}</div>
          </div>
        </section>

        <section className="section shell pricing-section" id="pricing">
          <div className="section-heading"><div><p className="eyebrow">{t("CLEAR PLANS, PRACTICAL LIMITS", "DES OFFRES CLAIRES ET ADAPTÉES")}</p><h2>{t("Start with what you need.", "Commencez avec l’essentiel.")}</h2></div><p>{t("Choose a product and a plan. Currency and usage limits are managed centrally; no surprise unlimited AI bills.", "Choisissez un produit et une offre. Les devises et limites d’usage sont gérées clairement, sans consommation IA illimitée.")}</p></div>
          <div className="pricing-grid">
            {[
              { name: "Starter", price: formatXafPrice(prices.starter, locale), subtitle: t("For an individual or small team", "Pour un indépendant ou une petite équipe"), points: [t("1 seat", "1 utilisateur"), t("Core product features", "Fonctions essentielles"), t("Monthly usage limits", "Limites mensuelles d’usage")] },
              { name: "Professional", price: formatXafPrice(prices.professional, locale), subtitle: t("For a growing business", "Pour une entreprise en croissance"), points: [t("Up to 3 seats", "Jusqu’à 3 utilisateurs"), t("Higher usage limits", "Limites d’usage supérieures"), t("More active projects", "Plus de projets actifs")], featured: true },
              { name: "Business", price: formatXafPrice(prices.business, locale), subtitle: t("For teams and operations", "Pour les équipes et opérations"), points: [t("Up to 10 seats", "Jusqu’à 10 utilisateurs"), t("Advanced reporting", "Rapports avancés"), t("Priority support", "Support prioritaire")] },
            ].map(plan => <article className={`price-card ${plan.featured ? "price-featured" : ""}`} key={plan.name}>
              {plan.featured && <span className="popular-tag">{t("POPULAR", "POPULAIRE")}</span>}<h3>{plan.name}</h3><p className="price-subtitle">{plan.subtitle}</p>
              <p className="price-amount"><span className="currency">XAF</span> <span className="price-from">{t("from", "à partir de")} </span>{plan.price}<span className="price-period"> / {t("product / month", "produit / mois")}</span></p>
              <ul>{plan.points.map(point => <li key={point}><Check size={15} />{point}</li>)}</ul>
              <Link className={`button ${plan.featured ? "button-primary" : "button-outline"}`} href="/register">{t("Choose a plan", "Choisir une offre")}<ArrowRight size={15} /></Link>
            </article>)}
          </div>
          <p className="price-note">{t("Indicative launch pricing per product. Quarterly and annual plans available. EUR and USD prices are configured separately.", "Tarifs de lancement indicatifs par produit. Offres trimestrielles et annuelles disponibles. Les prix EUR et USD sont configurés séparément.")}</p>
        </section>

        <section className="audit-band" id="contact"><div className="shell audit-layout">
          <div className="audit-copy"><p className="eyebrow">{t("YOUR FIRST STEP", "VOTRE PREMIÈRE ÉTAPE")}</p><h2>{t("Get your free business automation audit.", "Obtenez votre audit gratuit d’automatisation.")}</h2><p>{t("Tell us what slows your team down. We’ll review the process and send back a practical opportunity map—no obligation.", "Expliquez-nous ce qui ralentit votre équipe. Nous analyserons le processus et vous proposerons des pistes concrètes, sans engagement.")}</p><div className="audit-points"><span><Check size={15} />{t("A short conversation", "Un échange rapide")}</span><span><Check size={15} />{t("A useful written summary", "Une synthèse écrite utile")}</span><span><Check size={15} />{t("No purchase required", "Aucun achat requis")}</span></div></div>
          <div className="audit-panel"><AuditForm locale={locale} /></div>
        </div></section>
      </main>
      <footer className="site-footer"><div className="shell corporate-footer"><div><Link className="corporate-footer-brand" href={fr ? "/fr" : "/"}>CYFER</Link><p>Cyber Future Excellence &amp; Reliability</p></div><nav aria-label={t("Footer links", "Liens du pied de page")}><Link href={fr ? "/fr/about" : "/about"}>{t("About", "À propos")}</Link><Link href={fr ? "/fr/solutions/ai" : "/solutions/ai"}>{t("AI solutions", "Solutions IA")}</Link><Link href={fr ? "/fr/solutions/automation" : "/solutions/automation"}>{t("Automation", "Automatisation")}</Link><Link href={fr ? "/fr/products" : "/products"}>{t("Products", "Produits")}</Link><Link href={fr ? "/fr/pricing" : "/pricing"}>{t("Pricing", "Tarifs")}</Link><Link href={fr ? "/fr/consultation" : "/consultation"}>{t("Consultation", "Consultation")}</Link><Link href={fr ? "/fr/resources" : "/resources"}>{t("Resources", "Ressources")}</Link><Link href={fr ? "/fr/terms" : "/terms"}>{t("Terms", "Conditions")}</Link><Link href={fr ? "/fr/privacy" : "/privacy"}>{t("Privacy", "Confidentialité")}</Link></nav><span>© 2026 CYFER</span></div></footer>
    </>
  );
}
