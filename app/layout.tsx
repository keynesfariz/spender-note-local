import type { Metadata } from "next"
import { Geist_Mono, Inter, Manrope } from "next/font/google"

import { AppShell } from "@/components/app-shell"
import { Providers } from "@/components/providers"
import { cn } from "@/lib/utils"
import "./globals.css"

const manropeHeading = Manrope({
  subsets: ["latin"],
  variable: "--font-heading",
})

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" })
const fontMono = Geist_Mono({ subsets: ["latin"], variable: "--font-mono" })

export const metadata: Metadata = {
  title: "CashNote — Monthly Spending",
  description:
    "A local-first ledger that turns Gmail receipts into reconciled spending, with a local LLM doing the typing.",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(
        "antialiased",
        fontMono.variable,
        "font-sans",
        inter.variable,
        manropeHeading.variable
      )}
    >
      <body>
        <Providers>
          <AppShell>{children}</AppShell>
        </Providers>
      </body>
    </html>
  )
}
