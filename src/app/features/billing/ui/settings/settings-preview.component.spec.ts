import { TestBed } from '@angular/core/testing';

import { SettingsPreview, SettingsPreviewComponent } from './settings-preview.component';

const base: SettingsPreview = {
  name: 'Claire Moreau',
  title: 'Psychologue clinicienne',
  addressLines: '12 rue des Lilas\n75011 Paris',
  professionalNumber: '759300000',
  siret: '00000000000000',
  email: 'claire.moreau@example.test',
  phone: '01 00 00 00 00',
  regime: 'health_exempt',
  rateBp: null,
  mention: 'TVA non applicable, article 261-4-1° du Code général des impôts',
  footerNote: '',
  invoicePrefix: 'F',
  numberSuffix: '-2026-',
};

function render(preview: SettingsPreview) {
  const fixture = TestBed.createComponent(SettingsPreviewComponent);
  fixture.componentRef.setInput('preview', preview);
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('SettingsPreviewComponent (aperçu, fiche 39)', () => {
  it('feuille de la maquette, en français et de gauche à droite (G Q70)', () => {
    const el = render(base);
    const paper = el.querySelector('.paper')!;
    expect(paper.getAttribute('lang')).toBe('fr');
    expect(paper.getAttribute('dir')).toBe('ltr');
    const text = paper.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Claire Moreau');
    expect(text).toContain('12 rue des Lilas, 75011 Paris');
    expect(text).toContain('N° ADELI 759300000');
    expect(text).toContain('SIRET 000 000 000 00000');
    expect(text).toContain('Facture acquittée');
    expect(text).toContain('N° F-2026-0146');
    expect(text).toContain('60,00');
    expect(el.querySelector('[data-testid="preview-mention"]')?.textContent).toBe(
      'TVA non applicable, article 261-4-1° du Code général des impôts.',
    );
    expect(el.querySelector('.p-foot')?.textContent).toBe(
      'Claire Moreau · Psychologue clinicienne · claire.moreau@example.test · 01 00 00 00 00',
    );
    expect(el.querySelector('figcaption')?.textContent?.trim()).toBe(
      "Aperçu sur une facture d'exemple",
    );
  });

  it('mention de bas de page saisie reprise ; régime assujetti : HT, TVA, TTC, sans mention ni montant calculé', () => {
    const el = render({
      ...base,
      regime: 'liable',
      rateBp: 2000,
      mention: null,
      footerNote: 'Membre d’une AGA.',
    });
    const text = el.querySelector('.p-tot')!.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('Total HT');
    expect(text).toContain('TVA 20 %');
    expect(text).toContain('Total TTC');
    // TVA et TTC viennent de l'API à l'émission (G Q69) : rien n'est calculé ici.
    expect(text).not.toContain('72,00');
    expect(el.querySelector('[data-testid="preview-mention"]')).toBeNull();
    expect(el.querySelector('.p-legal')?.textContent).toContain('Membre d’une AGA.');
  });
});
