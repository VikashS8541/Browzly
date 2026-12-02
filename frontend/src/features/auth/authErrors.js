/** Map Appwrite / network errors to messages that are safe and useful to show users. */
export function friendlyAuthError(err) {
  if (!err) return 'Something went wrong. Please try again.'
  if (err instanceof TypeError || /network|failed to fetch/i.test(err.message || '')) {
    return 'Cannot reach Appwrite. Check your connection and try again.'
  }
  switch (err.type) {
    case 'user_invalid_credentials':
      return 'Incorrect email or password.'
    case 'user_already_exists':
    case 'user_email_already_exists':
      return 'An account with this email already exists. Try signing in.'
    case 'user_blocked':
      return 'This account has been disabled.'
    case 'password_recently_used':
      return 'Choose a password you have not used recently.'
    case 'password_personal_data':
      return 'Your password must not contain your name or email.'
    case 'user_invalid_token':
    case 'user_token_expired':
      return 'This link is invalid or has expired. Request a new one.'
    case 'user_session_already_exists':
      return 'You are already signed in.'
    case 'general_rate_limit_exceeded':
      return 'Too many attempts. Please wait a minute and try again.'
    default:
  }
  if (err.code === 429) return 'Too many attempts. Please wait a minute and try again.'
  if (err.code === 401) return 'Your session has expired. Please sign in again.'
  return err.message || 'Something went wrong. Please try again.'
}
