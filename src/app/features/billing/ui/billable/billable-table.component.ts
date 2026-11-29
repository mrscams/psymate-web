import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';

import { initials, LoadStatus, uniqueId } from '../../../../shared/util';
import { BillableSessionPatch, DatedSession, isSelectable } from '../../data/billable.model';
import { BillableOutcome } from '../../data/billable.store';
import { BillingService } from '../../data/billing-settings.model';
import {
  missingRateMessage,
  sessionCheckLabel,
  SessionView,
  sessionView,
  TO_FIX,
} from './billable-format';
import { RateDialogComponent } from './rate-dialog.component';

/** Une ligne affichée : la séance mise en forme, son groupe, ce qui est permis. */
interface RowView {
  row: DatedSession;
  view: SessionView;
  checkLabel: string;
  selectable: boolean;
  /** Patient archivé : ni case, ni menu (lecture seule). */
  readOnly: boolean;
  initials: string;
  /** Lien « Ouvrir la séance dans le dossier » (URL de la chronologie, aucun import). */
  timeline: string[];
  focus: { focus: string };
  /** Vue par date : avertissement de tarif manquant porté par la ligne (lu, pas affiché). */
  warningId: string | null;
  warning: string | null;
}

/** Ce qu'émet une case : la séance et son nouvel état. */
export interface SessionToggle {
  id: string;
  checked: boolean;
}

/**
 * Lignes de séance de « À facturer » (fiche 34, maquette facturation/02) : une ligne de 44 px par
 * séance, case (nommée par la date et la prestation), date avec le jour (police à chasse fixe),
 * prestation et, en secondaire, modalité et durée, montant servi (« à fixer » sans tarif), menu
 * (Changer le tarif de cette séance ; Ouvrir la séance dans le dossier ; Ne pas facturer). Sert la
 * carte d'un patient et la vue *Par date* (`showPatient` : le patient après la case). Ligne
 * sélectionnée en primary-tint. Une case inactive (sans tarif) est décrite par l'avertissement
 * (`describedBy` du groupe, ou une description propre à la ligne dans la vue par date). Lecture
 * seule (patient archivé) : case inactive, pas de menu. Aucune donnée clinique : ni titre ni note.
 */
@Component({
  selector: 'pm-billable-table',
  imports: [MatMenuModule, RouterLink, RateDialogComponent],
  templateUrl: './billable-table.component.html',
  styleUrl: './billable-table.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BillableTableComponent {
  readonly rows = input.required<readonly DatedSession[]>();
  readonly selected = input.required<ReadonlySet<string>>();
  /** Vue par date : colonne du patient après la case. */
  readonly showPatient = input(false);
  /** Avertissement du groupe qui décrit les cases inactives (vue par patient). */
  readonly describedBy = input<string | null>(null);
  /** Séance dont la fenêtre de tarif est ouverte. */
  readonly rateFor = input<string | null>(null);
  readonly services = input<readonly BillingService[]>([]);
  readonly servicesStatus = input<LoadStatus>('loaded');
  readonly retryServices = output<void>();
  readonly busy = input(false);
  readonly save =
    input.required<
      (sessionEntryId: string, patch: BillableSessionPatch) => Promise<BillableOutcome>
    >();
  readonly toggled = output<SessionToggle>();
  readonly changeRate = output<string>();
  readonly rateClosed = output<boolean>();
  readonly dismissed = output<DatedSession>();

  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly view = computed<RowView[]>(() =>
    this.rows().map((row) => {
      const view = sessionView(row.session, this.locale);
      const missing = row.session.amount === null && this.showPatient();
      return {
        row,
        view,
        checkLabel: this.showPatient()
          ? `${row.group.patient.displayName}, ${sessionCheckLabel(view)}`
          : sessionCheckLabel(view),
        selectable: isSelectable(row.group, row.session),
        readOnly: row.group.patient.archived,
        initials: initials(row.group.patient.displayName),
        timeline: ['/patients', row.group.patient.id, 'timeline'],
        focus: { focus: row.session.sessionEntryId },
        warningId: missing ? uniqueId('pm-billable-warn') : null,
        warning: missing ? missingRateMessage(row.group) : null,
      };
    }),
  );

  protected readonly toFix = TO_FIX;
  protected readonly moreTitle = $localize`:Infobulle du menu d'une séance de « À facturer »@@billing.billable.more:Plus`;

  protected moreLabel(row: RowView): string {
    return $localize`:Nom du menu d'une séance de « À facturer »@@billing.billable.moreLabel:Plus, séance du ${row.view.weekday}:weekday: ${row.view.digits}:date:`;
  }

  protected describedFor(row: RowView): string | null {
    if (row.selectable || row.readOnly) return null;
    return row.warningId ?? this.describedBy();
  }

  protected onToggle(row: RowView, event: Event): void {
    this.toggled.emit({
      id: row.row.session.sessionEntryId,
      checked: (event.target as HTMLInputElement).checked,
    });
  }

  protected saveFor(id: string): (patch: BillableSessionPatch) => Promise<BillableOutcome> {
    return (patch) => this.save()(id, patch);
  }

  /** La fenêtre se ferme : le focus revient au bouton du menu de la ligne. */
  protected onRateClosed(id: string, saved: boolean): void {
    this.rateClosed.emit(saved);
    afterNextRender(
      () =>
        this.host.nativeElement
          .querySelector<HTMLButtonElement>(`button[data-more="${id}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }
}
