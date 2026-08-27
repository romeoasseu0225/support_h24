import { redirect } from 'next/navigation'
import { getCurrentUser } from '@/lib/auth'
import { LoginForm } from './login-form'

export const metadata = { title: 'Connexion — SupportH24' }

export default async function LoginPage() {
  if (await getCurrentUser()) redirect('/')

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-11 items-center justify-center rounded-xl bg-primary text-sm font-bold tracking-tight text-white">
            H24
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-ink">
            SupportH24
          </h1>
          <p className="mt-1 text-sm text-muted">
            Suivi des intégrations clients et partenaires
          </p>
        </div>
        <LoginForm />
      </div>
    </main>
  )
}
