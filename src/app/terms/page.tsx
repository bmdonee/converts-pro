import type {Metadata} from 'next';
import Link from 'next/link';
import {AlertCircle, CheckCircle2, Scale, ShieldCheck} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {DEFAULT_LIMITS} from '@/config/limits';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

export const metadata: Metadata = {
  title: `Terms of Service — Fair-Use Limits, Ownership & Disclaimers | ${BRAND_CONFIG.name}`,
  description: `Official Terms of Service for ${BRAND_CONFIG.name}. Review user content ownership, fair-use limits, 1-hour transient storage rules, and tool-specific technical disclaimers.`,
  alternates: {canonical: '/terms'},
};

export default function TermsPage() {
  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'Terms of Service', href: '/terms'},
  ];

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs items={breadcrumbs} />

      <div className="mt-3 max-w-4xl space-y-6">
        <header className="border-b border-rule pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tag font-semibold">Service Agreement</span>
            <span className="mono text-xs text-muted">Last Updated: December 6, 2026</span>
          </div>
          <h1 className="mt-2.5 text-[length:var(--text-display-s)] text-ink">
            Terms of Service
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-2">
            These Terms of Service (&ldquo;Terms&rdquo;) govern your access to and use of <strong>{BRAND_CONFIG.name}</strong> (&ldquo;the Service&rdquo;), including all image, PDF, Office document, data table, archive, ebook, OCR, Multi-Step Recipe, and temporary sharing utilities. By uploading or processing a file through {BRAND_CONFIG.name}, you agree to these Terms.
          </p>
        </header>

        {/* Quick Summary Strip */}
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="cut p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <CheckCircle2 className="h-4 w-4 text-success" aria-hidden="true" />
              <span>You Own Your Files</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
              We claim zero ownership over your source files or converted outputs. You grant us only a transient license to execute your requested task.
            </p>
          </div>
          <div className="cut p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <AlertCircle className="h-4 w-4 text-warning" aria-hidden="true" />
              <span>Transient 1-Hour Utility</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
              All cloud files self-destruct within {BRAND_CONFIG.retentionHours} hour. Always download your results promptly and keep your own backups.
            </p>
          </div>
          <div className="cut p-4">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Scale className="h-4 w-4 text-accent-deep" aria-hidden="true" />
              <span>Fair Quotas &amp; Refund Ledger</span>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-2">
              Quota is charged only when a task succeeds and passes output verification. Platform or engine failures are automatically refunded.
            </p>
          </div>
        </div>

        {/* Main Terms Content */}
        <div className="cut space-y-6 p-6 sm:p-8 text-sm leading-relaxed text-ink-2">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-ink">
              1. Service Scope, Accounts &amp; Eligibility
            </h2>
            <p>
              {BRAND_CONFIG.name} provides an online file conversion, compression, and extraction workspace accessible to both anonymous guests and registered account holders:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                <strong className="text-ink">Guest &amp; Registered Access:</strong> Guest users may process files subject to guest daily quotas ({DEFAULT_LIMITS.guestDailyJobsLimit} tasks/day default). Users who register an account and verify their email via our 6-digit OTP code (or sign in via Google OAuth) receive registered tier limits ({DEFAULT_LIMITS.registeredFreeDailyJobsLimit} tasks/day on the Free plan) and access to saved presets and favorite tools.
              </li>
              <li>
                <strong className="text-ink">Account Security:</strong> You are responsible for maintaining the confidentiality of your account password and any temporary share links (<code className="mono text-xs">/share/[token]</code>) you generate.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              2. User Content Ownership &amp; Authorized Use Warranty
            </h2>
            <p>
              You retain 100% of all intellectual property rights and ownership in the files you select, paste, or upload, as well as the output files generated for you. By submitting a file to {BRAND_CONFIG.name}, you represent and warrant that:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>You own the file or hold all necessary permissions and legal rights to convert, compress, extract text from, or unlock the file.</li>
              <li>When using <strong>Unlock PDF</strong> (<code className="mono text-xs">/tools/unlock-pdf</code>), you are the authorized owner or recipient of the document and are providing a password you are legally permitted to use.</li>
              <li>When using <strong>EPUB to PDF / TXT</strong>, your uploaded e-book is DRM-free and you are not circumventing technological copyright protection measures.</li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              3. Acceptable Use &amp; Prohibited Conduct
            </h2>
            <p>
              To protect our shared infrastructure and other users, you agree <strong>not</strong> to use {BRAND_CONFIG.name} to:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>Upload malware, ransomware, decompression bombs (zip bombs or pixel bombs), XML external entity (XXE) payloads, or exploit payloads targeting document parsers.</li>
              <li>Upload or distribute unlawful, defamatory, or illegal content, or content that infringes third-party copyrights or trade secrets.</li>
              <li>Bypass server-enforced daily task quotas, file-size caps (25 MB per file / 50 MB per batch default), page limits (10 pages for OCR/rasterization, 50 pages for structural PDF tasks), or concurrency limits through automated scraping or session rotation.</li>
              <li>Attempt to probe, scan, or access restricted administrative routes.</li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              4. Tool-Specific Technical Disclaimers &amp; Accuracy Boundaries
            </h2>
            <p>
              In accordance with our commitment to transparent engineering without exaggerated marketing claims, you acknowledge the following technical boundaries:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                <strong className="text-ink">Add Signature to PDF (<code className="mono text-xs">/tools/add-signature-pdf</code>):</strong> Performs <em>visual signature placement</em> (stamping your typed or drawn signature onto the selected PDF page). It does <strong>not</strong> apply a cryptographic PKI digital certificate or constitute a legally certified e-signature service.
              </li>
              <li>
                <strong className="text-ink">Privacy Scrub &amp; Metadata Removal (<code className="mono text-xs">/tools/privacy-scrub</code>):</strong> Removes supported header metadata (EXIF, GPS, XMP, IPTC, and PDF Info dictionary fields) and re-inspects the output. Metadata cleaning is <strong>not</strong> content redaction; visible text, numbers, or images inside the document body remain intact.
              </li>
              <li>
                <strong className="text-ink">Flatten PDF (<code className="mono text-xs">/tools/flatten-pdf</code>):</strong> Flattens supported interactive AcroForm fields into static page graphics. It does not guarantee the removal of all non-form annotations, embedded attachments, or optional content layers.
              </li>
              <li>
                <strong className="text-ink">Repair PDF (<code className="mono text-xs">/tools/pdf-repair</code>):</strong> Performs best-effort structural cross-reference (<code className="mono text-xs">xref</code>) recovery via <code className="mono text-xs">qpdf</code>. Heavily truncated or corrupted files cannot always be recovered.
              </li>
              <li>
                <strong className="text-ink">PDF to Word (<code className="mono text-xs">/convert/pdf-to-docx</code>), PDF Table Extractor &amp; OCR:</strong> Document reconstruction and optical character recognition (English and Arabic) are best-effort transformations. Always review reconstructed tables, numbers, and text before relying on them for legal, financial, or medical decisions.
              </li>
              <li>
                <strong className="text-ink">Protect PDF (<code className="mono text-xs">/tools/protect-pdf</code>):</strong> Because we never log or store your PDF encryption password and delete your files within 1 hour, we cannot recover your document if you forget the password you set.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              5. No Permanent Archival &amp; 1-Hour Expiry Rule
            </h2>
            <p>
              {BRAND_CONFIG.name} is a transient processing workspace. All cloud-processed source files, outputs, and temporary share links expire and are permanently deleted no later than <strong>{BRAND_CONFIG.retentionHours} hour</strong> after creation. You are solely responsible for downloading your converted files before expiration and maintaining backups of your original files.
            </p>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              6. Plans, Quotas &amp; Atomic Usage Ledger
            </h2>
            <p>
              During our free-first launch phase, all enabled tools are provided free of charge within published fair-use limits. Our atomic usage ledger settles a daily task credit only when a job completes and passes post-conversion output readability checks; jobs that fail due to an engine or platform error are automatically marked <em>Refunded (0 charged)</em>. When paid subscription tiers (Starter, Pro, Business) are activated, subscription billing, renewal intervals (Monthly or Annual), and cancellation terms will be disclosed at checkout.
            </p>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              7. Disclaimer of Warranties &amp; Limitation of Liability
            </h2>
            <p>
              THE SERVICE IS PROVIDED ON AN &ldquo;AS IS&rdquo; AND &ldquo;AS AVAILABLE&rdquo; BASIS WITHOUT WARRANTIES OF ANY KIND, WHETHER EXPRESS OR IMPLIED, INCLUDING IMPLIED WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE, OR NON-INFRINGEMENT. TO THE MAXIMUM EXTENT PERMITTED BY APPLICABLE LAW, {BRAND_CONFIG.name.toUpperCase()} AND ITS OPERATORS SHALL NOT BE LIABLE FOR ANY INDIRECT, INCIDENTAL, CONSEQUENTIAL, OR DATA-LOSS DAMAGES ARISING FROM YOUR USE OF THE SERVICE OR THE AUTOMATIC 1-HOUR DELETION OF TRANSIENT FILES.
            </p>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              8. Changes to These Terms &amp; Contact
            </h2>
            <p>
              We may update these Terms as we introduce new conversion engines or subscription features. Material changes will be reflected by the &ldquo;Last Updated&rdquo; date at the top of this page. For questions regarding these Terms, please contact us through our <Link href="/support" className="link font-medium">Support &amp; Issue Reporting</Link> page.
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            <span>{BRAND_CONFIG.name} · Transparent Fair-Use Terms</span>
          </span>
          <div className="flex gap-4">
            <Link href="/privacy" className="link font-medium">
              Read Privacy Policy →
            </Link>
            <Link href="/help" className="link font-medium">
              Visit Help Center →
            </Link>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}