import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'
import { formatDistanceToNowStrict, format } from 'date-fns'
import { fr } from 'date-fns/locale'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatDate(date: Date | string | null | undefined): string {
  if (!date) return '—'
  return format(new Date(date), 'd MMM yyyy', { locale: fr })
}

export function formatDateTime(date: Date | string | null | undefined): string {
  if (!date) return '—'
  return format(new Date(date), "d MMM yyyy 'à' HH:mm", { locale: fr })
}

/** « il y a 3 jours » — sans le préfixe quand on veut juste la durée. */
export function timeAgo(date: Date | string | null | undefined): string {
  if (!date) return 'jamais'
  return formatDistanceToNowStrict(new Date(date), {
    locale: fr,
    addSuffix: true,
  })
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join('')
}

export function plural(count: number, singular: string, plural?: string) {
  return count > 1 ? (plural ?? `${singular}s`) : singular
}
