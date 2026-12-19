import { useState } from 'react';
import Button from '../ui/Button.jsx';
import Panel from '../ui/Panel.jsx';
import PasswordField from '../ui/PasswordField.jsx';
import { changePassword } from '../../api/profile.js';
import getErrorMessage from '../../lib/apiError.js';

const PASSWORD_MIN_LENGTH = 8;

// Changing the password invalidates older sessions, so the API hands back a
// fresh token. Settings swaps it into the auth context to stay signed in here.
// A planner who first signed in with Google has no password yet: the same form
// then sets the first one, without asking for a current password.
export default function PasswordForm({ onSaved, notify, hasPassword = true }) {
  const [values, setValues] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  function handleChange(field) {
    return (event) => {
      setValues((current) => ({ ...current, [field]: event.target.value }));
      setErrors((current) => (current[field] ? { ...current, [field]: undefined } : current));
      if (formError) setFormError('');
    };
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;

    const nextErrors = {};
    if (hasPassword && !values.currentPassword) nextErrors.currentPassword = 'Enter your current password.';
    if (!values.newPassword) nextErrors.newPassword = 'Choose a new password.';
    else if (values.newPassword.length < PASSWORD_MIN_LENGTH) {
      nextErrors.newPassword = `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
    } else if (hasPassword && values.newPassword === values.currentPassword) {
      nextErrors.newPassword = 'Choose a password different from the current one.';
    }
    if (!values.confirmPassword) nextErrors.confirmPassword = 'Repeat the new password.';
    else if (values.confirmPassword !== values.newPassword) {
      nextErrors.confirmPassword = 'The two passwords do not match.';
    }

    setErrors(nextErrors);
    setFormError('');
    if (Object.keys(nextErrors).length) return;

    setSaving(true);

    try {
      const result = await changePassword(
        hasPassword
          ? { currentPassword: values.currentPassword, newPassword: values.newPassword }
          : { newPassword: values.newPassword }
      );
      onSaved(result.user, result.token);
      setValues({ currentPassword: '', newPassword: '', confirmPassword: '' });
      notify(
        hasPassword
          ? 'Your password is updated. Other sessions have been signed out.'
          : 'Your password is set. You can now sign in with email as well.'
      );
    } catch (error) {
      setFormError(
        getErrorMessage(
          error,
          hasPassword ? 'Could not change your password. Try again.' : 'Could not set your password. Try again.'
        )
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Panel
      id="password"
      title={hasPassword ? 'Password' : 'Set a password'}
      description={
        hasPassword
          ? 'Use at least 8 characters. Other devices will need to sign in again.'
          : 'You signed in with Google. Add a password to sign in with your email too.'
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {hasPassword ? (
          <PasswordField
            label="Current password"
            required
            value={values.currentPassword}
            onChange={handleChange('currentPassword')}
            error={errors.currentPassword}
            autoComplete="current-password"
          />
        ) : null}
        <PasswordField
          label="New password"
          required
          value={values.newPassword}
          onChange={handleChange('newPassword')}
          error={errors.newPassword}
          autoComplete="new-password"
        />
        <PasswordField
          label="Confirm new password"
          required
          value={values.confirmPassword}
          onChange={handleChange('confirmPassword')}
          error={errors.confirmPassword}
          autoComplete="new-password"
        />

        {formError ? (
          <p
            role="alert"
            className="rounded-field border border-danger/20 bg-danger/[0.05] px-3.5 py-2.5 text-[0.8rem] leading-snug text-danger"
          >
            {formError}
          </p>
        ) : null}

        <div className="flex justify-end pt-1">
          <Button type="submit" size="sm" loading={saving}>
            {hasPassword ? 'Change password' : 'Set password'}
          </Button>
        </div>
      </form>
    </Panel>
  );
}
