import { calendarFeedback } from '../../../../server/csfmmph/auto-season';

const idle = { launched: false, fixtures: 0, reason: '', rosterComplete: false };

describe('retour de génération du calendrier', () => {
  it('annonce les matchs générés', () => {
    expect(calendarFeedback({ ...idle, launched: true, fixtures: 90, rosterComplete: true }, 10)).toEqual({
      tone: 'ok',
      message: '10 participant(s) · calendrier généré : 90 matchs.',
    });
  });

  it('signale un effectif complet sans calendrier', () => {
    const feedback = calendarFeedback({ ...idle, rosterComplete: true, reason: 'droits insuffisants' }, 10);
    expect(feedback.tone).toBe('error');
    expect(feedback.message).toContain('calendrier n’a pas pu être généré');
    expect(feedback.message).toContain('droits insuffisants');
  });

  it('reste silencieux tant que l’effectif est incomplet', () => {
    expect(calendarFeedback({ ...idle, reason: '8/10 players.' }, 8)).toEqual({
      tone: 'ok',
      message: '8 participant(s) dans la sélection.',
    });
  });
});
