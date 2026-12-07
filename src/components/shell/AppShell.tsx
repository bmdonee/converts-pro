'use client';

import React from 'react';
import {usePathname} from 'next/navigation';
import {AppProvider} from '@/components/providers/AppContext';
import {CommandPalette} from '@/components/shell/CommandPalette';
import {Footer} from '@/components/shell/Footer';
import {SiteHeader} from '@/components/shell/SiteHeader';
import {ToastViewport} from '@/components/ui/ToastViewport';

export function AppShell({children}: {children: React.ReactNode}) {
  const pathname = usePathname();
  const isStealthAdmin = pathname?.startsWith('/adminsecpanel109327736');

  return (
    <AppProvider>
      <div className="shell flex min-h-screen flex-col">
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {!isStealthAdmin ? <SiteHeader /> : null}
        <main id="main-content" className="flex-1">
          {children}
        </main>
        {!isStealthAdmin ? <Footer /> : null}
        <CommandPalette />
        <ToastViewport />
      </div>
    </AppProvider>
  );
}
