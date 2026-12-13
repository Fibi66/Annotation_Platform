import { Alert, Button, Checkbox, PasswordInput, Stack, TextInput, Title } from '@mantine/core';
import { IconAlertCircle, IconLogout } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { useLocation } from 'react-router';
import { ApiError } from '../api';
import { Logo, PRODUCT_NAME } from '../components/ui';
import type { SignInState } from '../router';
import { useSession } from '../session';

/** The front door: email and password. */
export function LoginPage() {
  const { signIn } = useSession();
  const state = (useLocation().state ?? {}) as SignInState;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [missing, setMissing] = useState<{ email?: string; password?: string }>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const empty = {
      email: email.trim() ? undefined : 'Enter your email',
      password: password ? undefined : 'Enter your password',
    };
    setMissing(empty);
    if (empty.email || empty.password) return;
    setBusy(true);
    setError(null);
    try {
      // On success the session changes and the router takes the user on.
      await signIn({ email: email.trim(), password, remember });
    } catch (err) {
      setError(err instanceof ApiError && err.status !== 0 ? err.message : 'Could not reach the server. Check your connection and try again.');
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="auth">
      <aside className="auth-aside">
        <div className="auth-lockup">
          <Logo size={76} />
          <div className="auth-name">{PRODUCT_NAME}</div>
        </div>
      </aside>

      <main className="auth-main">
        <form className="auth-form" onSubmit={(e) => void submit(e)} noValidate>
          <Stack gap="xl">
            <div>
              <div className="auth-form-logo">
                <Logo size={36} />
              </div>
              <Title order={1} fz={28} lh="36px" fw={600} style={{ letterSpacing: '-0.02em' }}>
                Sign in to {PRODUCT_NAME}
              </Title>
            </div>

            {state.signedOut && !error && (
              <Alert variant="light" color="gray" icon={<IconLogout size={16} />} data-testid="signed-out">
                You signed out.
              </Alert>
            )}
            {error && (
              <Alert variant="light" color="red" icon={<IconAlertCircle size={16} />} data-testid="login-error" role="alert">
                {error}
              </Alert>
            )}

            <Stack gap="md">
              <TextInput
                label="Email"
                type="email"
                placeholder="you@example.com"
                autoComplete="username"
                autoFocus
                size="md"
                value={email}
                onChange={(e) => setEmail(e.currentTarget.value)}
                error={missing.email}
                data-testid="login-email"
              />
              <PasswordInput
                label="Password"
                placeholder="Your password"
                autoComplete="current-password"
                size="md"
                value={password}
                onChange={(e) => setPassword(e.currentTarget.value)}
                error={missing.password}
                data-testid="login-password"
              />
              <Checkbox
                label="Keep me signed in for 30 days"
                checked={remember}
                onChange={(e) => setRemember(e.currentTarget.checked)}
                data-testid="login-remember"
              />
            </Stack>

            <Button type="submit" size="md" fullWidth loading={busy} data-testid="login-submit">
              Sign in
            </Button>
          </Stack>
        </form>
      </main>
    </div>
  );
}
