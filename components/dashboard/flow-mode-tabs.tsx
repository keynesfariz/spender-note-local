"use client"

import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  DASHBOARD_FLOW_MODES,
  type DashboardFlowMode,
} from "./dashboard-view-helpers"

export function FlowModeTabs({
  value,
  onValueChange,
}: {
  value: DashboardFlowMode
  onValueChange: (mode: DashboardFlowMode) => void
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onValueChange(next as DashboardFlowMode)}
    >
      <TabsList>
        {DASHBOARD_FLOW_MODES.map((m) => (
          <TabsTrigger key={m.value} value={m.value}>
            {m.label}
          </TabsTrigger>
        ))}
      </TabsList>
    </Tabs>
  )
}
