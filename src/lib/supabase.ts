import { createClient } from '@supabase/supabase-js'
import type { AuthError } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

// What the sign-in form shows for a failed sign-in. Supabase's own messages
// are never shown: every 4xx (wrong password, no such user, unconfirmed
// email…) gets the same line, so the form can't be used to find out which
// email addresses have an account. Only rate limiting and a failed request
// get their own wording, since neither says anything about the account.
export function signInErrorMessage(error: AuthError): string {
  if (error.status === 429) return 'Too many attempts. Wait a few minutes and try again.'
  if (error.status && error.status >= 400 && error.status < 500) return 'Email or password is incorrect.'
  return 'Couldn’t sign in. Check your connection and try again.'
}
