import { CsfActionStop, runAction, stop } from '../../action-result';

describe('action result helpers', () => {
  it('renvoie un succès par défaut quand l’action ne signale rien', async () => {
    const result = await runAction(async () => {});
    expect(result).toEqual({ ok: true, message: 'Opération enregistrée.' });
  });

  it('convertit un stop de succès en résultat avec le chemin de retour', async () => {
    const result = await runAction(async () => {
      stop('/csfmmph/admin', 'ok', 'Championnat créé.');
    });
    expect(result).toEqual({ ok: true, message: 'Championnat créé.', path: '/csfmmph/admin' });
  });

  it('convertit un stop d’erreur en résultat non bloquant', async () => {
    const result = await runAction(async () => {
      stop('/csfmmph/admin/championships/abc', 'error', 'Droits insuffisants.');
    });
    expect(result).toEqual({
      ok: false,
      message: 'Droits insuffisants.',
      path: '/csfmmph/admin/championships/abc',
    });
  });

  it('applique les messages par défaut', async () => {
    const ok = await runAction(async () => stop('/x', 'ok'));
    const ko = await runAction(async () => stop('/x', 'error'));
    expect(ok.message).toBe('Opération enregistrée.');
    expect(ko.message).toBe('Opération impossible.');
  });

  it('laisse remonter les autres erreurs (redirections Next)', async () => {
    const redirectError = new Error('NEXT_REDIRECT');
    await expect(runAction(async () => { throw redirectError; })).rejects.toBe(redirectError);
  });

  it('ne confond pas une erreur métier avec une redirection', () => {
    const error = new CsfActionStop({ ok: false, message: 'x', path: '/y' });
    expect(error).toBeInstanceOf(Error);
    expect(error.result).toEqual({ ok: false, message: 'x', path: '/y' });
  });
});
