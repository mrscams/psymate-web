import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  output,
  viewChild,
} from '@angular/core';

import { textDirection } from '../../../../core/i18n';
import { STATUS_FILTERS, StatusFilter } from '../../data/invoices.model';
import { formatMonthYear } from './invoice-format';
import { FILTER_LABELS } from './invoice-labels';

/** Un bouton du groupe segmenté. */
interface Segment {
  key: StatusFilter | 'all';
  label: string;
  /** Compteur servi par l'API (« En retard » : overdueCount du bandeau) ; null : aucun. */
  count: number | null;
  /** Proposé sous 600 px (maquette mobile : Toutes, À régler, En retard). */
  mobile: boolean;
}

/**
 * Barre de filtres de la liste (fiche 33, Structure 2 ; fiche 38, Structure 2) : champ « N° de
 * facture ou patient… » (ou, sur la liste d'un patient, la puce « Patient : … » et sa croix),
 * groupe segmenté Toutes · Brouillons · À régler · En retard · Payées · Avoirs (boutons
 * `aria-pressed`, ← → d'un bouton à l'autre, inversées de droite à gauche), puis « Période ».
 * Composant d'affichage : les valeurs viennent de l'URL par la page, chaque changement remonte.
 */
@Component({
  selector: 'pm-invoice-filters',
  templateUrl: './invoice-filters.component.html',
  styleUrl: './invoice-filters.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InvoiceFiltersComponent {
  /** Texte du champ de recherche (affiché tout de suite, envoyé par la page après la pause). */
  readonly query = input('');
  readonly status = input<StatusFilter | null>(null);
  /** Mois `AAAA-MM` de « Depuis … », null : toutes les dates. */
  readonly from = input<string | null>(null);
  /** Mois proposés, le plus récent d'abord. */
  readonly months = input<string[]>([]);
  /** Liste d'un patient : la puce remplace le champ. */
  readonly patientMode = input(false);
  /** Nom de la puce ; null tant qu'il n'est pas connu (squelette). */
  readonly patientName = input<string | null>(null);
  /** « Brouillons » proposé (sur la liste d'un patient, seulement s'il en a un). */
  readonly showDrafts = input(true);
  /** Compteur de « En retard » (serveur) ; null : aucun. */
  readonly lateCount = input<number | null>(null);

  readonly queryChange = output<string>();
  readonly statusChange = output<StatusFilter | null>();
  readonly fromChange = output<string | null>();
  readonly clearPatient = output<void>();
  /** ↓ dans le champ : première ligne du tableau. */
  readonly arrowDown = output<void>();

  private readonly locale = inject(LOCALE_ID);
  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('search');
  private readonly nextKey = textDirection(this.locale) === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  private readonly previousKey = this.nextKey === 'ArrowRight' ? 'ArrowLeft' : 'ArrowRight';

  protected readonly segments = computed<Segment[]>(() => {
    const keys: (StatusFilter | 'all')[] = ['all', ...STATUS_FILTERS];
    return keys
      .filter((key) => key !== 'draft' || this.showDrafts() || this.status() === 'draft')
      .map((key) => ({
        key,
        label: FILTER_LABELS[key],
        count: key === 'late' ? this.lateCount() : null,
        mobile: key === 'all' || key === 'due' || key === 'late',
      }));
  });

  protected readonly options = computed(() =>
    this.months().map((month) => ({
      value: month,
      label: $localize`:Option de la liste Période (maquette, Depuis octobre 2026)@@billing.filter.since:Depuis ${formatMonthYear(month, this.locale)}:month:`,
    })),
  );

  protected readonly placeholder = $localize`:Champ de recherche de la liste des factures@@billing.filter.search:N° de facture ou patient…`;
  protected readonly removeLabel = computed(
    () =>
      $localize`:Nom accessible de la croix de la puce patient (fiche 38)@@billing.filter.removePatient:Retirer le filtre : patient ${this.patientName() ?? ''}:name:`,
  );

  /** `/` : le champ de recherche (fiche 33, Interactions). */
  focus(): void {
    this.searchInput()?.nativeElement.focus();
  }

  protected pressed(key: StatusFilter | 'all'): boolean {
    return key === 'all' ? this.status() === null : this.status() === key;
  }

  protected choose(key: StatusFilter | 'all'): void {
    const next = key === 'all' ? null : key;
    if (next !== this.status()) this.statusChange.emit(next);
  }

  protected onInput(event: Event): void {
    this.queryChange.emit((event.target as HTMLInputElement).value);
  }

  protected onSearchKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.arrowDown.emit();
    }
  }

  protected onPeriod(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.fromChange.emit(value === '' ? null : value);
  }

  /** ← → dans le groupe segmenté (design/arabe.md §6 : inversées de droite à gauche). */
  protected onSegmentKeydown(event: KeyboardEvent): void {
    if (event.key !== this.nextKey && event.key !== this.previousKey) return;
    const group = (event.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>(
      'button',
    );
    const shown = [...group].filter((button) => button.getClientRects().length > 0);
    const buttons = shown.length > 0 ? shown : [...group];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    const step = event.key === this.nextKey ? 1 : -1;
    buttons[(index + step + buttons.length) % buttons.length]?.focus();
  }
}
