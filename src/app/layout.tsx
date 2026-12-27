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