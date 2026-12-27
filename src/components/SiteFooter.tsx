import { getBrandIconGlyph, useSiteBranding } from '../lib/siteStorage'
import { localizePath, translate } from '../lib/i18n'

export default function SiteFooter() {
  const branding = useSiteBranding()
  return (
    <footer className="site-footer border-t border-[var(--line)] px-6 py-10 md:px-10">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-6 md:flex-row">
        <a href={localizePath("/")} className="flex items-center gap-2.5"><span className="text-lg">{getBrandIconGlyph(branding.icon)}</span><span className="pl-[0.28em] font-sans text-xs font-medium uppercase tracking-[0.28em]">{branding.name}</span></a>
        <nav aria-label="Footer" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3 md:gap-x-8">
          <a href={localizePath("/privacy-policy")} className="footer-link">{translate("Privacy Policy")}</a><a href={localizePath("/terms-of-service")} className="footer-link">{translate("Terms of Service")}</a><a href={localizePath("/")} className="footer-link">{translate("Back to Top")}</a><a href={localizePath("/about")} className="footer-link">{translate("About")}</a>
        </nav>
        <p className="footer-copyright font-sans text-[10.5px] uppercase tracking-[0.16em]">© {new Date().getFullYear()} {branding.name}</p>
      </div>
    </footer>
  )
}
