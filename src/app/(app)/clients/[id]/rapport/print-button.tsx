'use client'

import { Printer } from 'lucide-react'
import { Button } from '@/components/ui'

/**
 * Le PDF est produit par le navigateur (« Enregistrer au format PDF » dans la
 * boîte d'impression). Aucun moteur de rendu embarqué : pas de Chromium à
 * installer, et la mise en page reste celle du site.
 */
export function PrintButton() {
  return (
    <Button onClick={() => window.print()}>
      <Printer className="size-4" />
      Télécharger en PDF
    </Button>
  )
}
