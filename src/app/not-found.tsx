import Link from 'next/link';
import {PageContainer} from '@/components/shell/PageContainer';

export default function NotFound() {
  return (
    <PageContainer className="py-16">
      <div className="cut mx-auto max-w-lg p-8 text-center">
        <p className="mono text-xs font-semibold text-accent-deep">404</p>
        <h1 className="mt-2 text-[length:var(--text-title)] text-ink">Page or tool not available</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          The requested route could not be found or is disabled in the current feature configuration.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <Link href="/" className="key key-sm key-primary">
            Back to homepage
          </Link>
          <Link href="/tools" className="key key-sm key-quiet">
            Browse all tools
          </Link>
        </div>
      </div>
    </PageContainer>
  );
}
