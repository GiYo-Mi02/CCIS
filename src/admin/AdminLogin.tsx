import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import CouncilSeal from '../components/CouncilSeal';
import { useAuth } from '../context/AuthContext';
import Button from './ui/Button';

export default function AdminLogin() {
  const { signInWithGoogle, user } = useAuth();
  const [signingIn, setSigningIn] = useState(false);
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setSigningIn(true);
    setFailed(false);
    try {
      await signInWithGoogle();
    } catch {
      setFailed(true);
      setSigningIn(false);
    }
  }

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-5 bg-forest px-4 py-10 font-sans">
      <div className="w-full max-w-sm rounded-2xl bg-card p-6 text-center text-ink shadow-lift sm:p-8">
        <div className="flex justify-center"><CouncilSeal size={72} interactive={false} /></div>
        <h1 className="pt-4 text-xl font-bold">CCIS Admin</h1>
        <p className="pt-2 text-sm leading-relaxed text-ink-soft">
          {user ? 'This account does not have an admin role. Sign in with one that does, or ask the DevCom Head.' : 'For council officers and committees. Use your UMak Google account.'}
        </p>
        {failed && <p role="alert" className="mt-4 rounded-lg bg-admin-danger/8 px-3 py-2.5 text-sm text-admin-danger">You were not signed in. Check your connection and try again.</p>}
        <Button id="admin-login-google" className="mt-6 w-full" loading={signingIn} onClick={() => void signIn()}>
          {!signingIn && (
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"/>
              <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
              <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
            </svg>
          )}
          {signingIn ? 'Opening Google…' : user ? 'Use another account' : 'Continue with Google'}
        </Button>
      </div>
      <a href="/" className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-semibold text-white hover:underline focus-visible:outline-2 focus-visible:outline-white"><ArrowLeft size={16} aria-hidden="true" />Back to the website</a>
    </main>
  );
}
