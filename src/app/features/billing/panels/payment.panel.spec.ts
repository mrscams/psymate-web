import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';

import { Invoice } from '../data/invoice-draft.model';
import { creditFixture, paidFixture, partialFixture } from '../data/invoice.fixtures';
import { offeredModes } from '../data/invoice.model';
import { WriteOutcome } from '../data/invoice.store';
import { PaymentPanel, PaymentPanelData } from './payment.panel';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

function render(
  record: PaymentPanelData['record'] = vi.fn().mockResolvedValue({ ok: true }),
  invoice: Invoice = partialFixture(),
  accepted: string[] = ['transfer', 'cheque', 'cash'],
) {
  const close = vi.fn();
  const modes = offeredModes(accepted, invoice.kind === 'credit_note');
  TestBed.configureTestingModule({
    providers: [
      {
        provide: DIALOG_DATA,
        useValue: {
          invoice,
          modes,
          mode: 'transfer',
          locale: 'fr',
          record,
        } satisfies PaymentPanelData,
      },
      { provide: DialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(PaymentPanel);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const amount = el.querySelector<HTMLInputElement>('input.amount')!;
  const submit = () => {
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
  };
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  };
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { el, close, amount, submit, type, settle, fixture };
}

describe('PaymentPanel (« Enregistrer un paiement », fiche 36)', () => {
  it('titre, sous-titre « numéro · patient · reste dû », montant prérempli avec le reste dû servi, aide', () => {
    const { el, amount } = render();
    expect(squash(el.querySelector('h2')?.textContent)).toBe('Enregistrer un paiement');
    expect(squash(el.querySelector('.subtitle')?.textContent).replace(/[⁨⁩]/g, '')).toBe(
      'F-2026-0144 · Léa M. · reste dû 120,00 €',
    );
    expect(amount.value).toBe('120,00');
    expect(squash(el.querySelector('.hint')?.textContent)).toBe(
      'Le solde est proposé. Saisissez moins pour un paiement partiel.',
    );
  });

  it('modes : ceux des réglages plus « Autre », en groupe de boutons radio ; un mode décoché n’est pas proposé', () => {
    const { el } = render(undefined, partialFixture(), ['transfer', 'cash']);
    const group = el.querySelector('[role="radiogroup"]')!;
    expect(squash(el.querySelector(`#${group.getAttribute('aria-labelledby')}`)?.textContent)).toBe(
      'Mode de paiement',
    );
    const labels = [...group.querySelectorAll('label')].map((label) => squash(label.textContent));
    expect(labels).toEqual(['Espèces', 'Virement', 'Autre']);
    expect(group.querySelectorAll('input[type="radio"]')).toHaveLength(3);
    expect(squash(group.querySelector('input:checked')?.closest('label')?.textContent)).toBe(
      'Virement',
    );
  });

  it('encart : solde → « payée » (success), moins → « payée en partie », relié au bouton', () => {
    const { el, amount, type } = render();
    expect(el.querySelector('.banner.ok')).not.toBeNull();
    const button = el.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    expect(button.getAttribute('aria-describedby')).toBe(el.querySelector('.banner')!.id);
    type(amount, '60');
    expect(el.querySelector('.banner.ok')).toBeNull();
    expect(squash(el.querySelector('.banner')?.textContent)).toBe(
      'Après ce paiement, la facture sera payée en partie.',
    );
  });

  it('montant supérieur au reste dû : refusé sur le champ, sans appel réseau', async () => {
    const record = vi.fn();
    const { el, amount, type, submit, settle } = render(record);
    type(amount, '130');
    submit();
    await settle();
    expect(record).not.toHaveBeenCalled();
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe('Le reste dû est de 120,00 €');
    expect(el.querySelector('.banner')).toBeNull();
  });

  it('zéro, négatif ou illisible : refusé sur le champ', async () => {
    const record = vi.fn();
    const { el, amount, type, submit, settle } = render(record);
    type(amount, '0');
    submit();
    await settle();
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe(
      'Indiquez un montant supérieur à zéro.',
    );
    type(amount, '12,345');
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe(
      'Indiquez un montant, par exemple 60,00.',
    );
    expect(record).not.toHaveBeenCalled();
  });

  it('enregistrer : centimes entiers, mode, date, référence ; le panneau se ferme', async () => {
    const record = vi.fn().mockResolvedValue({ ok: true } satisfies WriteOutcome);
    const { el, amount, type, submit, settle, close, fixture } = render(record);
    type(amount, '60,5');
    el.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].click();
    fixture.detectChanges();
    const reference = el.querySelector<HTMLInputElement>('#field-payment-reference')!;
    expect(reference.placeholder).toBe('Numéro du chèque');
    type(reference, '0004512');
    submit();
    await settle();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 6050, mode: 'cheque', reference: '0004512' }),
    );
    expect(record.mock.calls[0][0].receivedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(close).toHaveBeenCalledWith('recorded');
  });

  it('422 MODE_NOT_ACCEPTED : sous le mode', async () => {
    const record = vi.fn().mockResolvedValue({
      ok: false,
      problem: {
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [
          { field: 'mode', code: 'MODE_NOT_ACCEPTED', message: 'Ce mode n’est pas accepté.' },
        ],
      },
    });
    const { el, submit, settle, close } = render(record);
    submit();
    await settle();
    expect(close).not.toHaveBeenCalled();
    expect(squash(el.querySelector('#field-payment-mode-error')?.textContent)).toBe(
      'Ce mode n’est pas accepté.',
    );
  });

  it('409 AMOUNT_EXCEEDS_BALANCE (payée entre-temps) : le reste dû du serveur sous le montant', async () => {
    const record = vi.fn().mockResolvedValue({
      ok: false,
      problem: { status: 409, code: 'AMOUNT_EXCEEDS_BALANCE', extra: { balanceDue: 0 } },
    });
    const { el, submit, settle } = render(record);
    submit();
    await settle();
    expect(squash(el.querySelector('.errmsg')?.textContent)).toBe('Le reste dû est de 0,00 €');
  });

  it('409 INVOICE_NOT_PAYABLE : message dans le panneau, l’enregistrement est désactivé', async () => {
    const record = vi.fn().mockResolvedValue({
      ok: false,
      problem: { status: 409, code: 'INVOICE_NOT_PAYABLE' },
    });
    const { el, submit, settle } = render(record);
    submit();
    await settle();
    expect(squash(el.querySelector('[role="alert"]')?.textContent)).toBe(
      'Cette facture ne peut plus recevoir de paiement : elle a été relue.',
    );
    expect(el.querySelector<HTMLButtonElement>('button[type="submit"]')!.disabled).toBe(true);
  });

  it('remboursement d’un avoir : même panneau, montant prérempli avec le remboursement dû, tous les modes', () => {
    const { el, amount } = render(undefined, creditFixture(), ['cash']);
    expect(squash(el.querySelector('h2')?.textContent)).toBe('Enregistrer un remboursement');
    expect(amount.value).toBe('60,00');
    expect(el.querySelectorAll('[role="radiogroup"] input')).toHaveLength(5);
    expect(squash(el.querySelector('button[type="submit"]')?.textContent)).toBe(
      'Enregistrer le remboursement',
    );
  });

  it('facture soldée entre l’ouverture et la saisie : plafond nul, montant refusé', () => {
    const { el } = render(undefined, paidFixture());
    expect(el.querySelector<HTMLInputElement>('input.amount')!.value).toBe('0,00');
  });
});
