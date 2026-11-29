import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  output,
} from '@angular/core';

import { formatLocale, formatMinutes } from '../../../../core/i18n';
import {
  SessionModalityCode,
  sessionModalityLabel,
  StateAction,
  StateComponent,
} from '../../../../shared/ui';
import { Loadable, stateKind } from '../../../../shared/util';
import { BillableSessionOption } from '../../data/invoice-draft.model';
import { formatAmount } from '../../data/money';

/**
 * « Ajouter une séance » (fiche 35 ; maquette 03, cadre 5, `.addlist`) : les séances non facturées
 * du patient (`GET /api/billing/billable-sessions?patientId=`), par date ; chaque ligne montre le
 * jour, la prestation, la modalité, la durée et le tarif retenu, rien d'autre de la séance. Un clic
 * l'ajoute aux lignes ; Échap ferme. Trois états : chargement, erreur (« Réessayer »), vide.
 */
@Component({
  selector: 'pm-billing-session-list',
  imports: [StateComponent],
  templateUrl: './session-list.component.html',
  styleUrl: './session-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SessionListComponent {
  readonly patientName = input.required<string>();
  readonly sessions = input.required<Loadable<BillableSessionOption[]>>();
  /** Séances déjà présentes dans les lignes de l'écran : non proposées. */
  readonly excluded = input<readonly string[]>([]);
  readonly picked = output<BillableSessionOption>();
  readonly closed = output<void>();
  readonly retried = output<void>();

  private readonly locale = inject(LOCALE_ID);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly items = computed(() =>
    (this.sessions().data ?? []).filter(
      (session) => !this.excluded().includes(session.sessionEntryId),
    ),
  );
  protected readonly kind = computed(() =>
    stateKind({ ...this.sessions(), data: this.sessions().data ? this.items() : null }),
  );

  protected readonly title = $localize`:Titre de la liste des séances non facturées (maquette 03)@@billing.editor.sessions.title:Séances non facturées`;
  protected readonly dialogLabel = computed(
    () =>
      $localize`:Nom de la liste des séances non facturées d'un patient@@billing.editor.sessions.label:Séances non facturées de ${this.patientName()}:name:`,
  );
  protected readonly count = computed(() => {
    const n = this.items().length;
    return n === 1
      ? $localize`:Nombre de séances non facturées, une@@billing.editor.sessions.one:1 séance`
      : $localize`:Nombre de séances non facturées@@billing.editor.sessions.many:${n}:count: séances`;
  });
  protected readonly emptyTitle = $localize`:Liste des séances non facturées vide@@billing.editor.sessions.empty:Aucune séance à facturer pour ce patient`;
  protected readonly errorTitle = $localize`:Erreur de la liste des séances non facturées@@billing.editor.sessions.error:Les séances n'ont pas pu être chargées`;
  protected readonly retry: StateAction = {
    label: $localize`:Bouton de l'état erreur@@state.error.retry:Réessayer`,
    handler: () => this.retried.emit(),
  };

  constructor() {
    afterNextRender(() =>
      this.host.nativeElement.querySelector<HTMLElement>('[role="dialog"]')?.focus(),
    );
  }

  /** « jeu. » : jour de la semaine en lettres, dans le sens de la page. */
  protected weekday(session: BillableSessionOption): string {
    const date = this.date(session);
    return date
      ? new Intl.DateTimeFormat(formatLocale(this.locale), {
          weekday: 'short',
          timeZone: 'UTC',
        }).format(date)
      : '';
  }

  /** « 29/10/2026 » : la date en chiffres (police à chasse fixe, de gauche à droite). */
  protected digits(session: BillableSessionOption): string {
    const date = this.date(session);
    return date
      ? new Intl.DateTimeFormat(formatLocale(this.locale), {
          day: '2-digit',
          month: '2-digit',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(date)
      : '';
  }

  private date(session: BillableSessionOption): Date | null {
    const date = new Date(`${session.occurredOn}T00:00:00Z`);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  protected sub(session: BillableSessionOption): string {
    const modality = sessionModalityLabel(session.modality as SessionModalityCode | null);
    const duration =
      session.durationMin !== null ? formatMinutes(session.durationMin, this.locale) : '';
    return [modality, duration].filter(Boolean).join(' · ');
  }

  protected label(session: BillableSessionOption): string {
    return (
      session.serviceLabel ??
      $localize`:Séance sans prestation dans la liste des séances non facturées@@billing.editor.sessions.noService:Séance`
    );
  }

  protected amount(session: BillableSessionOption): string {
    return session.amount === null ? '—' : formatAmount(session.amount, this.locale);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.closed.emit();
  }
}
