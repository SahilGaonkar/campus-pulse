import { Link } from 'expo-router';
import { useRef, useState } from 'react';
import { Text } from 'react-native';

import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { supabase } from '../../lib/supabase';
import { CampusScreen } from '../../components/ui/CampusScreen';

type LoginRole = 'student' | 'faculty' | 'office_staff' | 'admin';

const roleHints: Record<LoginRole, string> = {
  student: 'Access your enrolled subject classrooms, campus feed, and calendar.',
  faculty: 'Manage subject classrooms, deadlines, and course updates.',
  office_staff: 'Publish campus-wide notices and triage student queries.',
  admin: 'Manage users, review requests, triage queries, and supervise campus operations.',
};

export default function Login() {
  const [role, setRole] = useState<LoginRole>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showValidation, setShowValidation] = useState(false);
  const pending = useRef(false);

  const trimmedEmail = email.trim().toLowerCase();
  const emailFormatValid = /^\S+@\S+\.\S+$/.test(trimmedEmail);
  const emailDomainValid = trimmedEmail.endsWith('@unigoa.ac.in');
  const emailError = !trimmedEmail
    ? 'Enter your institutional email address.'
    : !emailFormatValid
    ? 'Enter a valid email format (e.g. name@unigoa.ac.in).'
    : !emailDomainValid
    ? 'Access restricted: Only Goa University email addresses ending with @unigoa.ac.in are permitted.'
    : '';
  const passwordError = password ? '' : 'Enter your password.';

  async function signIn() {
    if (pending.current) return;
    setError('');
    setShowValidation(true);
    if (emailError || passwordError) return;
    pending.current = true;
    setBusy(true);
    try {
      const result = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw result.error;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Sign-in could not be completed. Try again.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <CampusScreen auth title="Sign in" description="Campus announcements, subject classrooms, deadlines, and answers in one place.">
      <Options label="Sign in as">
        <Option label="Student" selected={role === 'student'} onPress={() => setRole('student')} />
        <Option label="Faculty" selected={role === 'faculty'} onPress={() => setRole('faculty')} />
        <Option label="Office Staff" selected={role === 'office_staff'} onPress={() => setRole('office_staff')} />
        <Option label="Admin" selected={role === 'admin'} onPress={() => setRole('admin')} />
      </Options>
      <FormMessage message={roleHints[role]} />
      <Field
        label="Institutional Email (@unigoa.ac.in)"
        error={showValidation ? emailError : undefined}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoComplete="email"
        placeholder="yourname@unigoa.ac.in"
        keyboardType="email-address"
        editable={!busy}
      />
      <Field label="Password" error={showValidation ? passwordError : undefined} value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password"
        onSubmitEditing={signIn} editable={!busy} />
      <Submit label={busy ? 'Please wait…' : 'Sign in'} onPress={signIn} disabled={busy} />
      {error ? <FormMessage message={error} error /> : null}
      <Link href="/signup" asChild>
        <BouncyPressable accessibilityRole="link" style={formStyles.authLinkTarget}>
          <Text style={formStyles.authLinkText}>
            <Text style={formStyles.body}>New to CampusPulse? </Text>
            <Text style={formStyles.link}>Create account</Text>
          </Text>
        </BouncyPressable>
      </Link>
    </CampusScreen>
  );
}
