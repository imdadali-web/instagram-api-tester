import { useState } from 'react';
import { login } from '../services/apiClient.js';
import { BrandMark } from '../components/ui/Icons.jsx';
import { Badge, Button, Card, FieldLabel, Input } from '../components/ui/Primitives.jsx';

export default function LoginPage({ onLoginSuccess, serverMode }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const res = await login({ username, password });
      onLoginSuccess(res.data);
    } catch (err) {
      setError(err.message || 'Sign-in failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] p-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <BrandMark className="h-11 w-11" />
          <h1 className="mt-4 text-2xl font-semibold tracking-[-0.02em] text-[#111827]">
            Welcome to Social Studio
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Sign in to manage connected channels and scheduled posts
          </p>
        </div>

        <Card padding="p-7">
          <div className="mb-5 flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-4">
            <span className="text-xs font-semibold uppercase tracking-wide text-[#64748B]">
              Workspace Sign In
            </span>
            {serverMode && (
              <Badge variant={serverMode === 'mock' ? 'warning' : 'success'} dot>
                {serverMode === 'mock' ? 'Mock Mode' : 'Live Mode'}
              </Badge>
            )}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <FieldLabel htmlFor="username">Admin Username</FieldLabel>
              <Input
                id="username"
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="mt-1.5"
              />
            </div>

            <div>
              <FieldLabel htmlFor="password">Password</FieldLabel>
              <Input
                id="password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-sm text-[#991B1B]"
              >
                {error}
              </div>
            )}

            <Button type="submit" variant="primary" size="lg" disabled={isSubmitting} className="w-full">
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
