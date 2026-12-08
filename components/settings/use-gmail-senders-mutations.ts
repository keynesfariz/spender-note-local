"use client"

import { useMutation, useQueryClient } from "@tanstack/react-query"
import type { Dispatch, SetStateAction } from "react"

import {
  createSenderApi,
  deleteSenderApi,
  disconnectGmailApi,
  updateSenderApi,
  updateSyncSettingsApi,
} from "@/lib/api/settings"
import { INITIAL_NEW_SENDER, type NewSenderDraft } from "./add-sender-form"

export type GmailSendersFeedback = {
  syncSettingsMessage: string | null
  senderMessage: string | null
  gmailError: string | null
}

export function useGmailSendersMutations({
  setNewSender,
  setFeedback,
}: {
  setNewSender: Dispatch<SetStateAction<NewSenderDraft>>
  setFeedback: Dispatch<SetStateAction<GmailSendersFeedback>>
}) {
  const queryClient = useQueryClient()

  const syncSettingsMutation = useMutation({
    mutationFn: updateSyncSettingsApi,
    onSuccess: () => {
      setFeedback((prev) => ({
        ...prev,
        syncSettingsMessage: "Sync settings saved.",
      }))
      void queryClient.invalidateQueries({ queryKey: ["settings"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        syncSettingsMessage:
          err instanceof Error ? err.message : "Failed to save sync settings.",
      }))
    },
  })

  const createSenderMutation = useMutation({
    mutationFn: createSenderApi,
    onSuccess: () => {
      setNewSender(INITIAL_NEW_SENDER)
      setFeedback((prev) => ({ ...prev, senderMessage: "Sender added." }))
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        senderMessage:
          err instanceof Error ? err.message : "Could not add sender.",
      }))
    },
  })

  const updateSenderMutation = useMutation({
    mutationFn: updateSenderApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, senderMessage: "Sender updated." }))
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        senderMessage:
          err instanceof Error ? err.message : "Could not update sender.",
      }))
    },
  })

  const deleteSenderMutation = useMutation({
    mutationFn: deleteSenderApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, senderMessage: "Sender removed." }))
      void queryClient.invalidateQueries({ queryKey: ["senders"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        senderMessage:
          err instanceof Error ? err.message : "Could not remove sender.",
      }))
    },
  })

  const disconnectGmailMutation = useMutation({
    mutationFn: disconnectGmailApi,
    onSuccess: () => {
      setFeedback((prev) => ({ ...prev, gmailError: null }))
      void queryClient.invalidateQueries({ queryKey: ["gmail-status"] })
    },
    onError: (err) => {
      setFeedback((prev) => ({
        ...prev,
        gmailError:
          err instanceof Error ? err.message : "Could not disconnect Gmail.",
      }))
    },
  })

  return {
    syncSettingsMutation,
    createSenderMutation,
    updateSenderMutation,
    deleteSenderMutation,
    disconnectGmailMutation,
  }
}
