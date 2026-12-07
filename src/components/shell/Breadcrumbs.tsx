import React from 'react';
import Link from 'next/link';
import {ChevronRight} from 'lucide-react';
import {type BreadcrumbItem} from '@/components/seo/JsonLdSchema';

export function Breadcrumbs({items}: {items: BreadcrumbItem[]}) {
  if (items.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="mb-5 flex flex-wrap items-center gap-1 text-xs text-muted">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <React.Fragment key={item.href}>
            {idx > 0 ? (
              <ChevronRight className="h-3 w-3 shrink-0 text-rule-2" aria-hidden="true" />
            ) : null}
            {isLast ? (
              <span aria-current="page" className="font-medium text-ink-2">
                {item.name}
              </span>
            ) : (
              <Link href={item.href} className="rounded-sm transition-colors hover:text-ink">
                {item.name}
              </Link>
            )}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
