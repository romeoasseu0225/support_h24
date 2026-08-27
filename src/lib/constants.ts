import type {
  BlockerSeverity,
  BlockerSide,
  BlockerStatus,
  Channel,
  ClientType,
  Role,
  Satisfaction,
  Stage,
} from '@prisma/client'

/** Ordre du tunnel d'intégration. SUSPENDED et LOST sont hors tunnel. */
export const PIPELINE_STAGES: Stage[] = [
  'CONTACT',
  'CADRAGE',
  'INTEGRATION',
  'SANDBOX',
  'RECETTE',
  'PRODUCTION',
]

export const STAGE_LABELS: Record<Stage, string> = {
  CONTACT: 'Prise de contact',
  CADRAGE: 'Cadrage',
  INTEGRATION: 'Intégration technique',
  SANDBOX: 'Tests sandbox',
  RECETTE: 'Recette',
  PRODUCTION: 'En production',
  SUSPENDED: 'Suspendu',
  LOST: 'Perdu',
}

/**
 * Délais de silence par défaut, en jours. Injectés en base au premier
 * démarrage (table CadenceRule) où un admin peut ensuite les ajuster.
 * Plus l'intégration est active, moins on tolère de silence.
 */
export const DEFAULT_SILENCE_SLA_DAYS: Record<Stage, number> = {
  CONTACT: 7,
  CADRAGE: 7,
  INTEGRATION: 5,
  SANDBOX: 5,
  RECETTE: 5,
  PRODUCTION: 30,
  SUSPENDED: 30,
  LOST: 0, // 0 = pas de relance automatique
}

export const CLIENT_TYPE_LABELS: Record<ClientType, string> = {
  CLIENT: 'Client',
  PARTNER: 'Partenaire',
  PROSPECT: 'Prospect',
}

export const SATISFACTION_LABELS: Record<Satisfaction, string> = {
  VERY_SATISFIED: 'Très satisfait',
  SATISFIED: 'Satisfait',
  NEUTRAL: 'Neutre',
  DISSATISFIED: 'Insatisfait',
  CRITICAL: 'Critique',
}

/** Note sur 5, utilisée pour la moyenne du portefeuille et le score de risque. */
export const SATISFACTION_SCORE: Record<Satisfaction, number> = {
  VERY_SATISFIED: 5,
  SATISFIED: 4,
  NEUTRAL: 3,
  DISSATISFIED: 2,
  CRITICAL: 1,
}

export const CHANNEL_LABELS: Record<Channel, string> = {
  WHATSAPP: 'WhatsApp',
  EMAIL: 'E-mail',
  CALL: 'Appel',
  MEETING: 'Réunion',
  OTHER: 'Autre',
}

export const BLOCKER_SIDE_LABELS: Record<BlockerSide, string> = {
  BPAY: 'Côté BPay',
  CLIENT: 'Côté client',
  THIRD_PARTY: 'Tiers',
}

export const BLOCKER_SEVERITY_LABELS: Record<BlockerSeverity, string> = {
  LOW: 'Faible',
  MEDIUM: 'Moyenne',
  HIGH: 'Élevée',
  CRITICAL: 'Critique',
}

export const BLOCKER_STATUS_LABELS: Record<BlockerStatus, string> = {
  OPEN: 'À traiter',
  IN_PROGRESS: 'En cours',
  WAITING_CLIENT: 'En attente du client',
  RESOLVED: 'Résolu',
}

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super administrateur',
  ADMIN: 'Administrateur',
  SUPPORT: 'Support',
  VIEWER: 'Lecture seule',
}

/**
 * Hiérarchie des rôles. Vit ici plutôt que dans auth.ts, qui est réservé au
 * serveur : savoir qu'un super administrateur domine un administrateur est de
 * la connaissance métier, utilisable aussi côté client et en ligne de commande.
 */
export const ROLE_RANK: Record<Role, number> = {
  VIEWER: 0,
  SUPPORT: 1,
  ADMIN: 2,
  SUPER_ADMIN: 3,
}

export function roleAtLeast(role: Role, minimum: Role): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[minimum]
}

/** Technologies BPay proposées à la saisie (champ libre également accepté). */
export const TECHNOLOGIES = [
  'API Paiement',
  'Checkout',
  'Payout',
  'Webhooks',
  'SDK Mobile',
  'Collecte Mobile Money',
  'Virement bancaire',
  'Réconciliation',
] as const

/** Jalons types d'une intégration, injectés au premier démarrage. */
export const DEFAULT_MILESTONES: {
  key: string
  label: string
  description: string
  stage: Stage
}[] = [
  {
    key: 'kickoff',
    label: 'Réunion de cadrage tenue',
    description: "Périmètre, interlocuteurs et calendrier d'intégration validés.",
    stage: 'CADRAGE',
  },
  {
    key: 'credentials',
    label: 'Accès et clés API transmis',
    description: 'Identifiants sandbox remis au client.',
    stage: 'CADRAGE',
  },
  {
    key: 'first_call',
    label: 'Premier appel API réussi',
    description: "Le client a authentifié un appel sur l'environnement de test.",
    stage: 'INTEGRATION',
  },
  {
    key: 'webhooks',
    label: 'Webhooks configurés',
    description: 'URLs de callback fournies et signature validée.',
    stage: 'INTEGRATION',
  },
  {
    key: 'sandbox_ok',
    label: 'Parcours complet en sandbox',
    description: 'Une transaction de bout en bout aboutie en environnement de test.',
    stage: 'SANDBOX',
  },
  {
    key: 'uat',
    label: 'Recette validée par le client',
    description: 'Le client a formellement validé les tests.',
    stage: 'RECETTE',
  },
  {
    key: 'prod_credentials',
    label: 'Accès production transmis',
    description: 'Clés de production remises après validation de la recette.',
    stage: 'RECETTE',
  },
  {
    key: 'first_prod_tx',
    label: 'Première transaction en production',
    description: "L'intégration est vivante.",
    stage: 'PRODUCTION',
  },
]
