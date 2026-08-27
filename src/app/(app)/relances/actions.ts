'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth'
import { runCadenceSweep } from '@/lib/cadence'

export type SweepState = { error?: string; success?: string }

export async function sweepNow(): Promise<SweepState> {
  await requireUser()

  try {
    const result = await runCadenceSweep()
    revalidatePath('/', 'layout')

    const parts = [
      result.tasksCreated > 0 ? `${result.tasksCreated} ouverte(s)` : null,
      result.tasksEscalated > 0 ? `${result.tasksEscalated} escaladée(s)` : null,
      result.tasksClosed > 0 ? `${result.tasksClosed} refermée(s)` : null,
    ].filter(Boolean)

    return {
      success:
        parts.length > 0
          ? `Relances : ${parts.join(', ')}.`
          : 'Rien à signaler — le portefeuille est à jour.',
    }
  } catch (error) {
    return {
      error:
        error instanceof Error
          ? `Balayage impossible : ${error.message}`
          : 'Balayage impossible.',
    }
  }
}
