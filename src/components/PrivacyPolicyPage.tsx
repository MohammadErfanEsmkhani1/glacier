import type { ReactNode } from 'react'
import LegalPageLayout from './LegalPageLayout'
import { translate } from '../lib/i18n'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 dir="auto" className="font-serif text-2xl text-[var(--text)]">{translate(title)}</h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-[var(--muted)]">{children}</div>
    </section>
  )
}

const contactNotice = (
  <>
    <p className="font-semibold text-amber-200">{translate("Operator details still need to be added.")}</p>
    <p className="mt-2">{translate("Before this notice is relied on as Glacier’s complete privacy notice, the operator must publish their full legal name, a postal address, and a monitored privacy contact email. These details were not available during implementation, so no identity or contact information has been invented.")}</p>
  </>
)

export default function PrivacyPolicyPage() {
  return (
    <LegalPageLayout
      eyebrow="Glacier · Privacy"
      title="Privacy Policy"
      summary="This page explains what information Glacier handles when you browse the catalogue, create an account, save titles, or use the recently watched feature. It describes the current implementation, not features that may be added later."
      notice={contactNotice}
    >
      <Section title="1. Who is responsible for your information?">
        <p>The person or organisation operating Glacier is the data controller for personal information processed to run this website. The operator’s legal name, postal address, and privacy contact details must be completed in the notice above before public launch. Supabase, Vercel, Cloudflare, Google, and ImageKit provide supporting services; their roles depend on the service and the processing they perform.</p>
        <p>This policy applies to the Glacier website and its account, catalogue, favourites, and recently watched features. It does not replace the privacy notices of external services or websites that you choose to visit.</p>
      </Section>

      <Section title="2. Information Glacier handles">
        <p><strong className="text-[var(--text)]">Account and sign-in information.</strong> When you register or sign in, you provide an email address and password. Supabase Auth handles authentication and the account identifier used by Glacier. The application sends your credentials to Supabase Auth; it does not place your password in Glacier’s catalogue, favourites, or viewing-history tables.</p>
        <p><strong className="text-[var(--text)]">Favourites and recently watched titles.</strong> If you are signed in, Glacier stores the identifiers of titles you save and the title pages you open. The database records your account identifier, title identifier, and relevant timestamps. This information powers your personal library and recently watched shelf.</p>
        <p><strong className="text-[var(--text)]">Email verification and sign-up security.</strong> During registration, the email-verification handoff temporarily uses your email address, a handoff identifier, a hashed one-time secret, and confirmation-session tokens. Handoff records expire after 30 minutes and are removed when the handoff is acknowledged or during a later sign-up cleanup. The sign-up rate limiter also converts the connecting IP address into a SHA-256 hash and stores that hash to limit repeated registration attempts.</p>
        <p><strong className="text-[var(--text)]">Technical information.</strong> Hosting and service providers may process network information such as IP address, browser and device details, request timestamps, requested pages or assets, and diagnostic logs when they deliver the website or protect it against abuse.</p>
      </Section>

      <Section title="3. Browser storage">
        <p>Glacier uses browser local storage for necessary site functions and convenience. Depending on your use, this can include your Supabase sign-in session, display mode, colour palette, a catalogue cache, and cached identifiers for your favourites and recently watched titles. Temporary email-verification handoff details are also held in local storage while registration is being completed.</p>
        <p>Local storage is held by your browser on your device; it is different from a traditional HTTP cookie. Signing out clears the temporary verification handoff details and ends your active Supabase session. Some display preferences and cached catalogue or library identifiers may remain until you clear your browser storage.</p>
        <p>The current application code does not include a dedicated advertising pixel or analytics product. This does not mean that infrastructure providers never create technical logs or use their own necessary security technologies.</p>
      </Section>

      <Section title="4. Why information is used">
        <p>Glacier uses information to create and manage accounts, authenticate users, send and verify registration emails, save favourites, show recently watched titles, remember basic display preferences, operate the catalogue, and protect registration from automated abuse.</p>
        <p>Where the GDPR applies, the operator may rely on the need to provide the account features you request (Article 6(1)(b)), legitimate interests in securing and maintaining the service (Article 6(1)(f)), and legal obligations where applicable (Article 6(1)(c)). The operator must confirm the legal basis for each processing activity and document any legitimate-interest assessment before treating this page as final legal advice.</p>
      </Section>

      <Section title="5. Services that help operate Glacier">
        <ul className="list-disc space-y-2 pl-5">
          <li><strong className="text-[var(--text)]">Supabase:</strong> authentication, the catalogue database, account favourites and viewing history, and the email-verification handoff. See the <a className="text-[var(--accent)] underline underline-offset-4" href="https://supabase.com/privacy" target="_blank" rel="noreferrer">Supabase Privacy Policy</a> and <a className="text-[var(--accent)] underline underline-offset-4" href="https://supabase.com/legal" target="_blank" rel="noreferrer">Supabase Legal Hub</a>.</li>
          <li><strong className="text-[var(--text)]">Vercel:</strong> website hosting and delivery. Vercel’s infrastructure may process visitor IP addresses, device and browser details, request information, and service logs. See the <a className="text-[var(--accent)] underline underline-offset-4" href="https://vercel.com/legal/privacy-notice" target="_blank" rel="noreferrer">Vercel Privacy Notice</a>.</li>
          <li><strong className="text-[var(--text)]">Cloudflare Turnstile:</strong> used on sign-in or registration only when the deployment has its Turnstile site key configured. It evaluates technical signals to help distinguish people from automated traffic. See the <a className="text-[var(--accent)] underline underline-offset-4" href="https://developers.cloudflare.com/turnstile/reference/turnstile-privacy-addendum/" target="_blank" rel="noreferrer">Turnstile Privacy Addendum</a>.</li>
          <li><strong className="text-[var(--text)]">Google Fonts:</strong> Glacier loads its typefaces from Google’s font servers. Your browser therefore makes requests to Google that include technical connection information such as your IP address. Google says the Fonts API is designed not to create profiles of end users or use the Fonts API data for advertising. See <a className="text-[var(--accent)] underline underline-offset-4" href="https://fonts.googleblog.com/2022/11/your-privacy-and-google-fonts.html" target="_blank" rel="noreferrer">Google’s explanation of privacy and Google Fonts</a> and the <a className="text-[var(--accent)] underline underline-offset-4" href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>.</li>
          <li><strong className="text-[var(--text)]">ImageKit:</strong> some catalogue poster images are delivered or resized through ImageKit. When your browser requests those images, ImageKit receives the technical information normally sent with that request. See the <a className="text-[var(--accent)] underline underline-offset-4" href="https://imagekit.io/privacy-policy-new/" target="_blank" rel="noreferrer">ImageKit Privacy Policy</a>.</li>
        </ul>
        <p>Some catalogue images or title download links may point to other websites or file hosts. If you open one of those links, the destination provider receives your request and handles it under its own terms and privacy notice. Glacier does not control those external services.</p>
      </Section>

      <Section title="6. International processing">
        <p>These service providers operate infrastructure in more than one country. Depending on provider configuration, routing, and the relevant service plan, information may be processed outside your country or the European Economic Area. The operator must verify the project’s actual hosting region and the applicable data-processing agreements and transfer safeguards. Provider information is available in the links above; Supabase also publishes its <a className="text-[var(--accent)] underline underline-offset-4" href="https://supabase.com/legal" target="_blank" rel="noreferrer">data-protection documents and subprocessor information</a>.</p>
      </Section>

      <Section title="7. How long information is kept">
        <p>Account information is kept while the account remains active and for any additional period required to resolve security, legal, or operational matters. Favourites and recently watched records are associated with the account and are designed to be removed when the underlying authentication account is deleted. Glacier currently has no self-service account-deletion button; a deletion request must be handled by the site operator once the privacy contact details above have been published.</p>
        <p>Email-verification handoff records are designed to expire after 30 minutes and are removed when completed or when a later registration request performs expired-record cleanup. The IP-hash rate-limit table currently has a 10-minute rate-limit window but no separate automatic data-retention cleanup period in the application migration. The operator must set and verify an appropriate deletion schedule for those hashes.</p>
        <p>Browser caches remain until they are overwritten or cleared from your device. Hosting and service-provider logs are retained according to the relevant provider settings, contracts, and policies; Glacier does not control every provider’s log-retention period.</p>
      </Section>

      <Section title="8. Your privacy rights">
        <p>Where the GDPR or similar privacy law applies, you may have the right to request access to your personal information, correct inaccurate information, request deletion, restrict certain processing, object to processing, and receive certain information in a portable format. Where processing relies on consent, you may withdraw that consent without affecting processing that took place before withdrawal. You may also complain to the competent data-protection authority.</p>
        <p>To exercise these rights, contact the data controller using the privacy contact information that must be added to the operator notice at the top of this page. The operator may need to verify your identity before responding. Some rights are subject to legal conditions and exceptions.</p>
        <p>For an overview of individual rights, see the <a className="text-[var(--accent)] underline underline-offset-4" href="https://commission.europa.eu/law/law-topic/data-protection/information-individuals_en" target="_blank" rel="noreferrer">European Commission’s information for individuals</a>.</p>
      </Section>

      <Section title="9. Security and account access">
        <p>Glacier uses account-based access controls for personal favourites and viewing-history records. The database policies are designed to let each signed-in user read and change only their own records. No website or online storage system can be guaranteed to be completely secure, and you should use a unique password and keep access to your email account secure.</p>
      </Section>

      <Section title="10. Changes to this policy">
        <p>This policy may be updated when Glacier’s features, providers, or legal obligations change. The latest version and its update date will be published on this page. If a change requires additional notice or consent under applicable law, the operator must provide it separately.</p>
      </Section>
    </LegalPageLayout>
  )
}
