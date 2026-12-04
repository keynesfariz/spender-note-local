import {
  ArrowRightIcon,
  CheckCircle2Icon,
  RotateCcwIcon,
} from "lucide-react"
import Link from "next/link"

import { Badge } from "@/components/ui/badge"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"

export function ImportReceiptCard({
  importedCount,
  accountName,
  accountType,
  onStartOver,
}: {
  importedCount: number
  accountName?: string
  accountType?: string
  onStartOver: () => void
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <CheckCircle2Icon className="size-5 text-primary" />
          Imported {importedCount}{" "}
          {importedCount === 1 ? "transaction" : "transactions"}
        </CardTitle>
        <CardDescription className="flex flex-wrap items-center gap-1.5">
          <span>Saved as unreviewed manual transactions</span>
          {accountName && (
            <>
              <span>on</span>
              <Badge
                className={
                  accountType === "credit_card"
                    ? "bg-credit text-credit-foreground"
                    : "bg-wallet text-wallet-foreground"
                }
              >
                {accountName}
              </Badge>
            </>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-3">
        <Link
          href="/transactions?range=all&source=manual&unreviewed=true"
          className={buttonVariants()}
        >
          Review imported transactions
          <ArrowRightIcon className="ml-1.5 size-4" />
        </Link>
        <Button type="button" variant="outline" onClick={onStartOver}>
          <RotateCcwIcon className="mr-1.5 size-4" />
          Import another statement
        </Button>
      </CardContent>
    </Card>
  )
}
