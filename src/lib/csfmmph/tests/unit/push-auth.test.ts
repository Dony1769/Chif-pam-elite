import { pushAuthorizationLabel, pushDispatchTokens, pushTokenFromHeader, pushTokenMatches } from '../../push-auth';

const ENV = { PUSH_API_TOKEN: 'jeton-api', CRON_SECRET: 'jeton-cron' } as unknown as NodeJS.ProcessEnv;

describe('jeton de diffusion push', () => {
  it('accepte toute variable configurée, sans en éclipser une autre', () => {
    expect(pushDispatchTokens(ENV)).toEqual(['jeton-api', 'jeton-cron']);
    expect(pushTokenMatches('jeton-cron', pushDispatchTokens(ENV))).toBe(true);
    expect(pushTokenMatches('jeton-api', pushDispatchTokens(ENV))).toBe(true);
  });

  it('ignore les valeurs vides', () => {
    expect(pushDispatchTokens({ PUSH_API_TOKEN: '  ', CRON_SECRET: '' } as unknown as NodeJS.ProcessEnv)).toEqual([]);
  });

  it('refuse un jeton absent ou différent', () => {
    const tokens = pushDispatchTokens(ENV);
    expect(pushTokenMatches(null, tokens)).toBe(false);
    expect(pushTokenMatches('', tokens)).toBe(false);
    expect(pushTokenMatches('jeton-faux', tokens)).toBe(false);
    expect(pushTokenMatches('jeton-cro', tokens)).toBe(false);
    expect(pushTokenMatches('jeton-cron', [])).toBe(false);
  });

  it('lit l’en-tête Bearer comme un jeton brut', () => {
    expect(pushTokenFromHeader('Bearer jeton-cron')).toBe('jeton-cron');
    expect(pushTokenFromHeader('jeton-cron')).toBe('jeton-cron');
    expect(pushTokenFromHeader(null)).toBe('');
  });

  it('nomme les variables qui protègent la route', () => {
    expect(pushAuthorizationLabel(ENV)).toBe('PUSH_API_TOKEN et CRON_SECRET');
    expect(pushAuthorizationLabel({ CRON_SECRET: 'x' } as unknown as NodeJS.ProcessEnv)).toBe('CRON_SECRET');
    expect(pushAuthorizationLabel({} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});
