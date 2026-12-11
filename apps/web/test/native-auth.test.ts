import { describe, expect, it } from 'vitest';
import {
  isSignInCancelled,
  nativeCredential,
  nativeSignInProviders,
  withAndroidGoogleCancellation,
} from '../src/lib/nativeAuth';

const BOTH = { google: true, appleNative: true, googleWebClientId: 'web.apps.googleusercontent.com' };
const IOS_ID = 'ios.apps.googleusercontent.com';

describe('Google and Apple sign-in in the app', () => {
  it('shows only the providers that work on this phone', () => {
    expect(nativeSignInProviders('android', BOTH, '')).toEqual(['google']);
    expect(nativeSignInProviders('ios', BOTH, IOS_ID)).toEqual(['apple', 'google']);
    // iOS Google needs the app's own client id built in.
    expect(nativeSignInProviders('ios', BOTH, '')).toEqual(['apple']);
    expect(nativeSignInProviders('ios', BOTH, 'invalid app id')).toEqual(['apple']);
    // No web client id from the server: no Google anywhere.
    expect(nativeSignInProviders('android', { google: true }, '')).toEqual([]);
    // On iOS, Google is offered only beside Apple (App Store rule 4.8).
    expect(nativeSignInProviders('ios', { ...BOTH, appleNative: false }, IOS_ID)).toEqual([]);
    expect(nativeSignInProviders('web', BOTH, IOS_ID)).toEqual([]);
    expect(nativeSignInProviders('android', {}, IOS_ID)).toEqual([]);
  });

  it('takes the one-time code, and Apple first-sign-in name, from the plugin answer', () => {
    expect(
      nativeCredential('google', {
        provider: 'google',
        result: { responseType: 'offline', serverAuthCode: '4/0AbCdEfGh' },
      }),
    ).toEqual({ code: '4/0AbCdEfGh' });
    // An online-mode answer carries no code for the server.
    expect(nativeCredential('google', { result: { responseType: 'online', idToken: 'x.y.z' } })).toBeNull();
    expect(
      nativeCredential('google', { result: { responseType: 'offline', serverAuthCode: 'short' } }),
    ).toBeNull();

    expect(
      nativeCredential('apple', {
        result: {
          authorizationCode: 'c0de-from-apple',
          accessToken: null,
          profile: { user: '001', email: null, givenName: ' נועה ', familyName: 'כהן' },
        },
      }),
    ).toEqual({ code: 'c0de-from-apple', name: 'נועה כהן' });
    // Later sign-ins: Apple sends no name.
    expect(
      nativeCredential('apple', {
        result: { authorizationCode: 'c0de-from-apple', profile: { givenName: null, familyName: null } },
      }),
    ).toEqual({ code: 'c0de-from-apple' });
    // Legacy mode puts the code in accessToken; we never use that mode, so it is not accepted.
    expect(nativeCredential('apple', { result: { accessToken: { token: 'c0de-from-apple' } } })).toBeNull();
    expect(nativeCredential('apple', null)).toBeNull();
  });

  it('treats a closed sign-in screen as no error', () => {
    expect(isSignInCancelled({ code: 'USER_CANCELLED', message: 'cancelled' })).toBe(true);
    expect(isSignInCancelled(new Error('network'))).toBe(false);
    expect(isSignInCancelled(null)).toBe(false);
  });

  it('handles Android cancellation before the plugin reports a generic authorization failure', async () => {
    const events = new EventTarget();
    const login = withAndroidGoogleCancellation(events, async () => {
      events.dispatchEvent(new Event('9line:google-sign-in-cancelled'));
      throw new Error('Cannot get authorization result');
    });
    await expect(login).rejects.toMatchObject({ code: 'USER_CANCELLED' });
  });

  it('preserves Android login results and provider errors', async () => {
    const events = new EventTarget();
    await expect(withAndroidGoogleCancellation(events, async () => 'server code')).resolves.toBe(
      'server code',
    );
    await expect(
      withAndroidGoogleCancellation(events, async () => {
        throw new Error('invalid configuration');
      }),
    ).rejects.toThrow('invalid configuration');
  });
});
