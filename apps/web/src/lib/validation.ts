export interface SignupForm {
  display_name: string;
  username: string;
  email: string;
  team: string;
  password: string;
  confirm: string;
}

/** Same rules as the server, so people see problems before they submit. */
export function validateSignup(f: SignupForm): Partial<Record<keyof SignupForm, string>> {
  const e: Partial<Record<keyof SignupForm, string>> = {};
  if (f.display_name.trim().length < 2) e.display_name = 'Enter your full name.';
  if (f.username.trim().length < 3) e.username = 'Use at least 3 characters.';
  else if (!/^[A-Za-z0-9._-]+$/.test(f.username.trim())) e.username = 'Use letters, numbers, dots, dashes or underscores only.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) e.email = 'Enter a valid email address.';
  if (f.password.length < 8) e.password = 'Use at least 8 characters.';
  else if (!/[A-Za-z]/.test(f.password) || !/[0-9]/.test(f.password)) e.password = 'Use at least one letter and one number.';
  if (f.confirm !== f.password) e.confirm = 'The passwords do not match.';
  return e;
}

export function passwordStrength(pw: string): { label: string; score: number } {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Za-z]/.test(pw) && /[0-9]/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw) || /[A-Z]/.test(pw)) s++;
  return { score: s, label: ['Too short', 'Weak', 'Fair', 'Good', 'Strong'][s] };
}
