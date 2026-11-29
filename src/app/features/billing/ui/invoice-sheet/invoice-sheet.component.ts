import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

import { BillingSettings } from '../../data/billing-settings.model';
import { Invoice, InvoiceDueTerm, InvoiceIssuer } from '../../data/invoice-draft.model';
import { formatSignedAmount } from '../../data/money';

/** La feuille est en français dans les trois langues (G Q70) : ses libellés ne se traduisent pas. */
const SHEET = 'fr';

/** Modes de règlement imprimés, dans l'ordre du contrat. */
const MODE_WORDS: Record<string, string> = {
  transfer: 'virement',
  cheque: 'chèque',
  cash: 'espèces',
  card: 'carte',
  other: 'autre moyen',
};
const MODE_ORDER = ['transfer', 'cheque', 'cash', 'card', 'other'];

/** Une ligne de la feuille, déjà mise en forme. */
interface SheetLine {
  date: string;
  label: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

/** Une ligne de totaux : libellé, montant, ligne forte. */
interface SheetTotal {
  label: string;
  value: string;
  big: boolean;
}

/** Émetteur de la feuille sans brouillon (fiche 35 : `GET /api/me/billing-settings`). */
export function issuerFromSettings(settings: BillingSettings): InvoiceIssuer {
  return {
    name: settings.identity.name,
    title: settings.identity.title,
    professionalNumber: settings.identity.professionalNumber,
    siret: settings.siret,
    addressLines: settings.addressLines,
    displayEmail: settings.displayEmail,
    displayPhone: settings.displayPhone,
    vatMention: settings.vat.mention,
    vatRateBp: settings.vat.rateBp,
    vatNumber: settings.vat.vatNumber,
    chequePayee: settings.payment.chequePayee,
    acceptedModes: [...settings.payment.acceptedModes],
    bankDetailsShown: settings.payment.showBankDetails && Boolean(settings.payment.ibanLast4),
  };
}

/** « 22 novembre 2026 » (AAAA-MM-JJ lu en UTC pour ne jamais glisser d'un jour). */
function longDate(value: string | null): string {
  if (!value) return '';
  const date = new Date(`${value.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(SHEET, { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}

/** « 12/11/2026 ». */
function shortDate(value: string | null): string {
  if (!value) return '';
  const [year, month, day] = value.slice(0, 10).split('-');
  return year && month && day ? `${day}/${month}/${year}` : '';
}

/** « 20 % » d'un taux en points de base. */
function rate(bp: number): string {
  return `${new Intl.NumberFormat(SHEET, { maximumFractionDigits: 2 }).format(bp / 100)} %`;
}

/**
 * La feuille d'une facture (fiche 35, Structure 3 ; maquette facturation/03, `.paper` de
 * facturation.css), dessinée en HTML par le web depuis la facture lue (G Q70, pas de route
 * d'aperçu) : en-tête du praticien, titre et numéro, destinataire (et « Pour : … » quand un tiers
 * paie), date et échéance, lignes, totaux, mention de TVA, modalités de règlement, mention de bas de
 * page, tampon « Brouillon », pied. Document français, de gauche à droite dans les trois langues
 * (`lang="fr" dir="ltr"`) et en clair dans les trois thèmes (tokens `--paper-*`). Tous les montants
 * sont ceux de l'API ; aucun n'est calculé ici (G Q69). Rien du dossier n'y figure : une ligne
 * porte une date et une désignation. Sans facture (éditeur vide), l'en-tête vient des réglages
 * (`issuer`), avec la date et l'échéance prévues ; destinataire et lignes restent vides, sans total.
 * Réutilisée par la fiche 36 (M15-18).
 */
@Component({
  selector: 'pm-invoice-sheet',
  templateUrl: './invoice-sheet.component.html',
  styleUrl: './invoice-sheet.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceSheetComponent {
  /** La facture lue ; null sur l'éditeur vide. */
  readonly invoice = input<Invoice | null>(null);
  /** Sans facture : l'émetteur tiré des réglages. */
  readonly issuer = input<InvoiceIssuer | null>(null);
  /** Sans facture : date d'émission et échéance prévues. */
  readonly issueDate = input<string | null>(null);
  readonly dueTerm = input<InvoiceDueTerm | null>(null);

  protected readonly who = computed(() => this.invoice()?.issuer ?? this.issuer());

  protected readonly address = computed(() => joinLines(this.who()?.addressLines ?? null, ', '));

  /** « N° professionnel {numéro} », comme le PDF de l'API (L5.6) et l'aperçu des réglages. */
  protected readonly professionalNumber = computed(() => {
    const value = this.who()?.professionalNumber?.trim();
    return value ? `N° professionnel ${value}` : null;
  });

  /** SIRET groupé comme sur la maquette (« 000 000 000 00000 ») quand il compte 14 chiffres. */
  protected readonly siret = computed(() => {
    const value = this.who()?.siret?.trim();
    if (!value) return null;
    const digits = value.replace(/\s/g, '');
    const shown = /^\d{14}$/.test(digits)
      ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`
      : value;
    return `SIRET ${shown}`;
  });

