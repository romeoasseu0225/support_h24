'use server'

import { revalidatePath } from 'next/cache'
import { requireRole } from '@/lib/auth'
import { refreshRecentDays } from '@/lib/bpay/aggregate'

/**
 * Force la resynchronisation des derniers jours depuis la base métier.
 *
 * L'écran le fait déjà tout seul à l'ouverture d'une période qui touche
 * aujourd'hui. Ce bouton existe pour le moment où l'on veut la valeur de
 * l'instant : une transaction vient de passer et on veut la voir apparaître
 * sans attendre.
 */
export async function recomputeRentabilite(): Promise<void> {
  await requireRole('ADMIN')
  await refreshRecentDays()
  revalidatePath('/rentabilite')
}
