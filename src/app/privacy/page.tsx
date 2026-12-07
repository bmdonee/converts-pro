import type {Metadata} from 'next';
import Link from 'next/link';
import {Clock, Laptop, Lock, ShieldCheck, Trash2} from 'lucide-react';
import {BRAND_CONFIG} from '@/config/brand';
import {Breadcrumbs} from '@/components/shell/Breadcrumbs';
import {PageContainer} from '@/components/shell/PageContainer';

export const metadata: Metadata = {
  title: `Privacy Policy — 1-Hour File Retention & Zero-Upload Mode | ${BRAND_CONFIG.name}`,
  description: `Official Privacy Policy for ${BRAND_CONFIG.name}. Learn how we handle Local Browser Zero-Upload processing, 1-hour automatic cloud file deletion, EXIF/GPS metadata scrubbing, and account privacy.`,
  alternates: {canonical: '/privacy'},
};

export default function PrivacyPage() {
  const breadcrumbs = [
    {name: 'Home', href: '/'},
    {name: 'Privacy Policy', href: '/privacy'},
  ];

  const highlights = [
    {
      icon: Laptop,
      title: 'Local Browser Mode (Zero Upload)',
      text: 'When Local Browser Mode is selected on supported image or PDF tools, your file stays 100% inside your device browser memory and is never transmitted to our servers.',
    },
    {
      icon: Clock,
      title: '1-Hour Hard Cloud Expiry',
      text: `Files uploaded for Cloud Worker processing, generated outputs, intermediate recipe steps, share links, and extracted OCR text are automatically purged within ${BRAND_CONFIG.retentionHours} hour.`,
    },
    {
      icon: Trash2,
      title: 'Instant Manual Deletion',
      text: 'Every completed cloud job provides a "Delete Files Now" control that immediately removes source and output objects from storage before the 1-hour timer ends.',
    },
    {
      icon: ShieldCheck,
      title: 'Default EXIF & GPS Scrubbing',
      text: 'Image tools strip embedded EXIF camera tags and GPS location coordinates by default unless you explicitly choose to preserve them under Advanced options.',
    },
  ];

  return (
    <PageContainer className="py-6 sm:py-8">
      <Breadcrumbs items={breadcrumbs} />

      <div className="mt-3 max-w-4xl space-y-6">
        <header className="border-b border-rule pb-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="tag tag-ok font-semibold">Privacy-First Architecture</span>
            <span className="mono text-xs text-muted">Last Updated: December 6, 2026</span>
          </div>
          <h1 className="mt-2.5 text-[length:var(--text-display-s)] text-ink">
            Privacy Policy
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-ink-2">
            This Privacy Policy explains how <strong>{BRAND_CONFIG.name}</strong> (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;the Service&rdquo;) processes files, technical metadata, and optional account information when you use our 70+ image, PDF, document, data, archive, ebook, and OCR utilities.
          </p>
        </header>

        {/* Key Privacy Commitments Grid */}
        <div className="grid gap-3 sm:grid-cols-2">
          {highlights.map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="cut p-4">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border border-rule-2 bg-paper-2 text-success">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <h2 className="text-sm font-bold text-ink">{item.title}</h2>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-ink-2">{item.text}</p>
              </div>
            );
          })}
        </div>

        {/* Detailed Policy Sections */}
        <div className="cut space-y-6 p-6 sm:p-8 text-sm leading-relaxed text-ink-2">
          <section className="space-y-2">
            <h2 className="text-base font-bold text-ink">
              1. How Your Files Are Processed (Local Browser Mode vs. Cloud Worker Mode)
            </h2>
            <p>
              {BRAND_CONFIG.name} operates on a hybrid processing architecture that gives you explicit control over how your files are handled:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                <strong className="text-ink">Local Browser Mode (Zero-Upload Processing):</strong> For supported image tools (format conversion, compression, resize, crop, rotate, flip, grayscale, invert, Base64) and PDF Merge/Split, selecting <em>Local Browser (Zero Upload)</em> executes the operation entirely inside your web browser using HTML5 Canvas or client-side PDF-LIB. Zero file bytes are uploaded to our servers, and no server job record is created. If a file exceeds safe browser memory limits (20 MB / 25 MP), the browser stops safely and asks for your explicit action before switching to Cloud Worker Mode.
              </li>
              <li>
                <strong className="text-ink">Cloud Worker Mode (Isolated Server Processing):</strong> For server-side tools—or when you select <em>Cloud Worker</em>—your browser uploads the file directly to a private Cloudflare R2 object storage bucket using a short-lived presigned <code className="mono text-xs">PUT</code> URL. Our isolated worker container downloads the file into an ephemeral, non-networked temporary directory (<code className="mono text-xs">/tmp</code>), verifies its magic-byte signature, executes the requested open-source conversion or OCR engine, uploads the output to a private object key, and immediately wipes the local worker temporary folder.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              2. Strict 1-Hour File Retention &amp; Immediate Manual Deletion
            </h2>
            <p>
              We do not operate a permanent cloud storage drive, and we never sell, mine, or use your uploaded files to train artificial intelligence or machine learning models:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                <strong className="text-ink">Hard 60-Minute Expiration:</strong> Every uploaded input file, converted output file, bundled <code className="mono text-xs">.ZIP</code> archive, intermediate Multi-Step Recipe artifact, temporary QR share link, and stored OCR extracted text snippet is assigned a strict server-side <code className="mono text-xs">expires_at</code> timestamp set to <strong>{BRAND_CONFIG.retentionHours} hour (60 minutes)</strong> from creation.
              </li>
              <li>
                <strong className="text-ink">Automated 60-Second Cleanup Worker:</strong> Our background cleanup scheduler runs every 60 seconds to permanently delete expired objects from private Cloudflare R2 storage, null out any stored OCR text (<code className="mono text-xs">extracted_text = NULL</code>) in PostgreSQL, and revoke expired download and share tokens.
              </li>
              <li>
                <strong className="text-ink">Immediate Manual Deletion:</strong> You can click <strong>Delete Files Now</strong> on any result card or inside your Customer Workspace (<code className="mono text-xs">/app</code>) to purge your source and output files from storage immediately after downloading.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              3. Embedded File Metadata &amp; Privacy Scrubbing
            </h2>
            <p>
              Digital photos and PDF documents often contain hidden camera serial numbers, GPS latitude/longitude coordinates, author names, and editing history:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                All image conversion, compression, and resize tools normalize EXIF visual orientation and <strong>strip private EXIF, GPS, IPTC, and XMP metadata by default</strong> unless you uncheck that option under Advanced options or Account Settings.
              </li>
              <li>
                Our dedicated <strong>Privacy Scrub &amp; Metadata Verifier</strong> (<code className="mono text-xs">/tools/privacy-scrub</code>) removes supported image and PDF document info dictionary metadata and re-inspects the output file to generate a factual verification report of what was detected and removed.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              4. Guest Sessions, Optional User Accounts &amp; Authentication Data
            </h2>
            <p>
              You can use {BRAND_CONFIG.name} as an anonymous guest without registering. Depending on how you use the Service, we collect only the minimum data necessary:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                <strong className="text-ink">Guest Sessions:</strong> We issue a signed, <code className="mono text-xs">HttpOnly</code> anonymous session cookie (<code className="mono text-xs">fc_guest_token</code>) and store a salted cryptographic hash of your IP address (<code className="mono text-xs">HMAC-SHA256</code>—never your raw IP address) solely to enforce fair daily task quotas, concurrency limits, and owner-only download authorization.
              </li>
              <li>
                <strong className="text-ink">Optional Registered Accounts:</strong> If you choose to create an account on <code className="mono text-xs">/register</code>, we store your First Name, Last Name, optional Company name, Country Code and Mobile Number, Email Address, and an <code className="mono text-xs">Argon2id</code> cryptographic password hash. Your email is verified via a 6-digit one-time verification code (OTP) stored as a SHA-256 hash.
              </li>
              <li>
                <strong className="text-ink">Google OAuth 2.0 Sign-In:</strong> If you choose <em>Continue with Google</em>, we receive your verified Gmail address, first/last name, and Google account identifier (<code className="mono text-xs">sub</code>) to authenticate your session. We do not request access to your Google Drive, Gmail messages, or contacts.
              </li>
              <li>
                <strong className="text-ink">Saved Presets &amp; Favorites:</strong> When you save favorite tools or Multi-Step Recipe presets in your workspace, we store only the tool identifiers and parameter settings—never uploaded files or personal document content.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              5. Temporary Share Links &amp; QR Code Handoff
            </h2>
            <p>
              When you generate a temporary share link or QR code for a completed output file, the server creates a 256-bit random token, stores only its SHA-256 hash in the database, and binds it to the output file&apos;s existing 1-hour expiration deadline. You can revoke any share link immediately using <strong>Revoke link now</strong>.
            </p>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              6. Log Redaction, Infrastructure &amp; Sub-Processors
            </h2>
            <p>
              Our structured application logs automatically redact sensitive fields—including passwords, PDF encryption passwords (<code className="mono text-xs">pdfPassword</code>), cookies, authorization headers, presigned storage URLs, original filenames, and extracted OCR text. We rely on the following core infrastructure providers:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>
                <strong className="text-ink">Contabo GmbH:</strong> Self-hosted application server, PostgreSQL database, and isolated open-source conversion workers (<code className="mono text-xs">Sharp/libvips</code>, <code className="mono text-xs">pdf-lib</code>, <code className="mono text-xs">Poppler</code>, <code className="mono text-xs">qpdf</code>, <code className="mono text-xs">Tesseract OCR</code>, <code className="mono text-xs">LibreOffice Headless</code>, <code className="mono text-xs">PyMuPDF/pdf2docx</code>).
              </li>
              <li>
                <strong className="text-ink">Cloudflare, Inc. (Cloudflare R2 &amp; DNS):</strong> Private object storage for transient 1-hour job files and encrypted off-host database backups.
              </li>
              <li>
                <strong className="text-ink">Resend:</strong> Transactional email delivery strictly for 6-digit registration OTP codes, welcome confirmations, and password reset links.
              </li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              7. Your Privacy Rights (UAE PDPL, GDPR, UK GDPR &amp; CCPA)
            </h2>
            <p>
              Depending on your jurisdiction—including the United Arab Emirates (Federal Decree-Law No. 45 of 2021 on the Protection of Personal Data), the European Economic Area / United Kingdom (GDPR), and California (CCPA/CPRA)—you have the right to:
            </p>
            <ul className="list-disc space-y-1.5 pl-5 text-xs sm:text-sm">
              <li>Access and export your account profile, usage ledger, and saved presets via <code className="mono text-xs">/app</code> and <code className="mono text-xs">/app/settings</code>.</li>
              <li>Rectify your profile details (First Name, Last Name, Company, Country Code, and Mobile Number) directly in <code className="mono text-xs">/app/settings</code>.</li>
              <li>Delete active conversion files immediately using <strong>Delete Files Now</strong>, or request permanent account deletion via our <Link href="/support" className="link font-medium">Support Center</Link>.</li>
            </ul>
          </section>

          <section className="space-y-2 border-t border-rule pt-5">
            <h2 className="text-base font-bold text-ink">
              8. Contact &amp; Privacy Inquiries
            </h2>
            <p>
              If you have questions about this Privacy Policy, file retention verification, or data subject requests, please submit a request through our <Link href="/support" className="link font-medium">Support &amp; Issue Reporting</Link> page or review live processing transparency on our <Link href="/status" className="link font-medium">System Status &amp; Trust Center</Link>.
            </p>
          </section>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="h-3.5 w-3.5 text-success" aria-hidden="true" />
            <span>{BRAND_CONFIG.name} · 1-Hour File Retention Guarantee</span>
          </span>
          <div className="flex gap-4">
            <Link href="/terms" className="link font-medium">
              Read Terms of Service →
            </Link>
            <Link href="/status" className="link font-medium">
              System Status &amp; Engines →
            </Link>
          </div>
        </div>
      </div>
    </PageContainer>
  );
}