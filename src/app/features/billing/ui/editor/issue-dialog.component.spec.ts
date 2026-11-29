import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { draftFixture } from '../../data/invoice-draft.fixtures';
import { IssueOutcome } from '../../data/invoice-draft.store';
import { IssueDialogComponent, IssueDialogData } from './issue-dialog.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

async function render(
  issue: IssueDialogData['issue'],
  email: string | null = 'nour.k@example.test',
) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          number: 'F-2026-0148',
          date: '22 novembre 2026',
          total: '120,00 €',
          recipient: 'Nour Khalil',
          email,
          issue,
        } satisfies IssueDialogData,
      },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(IssueDialogComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    )!;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  return { el, close, button, settle };
}

describe('IssueDialogComponent (« Émettre la facture ? », fiche 35)', () => {
  it('phrase avec le numéro réservé, la date, le total et le destinataire ; avertissement ; case e-mail cochée', async () => {
    const { el } = await render(vi.fn());
    expect(squash(el.querySelector('h2')?.textContent)).toBe('Émettre la facture ?');
    expect(squash(el.querySelector('.sentence')?.textContent)).toBe(
      'Elle recevra le numéro F-2026-0148, à la date du 22 novembre 2026, pour 120,00 € au nom de Nour Khalil.',
    );
    expect(squash(el.querySelector('.banner')?.textContent)).toBe(
      'Une facture émise ne peut plus être modifiée ni supprimée. Pour la corriger, vous créerez un avoir.',
    );
    const box = el.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    expect(box.checked).toBe(true);
    expect(squash(box.closest('label')?.textContent)).toBe(
      'Envoyer aussi par e-mail à nour.k@example.test',
    );
    expect(el.querySelector('[cdkFocusInitial]')?.textContent?.trim()).toBe('Annuler');
  });

  it('sans adresse e-mail : pas de case', async () => {
    const { el } = await render(vi.fn(), null);
    expect(el.querySelector('input[type="checkbox"]')).toBeNull();
  });

  it('« Annuler » ferme sans rien émettre', async () => {
    const issue = vi.fn();
    const { button, close } = await render(issue);
    button('Annuler').click();
    expect(close).toHaveBeenCalledWith();
    expect(issue).not.toHaveBeenCalled();
  });

  it('409 INVOICE_NUMBER_CHANGED : le dialogue reste ouvert avec le nouveau numéro, puis émet celui-là', async () => {
    const invoice = draftFixture({ status: 'due', number: 'F-2026-0149' });
    const issue = vi
      .fn<(n: string) => Promise<IssueOutcome>>()
      .mockResolvedValueOnce({ kind: 'number-changed', nextNumber: 'F-2026-0149' })
      .mockResolvedValueOnce({ kind: 'issued', invoice });
    const { el, button, close, settle } = await render(issue);
    button('Émettre').click();
    await settle();
    expect(close).not.toHaveBeenCalled();
    expect(el.querySelector('.issue-number')?.textContent).toBe('F-2026-0149');
    expect(el.querySelector('.changed')).not.toBeNull();
    el.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click();
    button('Émettre').click();
    await settle();
    expect(issue).toHaveBeenLastCalledWith('F-2026-0149');
    expect(close).toHaveBeenCalledWith({ kind: 'issued', invoice, send: false });
  });

  it('500 PDF_UNAVAILABLE : message dans le dialogue ; un 422 ferme et revient à l’écran', async () => {
    const issue = vi
      .fn<(n: string) => Promise<IssueOutcome>>()
      .mockResolvedValueOnce({ kind: 'refused', problem: { status: 500, code: 'PDF_UNAVAILABLE' } })
      .mockResolvedValueOnce({
        kind: 'refused',
        problem: { status: 422, code: 'BILLING_SETTINGS_INCOMPLETE' },
      });
    const { el, button, close, settle } = await render(issue);
    button('Émettre').click();
    await settle();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Réessayez');
    expect(close).not.toHaveBeenCalled();
    button('Émettre').click();
    await settle();
    expect(close).toHaveBeenCalledWith({
      kind: 'refused',
      problem: { status: 422, code: 'BILLING_SETTINGS_INCOMPLETE' },
    });
  });
});
