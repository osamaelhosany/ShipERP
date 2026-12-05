import React, { useState } from 'react';
import { User, CompanyBrand } from '../types/erp';
import { hashPassword } from '../services/db';
import { Ship, Lock, Mail } from 'lucide-react';
import { DEMO_MODE } from '../utils/demo';

interface LoginScreenProps {
  users: User[];
  brand?: Partial<CompanyBrand>;
  onLoginSuccess: (user: User) => void;
  onUpdateUserPassword: (userId: string, newHash: string) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  users,
  brand,
  onLoginSuccess,
  onUpdateUserPassword,
}) => {
  const [email, setEmail] = useState(DEMO_MODE ? 'admin@shiperp.local' : '');
  const [password, setPassword] = useState(DEMO_MODE ? 'Admin@123' : '');
  const [error, setError] = useState('');
  const [mustChangePassword, setMustChangePassword] = useState<User | null>(null);
  const [newPassword, setNewPassword] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const targetEmail = email.trim().toLowerCase();
    const user = users.find((u) => u.email.toLowerCase() === targetEmail);

    if (!user || !user.active) {
      setError('Invalid email or inactive user account.');
      return;
    }

    const hashedInput = await hashPassword(password);
    if (user.pass !== hashedInput) {
      setError('Email or password is incorrect.');
      return;
    }

    if (user.must_change) {
      setMustChangePassword(user);
      return;
    }

    onLoginSuccess(user);
  };

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mustChangePassword) return;

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters long.');
      return;
    }

    const newHash = await hashPassword(newPassword);
    onUpdateUserPassword(mustChangePassword.id, newHash);
    const updatedUser = { ...mustChangePassword, pass: newHash, must_change: false };
    setMustChangePassword(null);
    onLoginSuccess(updatedUser);
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-4 bg-[var(--bg)] text-[var(--ink)]">
      <div className="w-full max-w-md bg-[var(--sf)] border border-[var(--ln)] rounded-3xl p-8 shadow-2xl">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-7">
          {brand?.logo ? (
            <img
              src={brand.logo}
              alt={brand.name || 'ShipERP'}
              className="h-16 max-w-[200px] object-contain mb-3 rounded"
            />
          ) : (
            <div className="w-16 h-16 rounded-2xl bg-[var(--ac)] text-[var(--onac)] flex items-center justify-center shadow-lg mb-4">
              <Ship className="w-9 h-9" />
            </div>
          )}
          <h1 className="text-2xl font-black tracking-tight text-[var(--ink)] m-0">
            {brand?.name || 'ShipERP'}
          </h1>
          <p className="text-sm text-[var(--mut)] mt-1">
            {brand?.tag || 'Liner and charter operations, documents and finance in one place.'}
          </p>
        </div>

        {mustChangePassword ? (
          /* Password reset prompt for first login */
          <form onSubmit={handleSaveNewPassword} className="space-y-4">
            <div className="p-3 rounded-xl bg-[var(--ac2)]/15 border border-[var(--ac2)]/30 text-xs text-[var(--ac2)] font-semibold">
              Please set a new password for security before accessing your workstation.
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mut)] mb-1">
                New Password (8+ characters)
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-3 text-[var(--mut)]" />
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ac)]"
                  placeholder="Enter secure password"
                  required
                  minLength={8}
                />
              </div>
            </div>

            {error && <p className="text-xs font-medium text-[var(--rd)]">{error}</p>}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl font-bold text-sm bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-[0.99] transition-all shadow-md"
            >
              Save New Password & Enter
            </button>
          </form>
        ) : (
          /* Sign In Form */
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[var(--mut)] mb-1">
                Work Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3 top-3 text-[var(--mut)]" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ac)]"
                  placeholder="admin@shiperp.local"
                  required
                  autoComplete="username"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--mut)] mb-1">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3 top-3 text-[var(--mut)]" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-[var(--ln)] bg-[var(--sf)] text-[var(--ink)] focus:outline-none focus:ring-2 focus:ring-[var(--ac)]"
                  placeholder="Password"
                  required
                  autoComplete="current-password"
                />
              </div>
            </div>

            {error && (
              <div className="p-2.5 rounded-xl bg-[var(--rd)]/15 border border-[var(--rd)]/30 text-xs font-semibold text-[var(--rd)]">
                {error}
              </div>
            )}

            <button
              type="submit"
              className="w-full py-2.5 rounded-xl font-bold text-sm bg-[var(--ac)] text-[var(--onac)] hover:brightness-105 active:scale-[0.99] transition-all shadow-md cursor-pointer"
            >
              Sign In to Workstation
            </button>

            {DEMO_MODE && (
            <div className="mt-4 p-3 rounded-xl border border-[var(--ln)] bg-[var(--ln)]/20 text-xs text-[var(--mut)] space-y-1">
              <p className="font-semibold text-[var(--ink)]">Demo sign-ins (click to fill):</p>
              {[
                ['Admin, all dashboards', 'admin@shiperp.local', 'Admin@123'],
                ['Operations', 'ops@shiperp.local', 'Ops@123'],
                ['Accounting & finance', 'finance@shiperp.local', 'Finance@123'],
                ['HR', 'hr@shiperp.local', 'Hr@123'],
              ].map(([label, em, pw]) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setEmail(em);
                    setPassword(pw);
                  }}
                  className="w-full flex flex-wrap justify-between gap-x-2 text-left hover:text-[var(--ink)] cursor-pointer"
                >
                  <span>{label}</span>
                  <span>
                    <code className="bg-black/10 px-1 py-0.5 rounded text-[var(--ink)]">{em}</code>{' '}
                    <code className="bg-black/10 px-1 py-0.5 rounded text-[var(--ink)]">{pw}</code>
                  </span>
                </button>
              ))}
              <p className="text-[10px] text-[var(--mut)] pt-1">All data persists in local browser storage.</p>
            </div>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
