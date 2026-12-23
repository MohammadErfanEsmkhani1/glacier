import type { ReactNode } from 'react'
import LegalPageLayout from './LegalPageLayout'
import { localizePath, translate } from '../lib/i18n'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 dir="auto" className="font-serif text-2xl text-[var(--text)]">{translate(title)}</h2>
      <div className="mt-3 space-y-3 text-sm leading-7 text-[var(--muted)]">{children}</div>
    </section>
  )
}

const operatorNotice = (
  <>
    <p className="font-semibold text-amber-200">{translate("Operator details still need to be added.")}</p>
    <p className="mt-2">{translate("The person or organisation responsible for Glacier must publish their full legal name and contact details before relying on these terms as a formal agreement. Those details were not supplied, so none have been guessed.")}</p>
  </>
)

export default function TermsOfServicePage() {
  return (
    <LegalPageLayout
      eyebrow="Glacier · Terms"
      title="Terms of Service"
      summary="These terms explain the basic rules for using Glacier’s movie and series catalogue, account features, favourites, recently watched list, and links to external resources."
      notice={operatorNotice}
    >
      <Section title="1. About Glacier">
        <p>Glacier is a movie and series discovery website. It provides catalogue information, title pages, recommendations, optional accounts, favourites, and a recently watched list. Some title pages may also display links to external websites or file hosts.</p>
        <p>Glacier is provided by the person or organisation operating the website. Their legal identity and contact information must be published in the operator notice above. These terms should be read together with the <a href={localizePath("/privacy-policy")} className="text-[var(--accent)] underline underline-offset-4">Privacy Policy</a>, which explains how personal information is handled.</p>
      </Section>

      <Section title="2. Using the website">
        <p>You may browse the public catalogue without creating an account. An account is needed for features such as saving favourites and keeping a recently watched list. You agree to use the website lawfully and not to interfere with its operation or other visitors’ use of it.</p>
        <p>If you are under the age at which you can independently agree to online terms where you live, use account features with the involvement or permission of a parent or legal guardian, as required by local law.</p>
      </Section>

      <Section title="3. Accounts and security">
        <p>When creating an account, provide an email address that you control and complete the email-verification process. Keep your password confidential and do not attempt to access another person’s account. You are responsible for activity carried out through your account to the extent permitted by applicable law.</p>
        <p>If you believe someone else has accessed your account, stop using the affected session and contact the site operator through the contact details that must be published in the operator notice. Glacier currently does not provide a self-service account-deletion control; deletion requests must be handled by the operator.</p>
      </Section>

      <Section title="4. Acceptable use">
        <p>You must not use Glacier to break the law, violate another person’s rights, distribute malicious code, send spam, probe or disrupt the website, bypass security controls, access restricted systems or data without permission, or use automated requests in a way that harms the service.</p>
        <p>You must not copy, republish, sell, or exploit Glacier’s original design, software, branding, or text except where the law allows or the relevant rights holder has authorised it. You must respect the rights of other people and organisations in films, series, posters, logos, and other third-party materials.</p>
      </Section>

      <Section title="5. Catalogue information and external links">
        <p>Catalogue descriptions, release details, genres, artwork, and availability information are provided for discovery and general information. They may be incomplete, changed, unavailable, or inaccurate. Glacier does not promise that every title, image, or external resource will always remain available.</p>
        <p>Some links may lead to services or file hosts that Glacier does not operate. Those external services have their own terms, privacy practices, security measures, and content. Glacier does not control or guarantee them. Opening an external link is your choice; check the destination and make sure your use of it is lawful where you live.</p>
        <p>Third-party names, trademarks, artwork, and other materials remain the property of their respective rights holders. Their appearance in the catalogue does not mean that those rights holders sponsor or endorse Glacier.</p>
      </Section>

      <Section title="6. Changes and availability">
        <p>Glacier may update the catalogue, correct information, change features, or temporarily suspend parts of the website for maintenance, security, or operational reasons. The operator will take reasonable steps to keep the service useful, but uninterrupted availability cannot be promised.</p>
      </Section>

      <Section title="7. Disclaimers">
        <p>Glacier is provided as a discovery and information service. To the extent permitted by applicable law, the operator does not guarantee that the website will be uninterrupted, error-free, or that catalogue information or external links will always be current or available.</p>
        <p>Nothing in these terms removes consumer rights, statutory guarantees, or other protections that cannot legally be excluded or limited. Any disclaimer or limitation applies only to the extent allowed by the law that applies to you.</p>
      </Section>

      <Section title="8. Responsibility and liability">
        <p>You are responsible for using the website in a lawful and considerate way. The operator remains responsible for obligations that applicable law does not allow them to exclude. Nothing in these terms limits liability where a limitation is prohibited by law, including liability that cannot be excluded for intentional wrongdoing, gross negligence, or personal injury.</p>
        <p>Where a legal limitation is permitted, it must be interpreted narrowly and must not remove mandatory consumer protections.</p>
      </Section>

      <Section title="9. Suspension or termination">
        <p>The operator may restrict or suspend access where reasonably necessary to protect the website, users, or third parties, or where these terms are seriously or repeatedly breached. Where appropriate and legally permitted, the operator will explain the reason. You may stop using Glacier at any time and may request account deletion through the operator once contact details are published.</p>
      </Section>

      <Section title="10. Changes to these terms">
        <p>Updated terms will be published on this page with a revised update date. If a change materially affects account holders or requires renewed agreement under applicable law, the operator must provide notice and obtain any required acceptance rather than relying only on the publication of a new page.</p>
        <p>This version is published as the website’s current terms text. Glacier’s registration form does not currently include a separate checkbox or recorded click-to-accept step for these terms.</p>
      </Section>

      <Section title="11. Applicable law and contact">
        <p>Mandatory consumer protections and rules that apply in your country continue to apply. No choice-of-law or court-jurisdiction clause is added here because the operator’s legal location has not been supplied. That information should be reviewed and completed before these terms are relied on as a formal agreement.</p>
        <p>Questions about these terms should be directed to the website operator using the legal contact information that must be added to the operator notice at the top of this page.</p>
      </Section>
    </LegalPageLayout>
  )
}
