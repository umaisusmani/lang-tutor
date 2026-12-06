import type { Metadata, Viewport } from "next";
import { Baloo_2, Bricolage_Grotesque } from "next/font/google";
import "./globals.css";
import { ConfirmProvider } from "@/app/components/confirm-modal";
import { AppToaster } from "@/app/components/toaster";
import { THEME_INIT_SCRIPT } from "@/app/hooks/use-theme";
import { activeLanguage } from "@/lib/languages";

// One family carries the whole interface. Bricolage Grotesque is variable on
// three axes, so the "display" voice (wordmark, page titles, big numbers) is
// the same face squeezed along its width axis rather than a second font:
// opsz tightens large text and opens small text, wdth 75-100 is the squeeze,
// and weight is variable by default. Sentence-case labels replace the old
// mono-caps eyebrows, so there is no mono face any more.
const bricolage = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin", "latin-ext"],
  axes: ["opsz", "wdth"],
});

// Turkish keeps its own rounded display face; it is only downloaded when that
// language pack is active (see displayFont below), and not preloaded.
const baloo = Baloo_2({
  variable: "--font-baloo",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "800"],
  preload: false,
});

const usesBaloo = activeLanguage.displayFace === "baloo-2";

export const metadata: Metadata = {
  title: activeLanguage.appName,
  description: activeLanguage.appDescription,
  appleWebApp: { capable: true, title: activeLanguage.appName, statusBarStyle: "default" },
};

// Two theme-color tags, picked by the OS scheme. The theme toggle overrides
// them at runtime (app/hooks/use-theme.ts) so the browser chrome follows an
// explicit light/dark choice too.
export const viewport: Viewport = {
  // Draw under the notch / home indicator so the safe-area insets in the bottom bar and composer have effect.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: activeLanguage.themeColor },
    { media: "(prefers-color-scheme: dark)", color: activeLanguage.themeColorDark },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-lang={activeLanguage.code}
      className={`${bricolage.variable} ${usesBaloo ? baloo.variable : ""} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Sets a stored theme before first paint, so a chosen dark mode doesn't flash cream while React loads. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ConfirmProvider>{children}</ConfirmProvider>
        <AppToaster />
      </body>
    </html>
  );
}
