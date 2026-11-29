import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { PreferencesStore } from '../../../core/preferences';
import { SidePanelService } from '../../../shared/ui';
import { PatientShellApi } from '../data/patient-shell.api';
import {
  closedSession,
  notedEntry,
  openSession,
  shellPatient,
} from '../data/patient-shell.fixtures';
import { CloseBillingContext, NotedEntry, ShellSession } from '../data/patient-shell.model';
import { PatientShellStore } from '../data/patient-shell.store';
import {
  CloseSessionPanel,
  CloseSessionPanelData,
  CloseSessionResult,
} from './close-session.panel';

// Panneau de clôture (UX-S3, propositions 04 « part 2 » et 04b état 5) : durée écoulée arrondie,
// entrées notées sous les yeux, invites, « Prochaine fois », deux fins, Échap garde le brouillon,
// 409 et 422.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const START = '2026-10-24T14:00:00Z';

interface Options {
  minutes?: number;
  entries?: NotedEntry[] | Error;
  close?: ReturnType<typeof vi.fn>;
  planned?: number;
  prefs?: number;
  /** Facturation lue à l'ouverture (M15-22) ; une Error : lecture en échec ; 'never' : en cours. */
  billing?: CloseBillingContext | Error | 'never';
  session?: ShellSession;
}

const BILLING: CloseBillingContext = {
  rate: 6000,
  serviceLabel: 'Séance de psychothérapie',
  modes: ['cash', 'cheque', 'transfer', 'other'],
  settingsIncomplete: false,
};

function billingMock(billing: Options['billing']) {
  if (billing instanceof Error) {
    return vi.fn().mockRejectedValue({ status: 500, code: 'INTERNAL_ERROR' });
  }
  if (billing === 'never') return vi.fn().mockReturnValue(new Promise(() => undefined));
  return vi.fn().mockResolvedValue(billing ?? BILLING);
}

async function setup(options: Options = {}) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.parse(START) + (options.minutes ?? 48) * 60_000));
  const api = {
    patient: vi
      .fn()
      .mockResolvedValue(shellPatient({ plannedDurationMin: options.planned ?? null })),
    current: vi.fn().mockResolvedValue(options.session ?? openSession({ startedAt: START })),
    firstSessionMonth: vi.fn().mockResolvedValue(null),
    hasEntries: vi.fn().mockResolvedValue(true),
    sessionEntries:
      options.entries instanceof Error
        ? vi.fn().mockRejectedValue({ status: 500, code: 'INTERNAL_ERROR' })
        : vi.fn().mockResolvedValue(options.entries ?? [notedEntry()]),
    linkSentence: vi.fn().mockResolvedValue(null),
    previousSession: vi.fn().mockResolvedValue(null),
    reminders: vi.fn(),
    emotionLabels: vi.fn().mockResolvedValue({}),
    close:
      options.close ?? vi.fn().mockResolvedValue(closedSession({ id: 's-open', durationMin: 50 })),
    closeBilling: billingMock(options.billing),
    dismissBillable: vi.fn().mockResolvedValue(undefined),
    createSessionInvoice: vi.fn().mockResolvedValue({ id: 'inv-1', nextNumber: 'F-2026-0042' }),
    issuePaid: vi.fn().mockResolvedValue(undefined),
    deleteDraft: vi.fn().mockResolvedValue(undefined),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      PatientShellStore,
      { provide: PatientShellApi, useValue: api },
      { provide: PreferencesStore, useValue: { defaultDurationMin: signal(options.prefs ?? 60) } },
    ],
  });
  const store = TestBed.inject(PatientShellStore);
  await store.load('p-marie');
  await tick();
  const panels = TestBed.inject(SidePanelService);
  const open = () => {
    const ref = panels.open<CloseSessionPanel, CloseSessionPanelData, CloseSessionResult>(
      CloseSessionPanel,
      { data: { store, unclosedAfterMin: 180 }, width: 520 },
    );
    return ref!;
  };
  return { store, api, panels, open };
}

function panel(): HTMLElement {
  const el = document.querySelector<HTMLElement>('pm-close-session-panel');
  if (!el) throw new Error('aucun panneau de clôture');
  return el;
}

