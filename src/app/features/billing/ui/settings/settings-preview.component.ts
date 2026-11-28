import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { formatRate, VatRegime } from '../../data/billing-settings.model';
import { formatAmount } from '../../data/money';

/** Ce que l'aperçu reprend des réglages, tels que saisis (avant même l'enregistrement). */
export interface SettingsPreview {
  name: string;
  title: string | null;
  addressLines: string;
  professionalNumber: string | null;
  siret: string;
  email: string;
  phone: string;
  regime: VatRegime;
  rateBp: number | null;
  /** Mention de TVA : celle de l'API pour le régime enregistré ; null en régime assujetti. */
  mention: string | null;
  footerNote: string;
  invoicePrefix: string;
  /** « -2026- » : partie fixe du numéro après le préfixe. */
  numberSuffix: string;
}

/** La feuille est en français dans les trois langues (G Q70) : ses libellés ne se traduisent pas. */
const SHEET = 'fr';

/** Facture d'exemple de la maquette 07 (feuille « Facture acquittée » de facturation/maquette.js). */
const SAMPLE = {
  kind: 'Facture acquittée',
  sequence: '0146',
  to: ['Hélène Roussel', '3 rue de la Mare', '75020 Paris'],
  date: '19 novembre 2026',
  line: { date: '19/11/2026', label: 'Séance de psychothérapie (visio)', amount: 6000 },
  paid: 'Réglé par virement le 19/11/2026',
  stamp: 'Acquittée',
} as const;

/**
 * Aperçu des réglages sur une facture d'exemple (fiche 39, Structure 9 ; maquette 07, `.paper.mini`) :
 * la feuille reflète l'identité, la mention de TVA et la mention de bas de page saisies, avant même
 * l'enregistrement. Document français, de gauche à droite dans les trois langues (`lang="fr"
 * dir="ltr"`, G Q70). Les montants sont ceux de l'exemple : aucun n'est calculé à l'écran (G Q69) ;
 * en régime assujetti, TVA et total toutes taxes ne sont connus qu'à l'émission, par l'API.
 */
@Component({
  selector: 'pm-settings-preview',
  templateUrl: './settings-preview.component.html',
  styleUrl: './settings-preview.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsPreviewComponent {
  readonly preview = input.required<SettingsPreview>();

  protected readonly sample = SAMPLE;
  protected readonly amount = formatAmount(SAMPLE.line.amount, SHEET);

  protected readonly address = computed(() =>
    this.preview()
      .addressLines.split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .join(', '),
  );

  protected readonly number = computed(
    () => `${this.preview().invoicePrefix}${this.preview().numberSuffix}${SAMPLE.sequence}`,
  );

  /** « N° ADELI 759300000 » (9 chiffres), « N° RPPS … » (11 chiffres), sinon « N° … ». */
  protected readonly professionalNumber = computed(() => {
    const value = this.preview().professionalNumber?.trim();
    if (!value) return null;
    const digits = value.replace(/\D/g, '').length;
    const kind = digits === 9 ? 'ADELI ' : digits === 11 ? 'RPPS ' : '';
    return `N° ${kind}${value}`;
  });

  /** SIRET groupé comme sur la maquette (« 000 000 000 00000 ») quand il compte 14 chiffres. */
  protected readonly siret = computed(() => {
    const value = this.preview().siret.trim();
    if (!value) return null;
    const digits = value.replace(/\s/g, '');
    const shown = /^\d{14}$/.test(digits)
      ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`
      : value;
    return `SIRET ${shown}`;
  });

  protected readonly liable = computed(() => this.preview().regime === 'liable');
  protected readonly rate = computed(() => {
    const rate = this.preview().rateBp;
    return rate === null ? null : `${formatRate(rate, SHEET)} %`;
  });

  protected readonly foot = computed(() => {
    const p = this.preview();
    const who = [p.name, p.title].filter(Boolean).join(' · ');
    const contact = [p.email.trim(), p.phone.trim()].filter(Boolean).join(' · ');
    return [who, contact].filter(Boolean).join(' · ');
  });
}
