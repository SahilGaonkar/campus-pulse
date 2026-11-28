import { FunctionsHttpError } from '@supabase/supabase-js';
import { Link } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';

import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import type { Course, Department } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { SkeletonPills } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';

export default function Signup() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState('');
  const [course, setCourse] = useState('');
  const [semester, setSemester] = useState<number>();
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
        setCourses(courseResult.data);
        setCatalogState('ready');
      }
    });
    return () => { active = false; };
  }, [reload]);

  const departmentCourses = courses.filter(({ department_id }) => department_id === department);
  const selectedCourse = departmentCourses.find(({ id }) => id === course);

  const emailError = /^\S+@\S+\.\S+$/.test(email.trim()) ? '' : 'Enter a valid email address.';
  const nameError = name.trim() ? '' : 'Enter your full name.';
  const passwordError = password.length >= 8 ? '' : 'Use at least eight characters.';

  async function signup() {
    if (pending.current || catalogState !== 'ready' || accountCreated) return;
    setError('');
    setShowValidation(true);
    if (nameError || emailError || passwordError) return;
    if (!department) {
      setError('Select your department.');
      return;
    }
    if (!selectedCourse || !semester) {
      setError('Select your course and semester.');
      return;
    }

    pending.current = true;
    setBusy(true);
    try {
      const credentials = { email: email.trim(), password };
      const { data, error: registrationError } = await supabase.functions.invoke<{ ok: true }>('register-user', {
        body: {
          ...credentials, full_name: name.trim(), department_id: department, course_id: selectedCourse.id, semester,
        },
      });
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
    <CampusScreen auth title="Create account" description="Campus announcements, deadlines, and answers in one place.">
      {!accountCreated && <>
        <Field label="Full name" error={showValidation ? nameError : undefined} value={name} onChangeText={setName} autoComplete="name" maxLength={160} editable={!busy} />
        <Field label="Institutional email" error={showValidation ? emailError : undefined} value={email} onChangeText={setEmail}
          keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!busy} />
        <Field label="Password" error={showValidation ? passwordError : undefined} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" editable={!busy} />
        <FormMessage message="Faculty or Office Staff? Sign up first, then request staff verification in your Profile." />
        {catalogState === 'loading' && <SkeletonPills />}
        {catalogState === 'error' && <Submit label="Retry loading academic options" onPress={() => {
          setCatalogState('loading');
          setReload((count) => count + 1);
        }} />}
        {catalogState === 'ready' && (
          <Options label="Department">
            {departments.map(({ id, name: label }) => <Option key={id} label={label} selected={department === id} onPress={() => {
              if (department !== id) { setDepartment(id); setCourse(''); setSemester(undefined); }
            }} />)}
          </Options>
        )}
        {department !== '' && (departmentCourses.length ? (
          <Options label="Course">
            {departmentCourses.map(({ id, name: label }) => <Option key={id} label={label} selected={course === id} onPress={() => {
              if (course !== id) { setCourse(id); setSemester(undefined); }
            }} />)}
          </Options>
        ) : <FormMessage message="Choose a department that offers a course." />)}
        {selectedCourse && (
          <Options label="Semester">
            {Array.from({ length: selectedCourse.total_semesters }, (_, index) => index + 1).map((value) =>
              <Option key={value} label={String(value)} selected={semester === value} onPress={() => setSemester(value)} />)}
          </Options>
        )}
        <Submit label={busy ? 'Creating account…' : 'Continue →'} disabled={busy || catalogState !== 'ready'}
          onPress={() => void signup()} />
      </>}
      {error && <FormMessage message={error} error />}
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
