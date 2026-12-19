export type TcknValidationError = 'required' | 'format' | 'checksum';

export function validateTckn(value: string): TcknValidationError | null {
  if (value.length === 0) {
    return 'required';
  }

  if (!/^[1-9][0-9]{10}$/.test(value)) {
    return 'format';
  }

  const digits = Array.from(value, Number);
  const oddSum = digits[0] + digits[2] + digits[4] + digits[6] + digits[8];
  const evenSum = digits[1] + digits[3] + digits[5] + digits[7];
  const expectedTenth = (((oddSum * 7 - evenSum) % 10) + 10) % 10;
  const expectedEleventh = digits.slice(0, 10).reduce((sum, digit) => sum + digit, 0) % 10;

  return digits[9] === expectedTenth && digits[10] === expectedEleventh ? null : 'checksum';
}

export function getTcknRouteRedirect(
  pathname: string,
  authStatus: 'initializing' | 'authenticated' | 'unauthenticated',
  tcknRegistered: boolean,
): '/tckn-registration' | '/health-profile' | '/welcome' | null {
  if (authStatus === 'initializing') {
    return null;
  }
  if (authStatus === 'unauthenticated') {
    return '/welcome';
  }
  if (pathname === '/health-profile' && !tcknRegistered) {
    return '/tckn-registration';
  }
  if (pathname === '/tckn-registration' && tcknRegistered) {
    return '/health-profile';
  }
  return null;
}

export function getProfileNavigationRoute(
  tcknRegistered: boolean,
): '/health-profile' | '/tckn-registration' {
  return tcknRegistered ? '/health-profile' : '/tckn-registration';
}
