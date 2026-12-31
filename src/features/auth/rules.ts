export type FormMode = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

export function validateAuth(mode: FormMode, email: string, password = '', confirm = '') {
  const address = email.trim();
  if (mode !== 'reset' && (address.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) {
    return 'Enter a valid email address.';
  }
  if (mode === 'forgot' || mode === 'verify') return;
  if (!password) return 'Enter your password.';
  if (mode === 'login') return;
  if (password.trim().length < 6 || password.length > 128)
    return 'Use a password with 6 to 128 characters.';
  if (confirm !== password) return 'The passwords don’t match.';
}

export function codeOf(error: unknown) {
  return error && typeof error === 'object' && 'code' in error ? error.code : undefined;
}

export function errorMessage(error: unknown) {
  switch (codeOf(error)) {
    case 'invalid_credentials':
    case 'invalid_grant':
    case 'user_not_found':
      return 'Check your email and password and try again.';
    case 'email_not_confirmed':
      return 'Verify your email before logging in.';
    case 'weak_password':
      return 'That password does not meet the account security policy. Try a longer or less common password.';
    case 'same_password':
      return 'Choose a different password from the one you used before.';
    case 'over_email_send_rate_limit':
    case 'over_request_rate_limit':
      return 'Too many requests. Wait a moment and try again.';
    case 'email_exists':
    case 'user_already_exists':
      return 'Unable to register. Try logging in or resetting your password.';
    case '23505':
      return 'That username is taken. Try a different one.';
    case '23514':
      return 'Check your profile details and try again.';
    default:
      return 'Couldn’t complete that request. Check your connection and try again.';
  }
}

export function callbackCode(params: Record<string, string | string[] | undefined>) {
  const { code, sb_flow_id: flowId } = params;
  if (
    params.error ||
    params.error_code ||
    params.access_token ||
    params.refresh_token ||
    typeof code !== 'string' ||
    !/^[a-zA-Z0-9_-]{8,512}$/.test(code)
  )
    return null;
  if (flowId !== undefined && (typeof flowId !== 'string' || !/^[a-zA-Z0-9_-]{8,64}$/.test(flowId)))
    return null;
  return { code, flowId };
}
