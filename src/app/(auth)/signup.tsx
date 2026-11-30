import { FunctionsHttpError } from '@supabase/supabase-js';
import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';

import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { ALLOWED_STUDENT_COURSE_CODES, courseMaxYears, yearLabel } from '../../lib/campus';
import type { Course, Department } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { SkeletonPills } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';

type AccountType = 'student' | 'faculty' | 'office_staff' | 'admin';

export default function Signup() {
  const [accountType, setAccountType] = useState<AccountType>('student');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [course, setCourse] = useState('');
  const [year, setYear] = useState<number>();
  const [rollNumber, setRollNumber] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [courses, setCourses] = useState<Course[]>([]);
  const [catalogState, setCatalogState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [showValidation, setShowValidation] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const pending = useRef(false);

  useEffect(() => {
    let active = true;
    void Promise.all([
      supabase.from('departments').select('*').order('name'),
      supabase.from('courses').select('*').order('name'),
    ]).then(([departmentResult, courseResult]) => {
      if (!active) return;
      if (departmentResult.error || courseResult.error) setCatalogState('error');
      else {
        setDepartments(departmentResult.data);
        setCourses(courseResult.data.filter((c) => ALLOWED_STUDENT_COURSE_CODES.has(c.code)));
        setCatalogState('ready');
      }
    });
    return () => { active = false; };
  }, [reload]);

  const selectedCourse = courses.find(({ id }) => id === course);
  const maxYears = selectedCourse ? courseMaxYears(selectedCourse.code) : 0;

  const trimmedEmail = email.trim().toLowerCase();
  const emailFormatValid = /^\S+@\S+\.\S+$/.test(trimmedEmail);
  const emailDomainValid = trimmedEmail.endsWith('@unigoa.ac.in');
  const emailError = !trimmedEmail
    ? 'Enter your institutional email address.'
    : !emailFormatValid
    ? 'Enter a valid institutional email address.'
    : !emailDomainValid
    ? 'Registration restricted: Only institutional email addresses ending with @unigoa.ac.in are permitted.'
    : '';
  const nameError = name.trim() ? '' : 'Enter your full name.';
  const passwordError = password.length >= 8 ? '' : 'Use at least eight characters.';

  const rollNumberError = accountType === 'student' && !rollNumber.trim() ? 'Student roll number is compulsory.' : '';

  async function signup() {
    if (pending.current || catalogState !== 'ready' || accountCreated) return;
    setError('');
    setShowValidation(true);
    if (nameError || emailError || passwordError) return;

    if (accountType === 'student') {
      if (!selectedCourse || !year) {
        setError('Select your course and year.');
        return;
      }
      if (!rollNumber.trim()) {
        setError('Student roll number is compulsory.');
        return;
      }
    }

    pending.current = true;
    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      const body = accountType === 'student'
        ? {
            ...credentials,
            account_type: 'student',
            full_name: name.trim(),
            course_id: selectedCourse!.id,
            year,
            roll_number: rollNumber.trim() || undefined,
          }
        : {
            ...credentials,
            account_type: accountType,
            full_name: name.trim(),
          };

      const { data, error: registrationError } = await supabase.functions.invoke<{ ok: true }>('register-user', { body });
      if (registrationError instanceof FunctionsHttpError) {
        const response = await registrationError.context.json().catch(() => null);
        setError(typeof response?.error === 'string' ? response.error : 'Registration could not be completed. Try again.');
        return;
      }
      if (registrationError || data?.ok !== true) {
        setError('Registration could not be completed. Try again.');
        return;
      }

      setAccountCreated(true);
      const result = await supabase.auth.signInWithPassword(credentials);
      if (result.error || !result.data.session) setError('Your account was created. Select Sign in to continue.');
    } catch {
      setError('Something went wrong. If your account was created, select Sign in.');
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <CampusScreen auth title="Create account" description="Campus announcements, subject classrooms, deadlines, and answers in one place.">
      {!accountCreated && <>
        <Options label="I am registering as">
          <Option label="Student" selected={accountType === 'student'} onPress={() => {
            setAccountType('student');
            setError('');
          }} />
          <Option label="Faculty" selected={accountType === 'faculty'} onPress={() => {
            setAccountType('faculty');
            setError('');
          }} />
          <Option label="Office Staff" selected={accountType === 'office_staff'} onPress={() => {
            setAccountType('office_staff');
            setError('');
          }} />
          <Option label="Admin" selected={accountType === 'admin'} onPress={() => {
            setAccountType('admin');
            setError('');
          }} />
        </Options>

        <Field label="Full name" error={showValidation ? nameError : undefined} value={name} onChangeText={setName} autoComplete="name" maxLength={160} editable={!busy} />
        <Field
          label="Institutional Email (@unigoa.ac.in)"
          error={showValidation ? emailError : undefined}
          value={email}
          onChangeText={setEmail}
          placeholder="yourname@unigoa.ac.in"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          editable={!busy}
        />
        <Field label="Password" error={showValidation ? passwordError : undefined} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" editable={!busy} />

        {catalogState === 'loading' && <SkeletonPills />}
        {catalogState === 'error' && <Submit label="Retry loading academic options" onPress={() => {
          setCatalogState('loading');
          setReload((count) => count + 1);
        }} />}

        {catalogState === 'ready' && accountType === 'student' && <>
          <FormMessage message="Students activate immediately upon registration." />
          <Options label="Course">
            {courses.map(({ id, name: label }) => (
              <Option key={id} label={label} selected={course === id} onPress={() => {
                if (course !== id) { setCourse(id); setYear(undefined); }
              }} />
            ))}
          </Options>
          {selectedCourse && (
            <>
              <Options label="Year">
                {Array.from({ length: maxYears }, (_, index) => index + 1).map((value) => (
                  <Option key={value} label={yearLabel(value)} selected={year === value} onPress={() => setYear(value)} />
                ))}
              </Options>
              <Field
                label="Student Roll Number *"
                error={showValidation ? rollNumberError : undefined}
                placeholder="e.g. 2305"
                value={rollNumber}
                onChangeText={setRollNumber}
                maxLength={40}
                editable={!busy}
              />
            </>
          )}
        </>}

        {catalogState === 'ready' && accountType === 'admin' && (
          <FormMessage message="New Administrator accounts require verification and approval from an existing System Administrator before access is activated." />
        )}
        {catalogState === 'ready' && (accountType === 'faculty' || accountType === 'office_staff') && (
          <FormMessage message="Standard faculty and staff roles are granted the same baseline institutional access scope. Your account will be submitted to the Admin approval queue." />
        )}

        <Submit label={busy ? 'Creating account…' : accountType === 'student' ? 'Create student account →' : 'Submit access request →'}
          disabled={busy || catalogState !== 'ready'} onPress={() => void signup()} />
      </>}
      {error ? <FormMessage message={error} error /> : null}
      <Link href="/login" asChild>
        <BouncyPressable accessibilityRole="link" style={formStyles.authLinkTarget}>
          <Text style={formStyles.authLinkText}>
            <Text style={formStyles.body}>Already have an account? </Text>
            <Text style={formStyles.link}>Sign in</Text>
          </Text>
        </BouncyPressable>
      </Link>
    </CampusScreen>
  );
}
