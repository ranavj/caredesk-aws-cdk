import { Service, computed, signal } from '@angular/core';
import { confirmSignIn, fetchAuthSession, signIn, signOut } from 'aws-amplify/auth';

export interface CurrentUser {
  email: string;
  groups: string[];
}

export type SignInResult = 'DONE' | 'MFA_REQUIRED';

/** All Cognito sign-in logic in one place; components only read the signals. */
@Service()
export class AuthService {
  private readonly userState = signal<CurrentUser | null>(null);
  readonly user = this.userState.asReadonly();
  readonly isSignedIn = computed(() => this.userState() !== null);
  readonly isAdmin = computed(() => this.userState()?.groups.includes('admin') ?? false);
  readonly isStaff = computed(() => this.userState()?.groups.includes('staff') ?? false);

  /** Step 1: email + password (SRP, the password itself never goes over the network). */
  async signIn(email: string, password: string): Promise<SignInResult> {
    const { isSignedIn, nextStep } = await signIn({ username: email, password });
    if (isSignedIn) {
      await this.loadUser();
      return 'DONE';
    }
    if (nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_TOTP_CODE') return 'MFA_REQUIRED';
    throw new Error(`Unsupported sign-in step: ${nextStep.signInStep}`);
  }

  /** Step 2: the 6-digit code from the authenticator app. */
  async confirmMfa(code: string): Promise<void> {
    const { isSignedIn, nextStep } = await confirmSignIn({ challengeResponse: code });
    if (!isSignedIn) throw new Error(`Unexpected step after MFA: ${nextStep.signInStep}`);
    await this.loadUser();
  }

  async signOut(): Promise<void> {
    await signOut();
    this.userState.set(null);
  }

  /** Reads the current session (if any) and updates the user signal. Also used on app start. */
  async loadUser(): Promise<void> {
    const session = await fetchAuthSession();
    const claims = session.tokens?.idToken?.payload;
    if (!claims) {
      this.userState.set(null);
      return;
    }
    this.userState.set({
      email: String(claims['email'] ?? ''),
      groups: (claims['cognito:groups'] as string[] | undefined) ?? [],
    });
  }
}