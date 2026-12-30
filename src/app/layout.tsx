import type {Metadata} from 'next';
import './globals.css';
import { SupabaseAuthProvider } from '@/supabase/use-user';
import { Toaster } from '@/components/ui/toaster';
import { ThemeProvider } from '@/components/theme-provider';
import { DisplayPreferencesProvider } from '@/contexts/DisplayPreferencesContext';
import { ClientAuthGate } from '@/components/ClientAuthGate';
import { FeedbackCaptureWidget } from '@/components/FeedbackCaptureWidget';
import { AdminReviewNotepad } from '@/components/AdminReviewNotepad';
import { GlobalCommandPalette } from '@/components/GlobalCommandPalette';
import { IdleSessionGuard } from '@/components/IdleSessionGuard';

export const metadata: Metadata = {
  title: 'NexWay ERP - Sistema de Planificación de Recursos Empresariales',
  description: 'NexWay Enterprise Resource Planning Solutions: Facturación, inventarios, compras, cartera y contabilidad integrados en una plataforma premium.',
  keywords: ['ERP', 'NexWay', 'Planificación de recursos', 'Ventas', 'Inventario', 'Compras', 'Facturación', 'Gestión empresarial'],
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
    apple: '/icon-192.png',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="es" data-ui-style="coral" suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var r=document.documentElement;var raw=localStorage.getItem('nexway_display_preferences_v1');if(raw){var p=JSON.parse(raw);if(p&&p.liteMode)r.setAttribute('data-lite-mode','true');if(p&&p.tableDensity)r.setAttribute('data-density',p.tableDensity);if(p&&p.fullWidth)r.setAttribute('data-full-width','true');}else if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches){r.setAttribute('data-lite-mode','true');}}catch(e){}})();`,
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@300;400;500;600;700&family=Inter:wght@400;500;600;700;800;900&family=Outfit:wght@300;400;500;600;700;800;900&display=swap" rel="stylesheet" />
      </head>
      <body className="font-body antialiased">
        <SupabaseAuthProvider>
          <ThemeProvider
            attribute="class"
            defaultTheme="system"
            enableSystem
            disableTransitionOnChange
          >
            <DisplayPreferencesProvider>
              <ClientAuthGate>
                {children}
              </ClientAuthGate>
              <IdleSessionGuard />
              <GlobalCommandPalette />
              <FeedbackCaptureWidget />
              <AdminReviewNotepad />
              <Toaster />
            </DisplayPreferencesProvider>
          </ThemeProvider>
        </SupabaseAuthProvider>
      </body>
    </html>
  );
}