  /** Régime assujetti : pas de mention, un taux ; HT, TVA et TTC. */
  protected readonly liable = computed(() => {
    const who = this.who();
    return Boolean(who && !who.vatMention && who.vatRateBp !== null);
  });

  protected readonly title = computed(() =>
    this.invoice()?.kind === 'credit_note' ? 'Avoir' : 'Facture',
  );

  protected readonly number = computed(() => {
    const number = this.invoice()?.number;
    return number ? `N° ${number}` : "N° attribué à l'émission";
  });

  protected readonly draft = computed(() => (this.invoice()?.status ?? 'draft') === 'draft');

  protected readonly recipient = computed(() => {
    const recipient = this.invoice()?.recipient;
    if (!recipient?.name) return null;
    return {
      name: recipient.name,
      lines: (recipient.addressLines ?? '')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean),
      patientName: recipient.patientName,
    };
  });

  protected readonly date = computed(() => longDate(this.invoice()?.issueDate ?? this.issueDate()));

  /** « à réception » ; sinon la date d'échéance servie par l'API (aucun calcul ici). */
  protected readonly due = computed(() => {
    const invoice = this.invoice();
    const term = invoice?.dueTerm ?? this.dueTerm();
    if (term === 'on_receipt') return 'à réception';
    return invoice ? longDate(invoice.dueOn) : '';
  });

  protected readonly lines = computed<SheetLine[]>(() =>
    (this.invoice()?.lines ?? []).map((line) => ({
      date: shortDate(line.occurredOn),
      label: line.label,
      quantity: String(line.quantity),
      unitPrice: formatSignedAmount(line.unitPrice, SHEET),
      amount: formatSignedAmount(line.amount, SHEET),
    })),
  );

  protected readonly totals = computed<SheetTotal[]>(() => {
    const invoice = this.invoice();
    if (!invoice || invoice.lines.length === 0) return [];
    const money = (cents: number) => formatSignedAmount(cents, SHEET);
    if (!this.liable()) return [{ label: 'Total', value: money(invoice.total), big: true }];
    const bp = invoice.issuer.vatRateBp;
    return [
      { label: 'Total HT', value: money(invoice.subtotal), big: true },
      { label: bp === null ? 'TVA' : `TVA ${rate(bp)}`, value: money(invoice.vat), big: false },
      { label: 'Total TTC', value: money(invoice.total), big: false },
    ];
  });

  /** Mention de TVA, modalités de règlement, mention de bas de page. */
  protected readonly legal = computed(() => {
    const who = this.who();
    const paragraphs: string[] = [];
    if (!who) return paragraphs;
    if (who.vatMention) paragraphs.push(`${who.vatMention.replace(/\.$/, '')}.`);
    if (this.liable() && who.vatNumber)
      paragraphs.push(`N° de TVA intracommunautaire ${who.vatNumber}.`);
    if (this.invoice()?.kind !== 'credit_note') {
      const modes = MODE_ORDER.filter((mode) => who.acceptedModes.includes(mode)).map(
        (mode) => MODE_WORDS[mode],
      );
      if (modes.length > 0) {
        const list = new Intl.ListFormat(SHEET, { type: 'disjunction' }).format(modes);
        const payee =
          who.acceptedModes.includes('cheque') && who.chequePayee?.trim()
            ? `, à l'ordre de ${who.chequePayee.trim()}`
            : '';
        paragraphs.push(`Règlement par ${list}${payee}.`);
      }
    }
    return paragraphs;
  });

  protected readonly footerNote = computed(() => this.invoice()?.footerNote?.trim() || null);

  protected readonly foot = computed(() => {
    const who = this.who();
    if (!who) return '';
    return [who.name, who.title, who.displayEmail, who.displayPhone]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(' · ');
  });
}

function joinLines(value: string | null, separator: string): string {
  return (value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(separator);
}
