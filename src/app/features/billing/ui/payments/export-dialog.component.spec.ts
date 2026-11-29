import { LOCALE_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

import { EXPORT_FROM_ID, ExportDialogComponent, ExportDialogData } from './export-dialog.component';

const squash = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

function render(data: ExportDialogData = { from: '2026-11-01', to: '2026-11-30' }) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: LOCALE_ID, useValue: 'fr' },
      { provide: MAT_DIALOG_DATA, useValue: data },
      { provide: MatDialogRef, useValue: { close } },
    ],
  });
  const fixture = TestBed.createComponent(ExportDialogComponent);
  fixture.detectChanges();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el.querySelectorAll<HTMLButtonElement>('button')].find(
      (b) => squash(b.textContent) === text,
    )!;
  const input = (id: string) => el.querySelector<HTMLInputElement>(`#${id}`)!;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };
  const type = async (id: string, value: string) => {
    const field = input(id);
    field.value = value;
    field.dispatchEvent(new Event('input'));
    field.dispatchEvent(new Event('blur'));
    await settle();
  };
  return { el, close, button, input, settle, type, fixture };
}

describe('ExportDialogComponent (« Exporter le journal », fiche 37)', () => {
  it('Du et Au préremplis avec la période ; CSV et « Numéro de facture seulement » par défaut ; descriptions lues', () => {
    const { el, input } = render();
    expect(squash(el.querySelector('h2')?.textContent)).toBe('Exporter le journal');
    expect(input(EXPORT_FROM_ID).value).toBe('01/11/2026');
    expect(input('field-paymentsExport-to').value).toBe('30/11/2026');
    const picks = [...el.querySelectorAll<HTMLButtonElement>('.pick')];
    expect(picks.map((b) => [squash(b.textContent), b.getAttribute('aria-pressed')])).toEqual([
      ['Tableur (CSV)', 'true'],
      ['PDF', 'false'],
    ]);
    const radios = [...el.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
    expect(el.querySelector('[role="radiogroup"]')).not.toBeNull();
    expect(radios.map((r) => r.checked)).toEqual([true, false]);
    const described = radios.map((r) =>
      squash(el.querySelector(`#${r.getAttribute('aria-describedby')}`)?.textContent),
    );
    expect(described).toEqual([
      'Aucun nom dans le fichier. Le numéro renvoie à la facture, que vous conservez.',
      'À réserver à un destinataire tenu au secret.',
    ]);
    const named = radios.map((r) =>
      squash(el.querySelector(`#${r.getAttribute('aria-labelledby')}`)?.textContent),
    );
    expect(named).toEqual(['Numéro de facture seulement', 'Nom complet']);
  });

  it('« Exporter » rend la demande par défaut (numéro seul, CSV) et ferme le dialogue', async () => {
    const { button, close, settle } = render();
    button('Exporter').click();
    await settle();
    expect(close).toHaveBeenCalledWith({
      from: '2026-11-01',
      to: '2026-11-30',
      format: 'csv',
      identity: 'document_number',
    });
  });

  it('PDF et « Nom complet » choisis : la demande les porte ; la carte choisie est marquée', async () => {
    const { el, button, close, settle } = render();
    button('PDF').click();
    const name = el.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1];
    name.click();
    await settle();
    expect(name.closest('.rcard')?.classList).toContain('on');
    button('Exporter').click();
    await settle();
    expect(close).toHaveBeenCalledWith(
      expect.objectContaining({ format: 'pdf', identity: 'full_name' }),
    );
  });

  it('plus d’un an : refusé sous Au, sans fermer ; Au avant Du : refusé aussi', async () => {
    const { el, button, close, type } = render({ from: '2026-01-01', to: '2026-12-31' });
    await type('field-paymentsExport-to', '01/01/2027');
    button('Exporter').click();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(close).not.toHaveBeenCalled();
    expect(squash(el.querySelector('#field-paymentsExport-to-error')?.textContent)).toBe(
      'Un an au plus par export : choisissez une date de fin plus proche.',
    );
    await type('field-paymentsExport-to', '15/12/2025');
    expect(squash(el.querySelector('#field-paymentsExport-to-error')?.textContent)).toBe(
      'La date de fin précède la date de début.',
    );
    // Du 1er janvier au 31 décembre : permis.
    await type('field-paymentsExport-to', '31/12/2026');
    button('Exporter').click();
    expect(close).toHaveBeenCalledWith(
      expect.objectContaining({ from: '2026-01-01', to: '2026-12-31' }),
    );
  });

  it('rouvert après un 422 : saisie conservée, erreur de l’API sous Au ; sans champ, message sous Au', async () => {
    const previous = {
      from: '2026-01-15',
      to: '2027-01-15',
      format: 'pdf',
      identity: 'full_name',
    } as const;
    const { el, input, settle } = render({
      from: '2026-11-01',
      to: '2026-11-30',
      previous,
      problem: {
        status: 422,
        code: 'VALIDATION_FAILED',
        errors: [{ field: 'to', code: 'OUT_OF_RANGE', message: 'Un an au plus, selon l’API.' }],
      },
    });
    await settle();
    expect(input(EXPORT_FROM_ID).value).toBe('15/01/2026');
    expect(input('field-paymentsExport-to').value).toBe('15/01/2027');
    expect(el.querySelector('.pick[aria-pressed="true"]')?.textContent?.trim()).toBe('PDF');
    expect(el.querySelectorAll<HTMLInputElement>('input[type="radio"]')[1].checked).toBe(true);
    expect(squash(el.querySelector('#field-paymentsExport-to-error')?.textContent)).toBe(
      'Un an au plus, selon l’API.',
    );
  });

  it('rouvert après un 422 sans errors[] : un message sous Au', async () => {
    const { el, settle } = render({
      from: '2026-11-01',
      to: '2026-11-30',
      problem: { status: 422, code: 'VALIDATION_FAILED' },
    });
    await settle();
    expect(squash(el.querySelector('#field-paymentsExport-to-error')?.textContent)).toBe(
      'Cette période ne peut pas être exportée. Vérifiez les dates.',
    );
  });

  it('Annuler et la croix ferment sans demande', () => {
    const { el, button, close } = render();
    button('Annuler').click();
    el.querySelector<HTMLButtonElement>('button.close')!.click();
    expect(close).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith();
  });
});