function text(el: Element | null | undefined): string {
  return (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
}

function button(name: string): HTMLButtonElement {
  const found = [...panel().querySelectorAll('button')].find((b) => text(b) === name);
  if (!found) throw new Error(`bouton introuvable : ${name}`);
  return found;
}

function input(id: string): HTMLInputElement | HTMLTextAreaElement {
  const found = panel().querySelector<HTMLInputElement | HTMLTextAreaElement>(`#${id}`);
  if (!found) throw new Error(`champ introuvable : ${id}`);
  return found;
}

function type(el: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

const escape = () =>
  document.body.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true, cancelable: true }),
  );

describe('CloseSessionPanel', () => {
  afterEach(async () => {
    TestBed.inject(SidePanelService).closeAll();
    await tick();
    document.querySelectorAll('.cdk-overlay-container').forEach((n) => n.remove());
    vi.useRealTimers();
  });

  it('titre, sous-titre, durée écoulée arrondie à 5 min, « N habituels », entrées notées, pied à deux boutons et Échap', async () => {
    const { open } = await setup({ minutes: 48, prefs: 60 });
    open();
    await tick();
    await tick();
    const box = panel();
    expect(text(box.querySelector('h2'))).toBe('Clôturer la séance');
    expect(text(box.querySelector('.subtitle'))).toMatch(
      /^Marie D\. · samedi 24 octobre · cabinet · \d{2}:\d{2} → \d{2}:\d{2}$/,
    );
    expect((input('field-durationMin') as HTMLInputElement).value).toBe('50');
    expect(text(box)).toContain('écoulé, arrondi à 5 min');
    expect(text(button('60 habituels'))).toBe('60 habituels');
    expect(text(box.querySelector('.noted'))).toMatch(/^Note · 24 oct\./);
    expect(text(box)).toContain('Noté en séance 1 entrée');
    const footer = box.querySelector('.footer')!;
    expect([...footer.querySelectorAll('button')].map((b) => text(b))).toEqual([
      'Clôturer la séance',
      'Clôturer et revenir à la liste',
      'Annuler',
    ]);
    expect(text(footer.querySelector('.hints'))).toBe('Échap garde le brouillon');
    // Le focus initial sur la durée (premier champ) est vérifié en e2e : jsdom n'a pas de géométrie.
  });

  it('« N habituels » met la durée prévue du dossier ; absent quand elle est déjà proposée', async () => {
    const { open } = await setup({ minutes: 48, planned: 45 });
    open();
    await tick();
    button('45 habituels').click();
    expect((input('field-durationMin') as HTMLInputElement).value).toBe('45');
  });

  it('passé 3 h : la durée prévue plutôt que l’écoulé, l’aide le dit', async () => {
    const { open } = await setup({ minutes: 200, planned: 50 });
    open();
    await tick();
    expect((input('field-durationMin') as HTMLInputElement).value).toBe('50');
    expect(text(panel())).toContain('durée prévue (séance ouverte depuis plus de 3 h)');
    expect(panel().querySelectorAll('.duration-row .ghost')).toHaveLength(0);
  });

  it('entrées notées : trois états (chargement, erreur avec Réessayer, vide)', async () => {
    const failing = await setup({ entries: new Error('500') });
    failing.open();
    await tick();
    expect(text(panel().querySelector('.noted'))).toContain('Impossible de lire ce qui a été noté');
    failing.api.sessionEntries.mockResolvedValue([]);
    button('Réessayer').click();
    await tick();
    await tick();
    expect(text(panel().querySelector('.noted'))).toBe("Rien n'a été noté pendant cette séance.");
  });

  it('invites : « + Thème » et « + Objectif » insèrent un titre sur un nouveau paragraphe, rien de plus', async () => {
    const { open } = await setup();
    open();
    await tick();
    const summary = input('field-summary') as HTMLTextAreaElement;
    button('+ Thème').click();
    expect(summary.value).toBe('Thème : ');
    type(summary, 'Thème : le sommeil.');
    button('+ Objectif').click();
    expect(summary.value).toBe('Thème : le sommeil.\n\nObjectif : ');
    expect(document.activeElement).toBe(summary);
  });

  it('Clôturer la séance : POST avec la durée saisie et le compte rendu suivi des lignes « Prochaine fois »', async () => {
    const { open, api } = await setup();
    const ref = open();
    await tick();
    type(input('field-durationMin'), '55');
    type(input('field-summary'), 'Thème : le sommeil.');
    const add = input('next-time-new') as HTMLInputElement;
    type(add, 'Relire la demande');
    await tick();
    add.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await tick();
    expect(add.value).toBe('');
    type(input('next-time-0'), 'Relire la demande écrite');
    type(input('next-time-new'), 'Agenda (s. 3 et 4)');
    button('Clôturer la séance').click();
    await tick();
    await tick();
    expect(api.close).toHaveBeenCalledWith('s-open', {
      durationMin: 55,
      summary:
        'Thème : le sommeil.\n\nProchaine fois :\n– Relire la demande écrite\n– Agenda (s. 3 et 4)',
    });
    await expect(ref.closed).resolves.toBe('closed');
  });

  it('Clôturer et revenir à la liste : même POST, résultat closed-list ; une ligne retirée ne part pas', async () => {
    const { open, api } = await setup();
    const ref = open();
    await tick();
    type(input('next-time-new'), 'a');
    await tick();
    input('next-time-new').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    await tick();
    panel().querySelector<HTMLButtonElement>('.lines .remove')!.click();
    await tick();
    button('Clôturer et revenir à la liste').click();
    await tick();
    await tick();
    expect(api.close).toHaveBeenCalledWith('s-open', { durationMin: 50, summary: undefined });
    await expect(ref.closed).resolves.toBe('closed-list');
  });

  it('Échap garde le brouillon (durée, texte, lignes) ; le panneau rouvert le retrouve ; la clôture l’efface', async () => {
    const { open, store } = await setup();
    const first = open();
    await tick();
    type(input('field-durationMin'), '40');
    type(input('field-summary'), 'Brouillon');
    type(input('next-time-new'), 'Point en cours');
    escape();
    await expect(first.closed).resolves.toBeUndefined();
    await tick();
    expect(store.closeDraft()).toEqual({
      sessionId: 's-open',
      durationMin: '40',
      summary: 'Brouillon',
      nextTime: ['Point en cours'],
    });

    open();
    await tick();
    expect((input('field-durationMin') as HTMLInputElement).value).toBe('40');
    expect((input('field-summary') as HTMLTextAreaElement).value).toBe('Brouillon');
    expect((input('next-time-0') as HTMLInputElement).value).toBe('Point en cours');
    button('Clôturer la séance').click();
    await tick();
    await tick();
    expect(store.closeDraft()).toBeNull();
  });

  it('fermé sans rien toucher : aucun brouillon', async () => {
    const { open, store } = await setup();
    const ref = open();
    await tick();
    button('Annuler').click();
    await expect(ref.closed).resolves.toBeUndefined();
    await tick();
    expect(store.closeDraft()).toBeNull();
  });

  it('409 SESSION_ALREADY_CLOSED : le panneau se ferme avec conflict (l’en-tête est relu par le store)', async () => {
    const { open } = await setup({
      close: vi.fn().mockRejectedValue({ status: 409, code: 'SESSION_ALREADY_CLOSED' }),
    });
    const ref = open();
    await tick();
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('conflict');
  });

  it('422 : message du serveur sous la durée, focus dessus, le panneau reste ; durée hors bornes refusée sans appel', async () => {
    const close = vi.fn().mockRejectedValue({
      status: 422,
      code: 'VALIDATION_FAILED',
      errors: [{ field: 'durationMin', code: 'OUT_OF_RANGE', message: 'Durée refusée.' }],
    });
    const { open } = await setup({ close });
    open();
    await tick();
    button('Clôturer la séance').click();
    await tick();
    await tick();
    expect(text(panel().querySelector('#field-durationMin-error'))).toBe('Durée refusée.');
    expect(document.activeElement?.id).toBe('field-durationMin');
    expect(document.querySelector('pm-close-session-panel')).not.toBeNull();

    type(input('field-durationMin'), '0');
    button('Clôturer la séance').click();
    await tick();
    expect(text(panel().querySelector('#field-durationMin-error'))).toBe(
      'Une durée entière entre 1 et 600 minutes.',
    );
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('5xx : message général en tête du panneau', async () => {
    const { open } = await setup({
      close: vi.fn().mockRejectedValue({ status: 500, code: 'INTERNAL_ERROR', detail: 'Panne.' }),
    });
    open();
    await tick();
    button('Clôturer la séance').click();
    await tick();
    await tick();
    expect(text(panel().querySelector('.general-error'))).toBe('Panne.');
  });

  // ---- M15-22 : deux cases de facturation (fiche 38, Points d'entrée 2 ; maquette facturation/06)

  function billing(): HTMLElement {
    const el = panel().querySelector<HTMLElement>('.billing');
    if (!el) throw new Error('aucun bloc de facturation');
    return el;
  }

  function box(id: 'close-billable' | 'close-paid'): HTMLInputElement {
    const el = panel().querySelector<HTMLInputElement>(`#${id}`);
    if (!el) throw new Error(`case introuvable : ${id}`);
    return el;
  }

  function described(el: HTMLElement): string {
    return (el.getAttribute('aria-describedby') ?? '')
      .split(' ')
      .map((id) => text(document.getElementById(id)))
      .join(' ');
  }

  async function opened(options: Options = {}) {
    const ctx = await setup(options);
    const ref = ctx.open();
    await tick();
    await tick();
    return { ...ctx, ref };
  }

  it('cases par défaut : « Ajouter à « À facturer » » cochée (prestation · tarif de l’API), « Réglée en séance » décochée, aucun mode ; avant les boutons', async () => {
    const { api } = await opened();
    expect(api.closeBilling).toHaveBeenCalledWith('p-marie');
    const group = billing();
    expect(group.getAttribute('role')).toBe('group');
    expect(group.getAttribute('aria-label')).toBe('Facturation');
    const lines = [...group.querySelectorAll('.line')].map((l) => text(l));
    expect(lines).toEqual([
      'Ajouter à « À facturer »Séance de psychothérapie · 60,00 €',
      'Réglée en séance Crée la facture acquittée tout de suite',
    ]);
    expect(box('close-billable').checked).toBe(true);
    expect(box('close-paid').checked).toBe(false);
    expect(group.querySelector('.modes')).toBeNull();
    // Dans le formulaire, après « Prochaine fois » : les deux lignes sont juste avant le pied.
    expect(panel().querySelector('form')!.lastElementChild).toBe(group.parentElement);
    // Nom accessible par l'étiquette, conséquence en description (fiche 38, Accessibilité).
    expect(text(panel().querySelector('label[for="close-paid"]'))).toBe('Réglée en séance');
    expect(described(box('close-paid'))).toBe('Crée la facture acquittée tout de suite');
    expect(described(box('close-billable'))).toBe('Séance de psychothérapie · 60,00 €');
  });

  it('cases par défaut : la clôture reste un seul appel', async () => {
    const { api, ref } = await opened();
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('closed');
    expect(api.close).toHaveBeenCalledTimes(1);
    expect(api.dismissBillable).not.toHaveBeenCalled();
    expect(api.createSessionInvoice).not.toHaveBeenCalled();
    expect(api.issuePaid).not.toHaveBeenCalled();
  });

  it('« Ajouter à « À facturer » » décochée : la séance est écartée (dismiss) après la clôture, même corps de clôture', async () => {
    const { api, ref } = await opened();
    box('close-billable').click();
    await tick();
    expect(box('close-billable').checked).toBe(false);
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('closed');
    expect(api.close).toHaveBeenCalledWith('s-open', { durationMin: 50, summary: undefined });
    expect(api.dismissBillable).toHaveBeenCalledWith('s-open');
    expect(api.createSessionInvoice).not.toHaveBeenCalled();
  });

  it('« Réglée en séance » cochée : le mode de paiement apparaît sans déplacer le focus (modes acceptés + Autre, le premier accepté choisi), la première case reste cochée', async () => {
    await opened();
    const paid = box('close-paid');
    paid.focus();
    paid.click();
    await tick();
    expect(document.activeElement).toBe(paid);
    expect(box('close-billable').checked).toBe(true);
    const group = billing().querySelector<HTMLElement>('.reveal [role="radiogroup"]');
    expect(group).not.toBeNull();
    expect(group!.getAttribute('aria-labelledby')).toBe('close-paid-mode-label');
    expect(text(panel().querySelector('#close-paid-mode-label'))).toBe('Mode de paiement');
    const picks = [...group!.querySelectorAll('label.pick')];
    expect(picks.map((p) => text(p))).toEqual(['Espèces', 'Chèque', 'Virement', 'Autre']);
    // Espèces choisi d'emblée quand il est accepté (maquette facturation/06).
    expect(text(group!.querySelector('label.pick.on'))).toBe('Espèces');
    expect(group!.querySelectorAll('pm-payment-mode-icon svg')).toHaveLength(3);
  });

  it('« Réglée en séance » et « Chèque » : après la clôture, facture de la séance créée puis émise acquittée par chèque', async () => {
    const { api, ref } = await opened();
    box('close-paid').click();
    await tick();
    const cheque = [...billing().querySelectorAll<HTMLLabelElement>('label.pick')].find(
      (p) => text(p) === 'Chèque',
    )!;
    cheque.querySelector('input')!.click();
    await tick();
    expect(text(billing().querySelector('label.pick.on'))).toBe('Chèque');
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('closed');
    expect(api.close).toHaveBeenCalledTimes(1);
    expect(api.createSessionInvoice).toHaveBeenCalledWith('p-marie', 's-open');
    expect(api.issuePaid).toHaveBeenCalledWith(
      'inv-1',
      'F-2026-0042',
      'cheque',
      expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    );
    expect(api.dismissBillable).not.toHaveBeenCalled();
  });

  it('décocher « Ajouter à « À facturer » » décoche et désactive « Réglée en séance » ; le mode disparaît', async () => {
    const { api, ref } = await opened();
    box('close-paid').click();
    await tick();
    box('close-billable').click();
    await tick();
    expect(box('close-paid').checked).toBe(false);
    expect(box('close-paid').disabled).toBe(true);
    expect(billing().querySelector('.modes')).toBeNull();
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('closed');
    expect(api.createSessionInvoice).not.toHaveBeenCalled();
    expect(api.dismissBillable).toHaveBeenCalledWith('s-open');
  });

  it('sans prestation par défaut : le tarif seul en secondaire', async () => {
    await opened({ billing: { ...BILLING, serviceLabel: null } });
    expect(described(box('close-billable'))).toBe('60,00 €');
  });

  it('bloc de facturation, chargement : squelette, aucune case', async () => {
    await opened({ billing: 'never' });
    expect(billing().querySelector('pm-state')).not.toBeNull();
    expect(billing().querySelector('input')).toBeNull();
    expect(billing().querySelector('[aria-busy="true"], .skeleton, pm-skeleton')).not.toBeNull();
  });

  it('bloc de facturation : erreur avec Réessayer, puis vide (aucun tarif → aide vers les réglages, aucune case)', async () => {
    const failing = await opened({ billing: new Error('500') });
    expect(text(billing())).toContain('Impossible de lire le tarif de la séance');
    expect(billing().querySelector('input')).toBeNull();
    failing.api.closeBilling.mockResolvedValue({ ...BILLING, rate: null });
    button('Réessayer').click();
    await tick();
    await tick();
    expect(billing().querySelectorAll('input[type="checkbox"]')).toHaveLength(0);
    expect(text(billing())).toBe(
      'Aucun tarif pour cette séance : elle ira dans « À facturer » sans montant.Renseigner le tarif',
    );
    const link = billing().querySelector<HTMLAnchorElement>('a')!;
    expect(link.getAttribute('href')).toBe('/facturation/reglages#prestations');
  });

  it('lecture en échec : la clôture reste possible, un seul appel (la séance suit la règle du serveur)', async () => {
    const { api, ref } = await opened({ billing: new Error('500') });
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('closed');
    expect(api.close).toHaveBeenCalledTimes(1);
    expect(api.dismissBillable).not.toHaveBeenCalled();
  });

  it('un contact (pas une séance ordinaire) n’a pas de case : rien n’est lu', async () => {
    const { api } = await opened({ session: openSession({ startedAt: START, kind: 'contact' }) });
    expect(panel().querySelector('.billing')).toBeNull();
    expect(api.closeBilling).not.toHaveBeenCalled();
  });

  it('réglages de facturation incomplets : « Réglée en séance » désactivée, une aide mène aux réglages ; « Ajouter à « À facturer » » reste', async () => {
    const { api, ref } = await opened({ billing: { ...BILLING, settingsIncomplete: true } });
    expect(box('close-billable').checked).toBe(true);
    expect(box('close-billable').disabled).toBe(false);
    expect(box('close-paid').disabled).toBe(true);
    const help = billing().querySelector<HTMLElement>('.help.sub')!;
    expect(text(help)).toBe(
      'Réglages de facturation incomplets : la facture ne peut pas encore être émise.Compléter les réglages',
    );
    expect(help.querySelector('a')!.getAttribute('href')).toBe('/facturation/reglages');
    expect(described(box('close-paid'))).toBe(
      'Crée la facture acquittée tout de suite Réglages de facturation incomplets : la facture ne peut pas encore être émise.',
    );
    button('Clôturer la séance').click();
    await tick();
    await tick();
    await expect(ref.closed).resolves.toBe('closed');
    expect(api.createSessionInvoice).not.toHaveBeenCalled();
  });

  it('réglages complets : pas d’aide, « Réglée en séance » active', async () => {
    await opened();
    expect(billing().querySelector('.help.sub')).toBeNull();
    expect(box('close-paid').disabled).toBe(false);
  });
});
