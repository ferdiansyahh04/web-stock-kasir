// SEC6: helper logout terpadu.
//   1. Hit /auth/logout → server revoke refresh token + clear cookie.
//   2. Reset store auth (drop access token + user + tenant).
//   3. Navigation diserahkan ke caller.

import api from './api';
import { useAuth } from '../store/auth';

export async function logout() {
  try {
    await api.post('/auth/logout');
  } catch {
    // Server unreachable saat logout — tidak fatal. State client tetap di-clear.
  } finally {
    useAuth.getState().reset();
  }
}
