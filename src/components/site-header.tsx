import Image from "next/image";
import Link from "next/link";

export function SiteHeader({ locale = "en" }: { locale?: "en" | "fr" }) {
  const fr = locale === "fr";
  return (
    <header className="site-header">
      <div className="shell header-inner">
        <Link className="brand" href={fr ? "/fr" : "/"} aria-label="CYFER home">
          <span className="brand-logo-frame">
            <Image src="/brand/cyfer-logo-original.png" alt="CYFER — Your Technological Secret Weapon" width={1536} height={1024} priority className="brand-logo" />
          </span>
        </Link>
        <nav className="main-nav" aria-label={fr ? "Navigation principale" : "Main navigation"}>
          <Link href={fr ? "/fr/solutions/ai" : "/solutions/ai"}>{fr ? "Solutions" : "Solutions"}</Link>
          <Link href={fr ? "/fr/products" : "/products"}>{fr ? "Produits" : "Products"}</Link>
          <Link href={fr ? "/fr/pricing" : "/pricing"}>{fr ? "Tarifs" : "Pricing"}</Link>
          <Link href={fr ? "/fr/contact" : "/contact"}>{fr ? "Contact" : "Contact"}</Link>
        </nav>
        <div className="header-actions">
          <Link className="language-link" href={fr ? "/" : "/fr"} aria-label={fr ? "Switch to English" : "Passer en français"}>{fr ? "EN" : "FR"}</Link>
          <Link className="button button-small button-outline" href={fr ? "/fr/login" : "/login"}>{fr ? "Connexion" : "Log in"}</Link>
          <Link className="button button-small button-primary" href={fr ? "/fr/register" : "/register"}>{fr ? "Commencer" : "Get started"}</Link>
        </div>
      </div>
    </header>
  );
}
