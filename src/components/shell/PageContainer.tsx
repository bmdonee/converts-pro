import React from 'react';
import {cn} from '@/lib/utils';

export function PageContainer({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return <div className={cn('container', className)}>{children}</div>;
}
