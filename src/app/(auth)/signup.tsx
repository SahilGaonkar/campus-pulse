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

type AccountType = 'student' | 'faculty' | 'office_staff';

export default function Signup() {
  const [accountType, setAccountType] = useState<AccountType>('student');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [course, setCourse] = useState('');
  const [year, setYear] = useState<number>();
  const [department, setDepartment] = useState('');
  const [staffId, setStaffId] = useState('');
  const [designation, setDesignation] = useState('');
  const [scopeDetails, setScopeDetails] = useState('');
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

  const emailError = /^\S+@\S+\.\S+$/.test(email.trim()) ? '' : 'Enter a valid email address.';
  const nameError = name.trim() ? '' : 'Enter your full name.';
  const passwordError = password.length >= 8 ? '' : 'Use at least eight characters.';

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
    } else {
      if (!department || !staffId.trim() || !designation.trim() || !scopeDetails.trim()) {
        setError('Select your department and enter your staff ID, designation, and requested access scope.');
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
          }
        : {
            ...credentials,
            account_type: accountType,
            full_name: name.trim(),
            department_id: department,
            staff_id: staffId.trim(),
            designation: designation.trim(),
            scope_details: scopeDetails.trim(),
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
        </Options>

        <Field label="Full name" error={showValidation ? nameError : undefined} value={name} onChangeText={setName} autoComplete="name" maxLength={160} editable={!busy} />
        <Field label="Institutional email" error={showValidation ? emailError : undefined} value={email} onChangeText={setEmail}
          keyboardType="email-address" autoCapitalize="none" autoComplete="email" editable={!busy} />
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
            <Options label="Year">
              {Array.from({ length: maxYears }, (_, index) => index + 1).map((value) => (
                <Option key={value} label={yearLabel(value)} selected={year === value} onPress={() => setYear(value)} />
              ))}
            </Options>
          )}
        </>}

        {catalogState === 'ready' && accountType !== 'student' && <>
          <FormMessage message="Staff requests are routed to the Admin approval queue. Publishing actions remain restricted until approved." />
          <Options label="Department">
            {departments.map(({ id, name: label }) => (
              <Option key={id} label={label} selected={department === id} onPress={() => setDepartment(id)} />
            ))}
          </Options>
          <Field label="Institutional Staff / Faculty ID" value={staffId} onChangeText={setStaffId} maxLength={160} editable={!busy} />
          <Field label="Designation" placeholder={accountType === 'faculty' ? 'e.g. Assistant Professor' : 'e.g. Examination Coordinator'}
            value={designation} onChangeText={setDesignation} maxLength={160} editable={!busy} />
          <Field label="Requested level / department / role scope"
            placeholder="Specify the subjects, batches, or office scope you need access to"
            value={scopeDetails} onChangeText={setScopeDetails} multiline maxLength={500} editable={!busy} />
        </>}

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
