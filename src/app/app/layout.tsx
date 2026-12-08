'use client';

import React, {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {useAppContext} from '@/components/providers/AppContext';
import {PageContainer} from '@/components/shell/PageContainer';

export default function ProtectedCustomerAppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  const {me, isLoadingSession} = useAppContext();

  useEffect(() => {
    if (!isLoadingSession && !me?.authenticated) {
      router.replace('/login');
    }
  }, [isLoadingSession, me?.authenticated, router]);

  if (isLoadingSession || !me?.authenticated) {
    return (
      <PageContainer className="py-16">
        <div className="cut mx-auto max-w-md p-8 text-center text-xs text-muted">
          Verifying account session… Redirecting to sign in.
        </div>
      </PageContainer>
    );
  }

  return <>{children}</>;
}