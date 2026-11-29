import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  LOCALE_ID,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  AbstractControl,
  NonNullableFormBuilder,
  ReactiveFormsModule,
  ValidationErrors,
} from '@angular/forms';

import { applyProblem, SERVER_ERROR } from '../../../../shared/forms';
import { LoadStatus, uniqueId } from '../../../../shared/util';
import { BillableSession, BillableSessionPatch } from '../../data/billable.model';
import { BillableOutcome } from '../../data/billable.store';
import { BillingService } from '../../data/billing-settings.model';
import { amountInput, formatAmount, parseAmount } from '../../data/money';
import { RETRY_LABEL } from '../invoices/invoice-labels';
import { digits, weekday } from './billable-format';

/** Montant saisi : lisible et strictement positif (le contrat refuse zéro et le négatif). */
function amountShape(control: AbstractControl): ValidationErrors | null {
  const value = String(control.value ?? '');
  if (value.trim() === '') return { required: true };
  const cents = parseAmount(value);
  if (cents === null) return { amountFormat: true };
  return cents <= 0 ? { amountPositive: true } : null;
}

/**
 * « Changer le tarif de cette séance » (fiche 34, Interactions ; maquette 02, cadre « Changer le
 * tarif d'une séance ») : petite fenêtre ancrée sous la ligne, sans voile, avec la prestation et le
 * montant de cette séance seulement (`PATCH /api/billing/billable-sessions/{id}`). Choisir une autre
 * prestation reprend son prix dans « Montant » ; le tarif du patient passant avant la prestation
 * (Q87), le montant part avec la prestation dans le même PATCH. « Revenir au tarif calculé »
 * (séance au montant fixé seulement) envoie `{ amount: null, serviceId: null }` ; le tarif calculé
 * affiché est le tarif commun servi pour le groupe, que ce retour produit. Échap ou « Annuler »
 * ferme sans rien envoyer. Les refus du serveur (422) se posent sous leur champ.
 */
@Component({
  selector: 'pm-billable-rate-dialog',
  imports: [ReactiveFormsModule],
  templateUrl: './rate-dialog.component.html',
  styleUrl: './rate-dialog.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(keydown)': 'onKey($event)' },
})
export class RateDialogComponent implements OnInit {
  readonly session = input.required<BillableSession>();
  readonly patientName = input.required<string>();
  /** Tarif commun servi pour le groupe (celui que rend le retour au calcul), ou null. */
  readonly rate = input<number | null>(null);
  readonly services = input<readonly BillingService[]>([]);
  /** Lecture des prestations : en erreur, la fenêtre le dit et propose « Réessayer ». */
  readonly servicesStatus = input<LoadStatus>('loaded');
  readonly retryServices = output<void>();
  /** Écriture par le store de la page ; la liste est relue ensuite. */
  readonly save = input.required<(patch: BillableSessionPatch) => Promise<BillableOutcome>>();
  /** Fermée : `true` après une écriture réussie. */
  readonly closed = output<boolean>();

  private readonly locale = inject(LOCALE_ID);
  private readonly amountField = viewChild<ElementRef<HTMLInputElement>>('amountInput');
  protected readonly ids = {
    service: uniqueId('pm-rate-service'),
    amount: uniqueId('pm-rate-amount'),
  };

  protected readonly form = inject(NonNullableFormBuilder).group({
    serviceId: [''],
    amount: ['', amountShape],
  });
  protected readonly sending = signal(false);
  protected readonly submitted = signal(false);
  protected readonly failure = signal<string | null>(null);
  private readonly status = toSignal(this.form.events);

  protected readonly retryLabel = RETRY_LABEL;
  protected readonly title = $localize`:Titre de la fenêtre de tarif d'une séance (maquette 02, proposé)@@billing.billable.rate.title:Changer le tarif de cette séance`;
  protected readonly when = computed(() => {
    const occurredOn = this.session().occurredOn;
    return `${weekday(occurredOn, this.locale)} ${digits(occurredOn, this.locale)}`;
  });
  /** Prestations proposées ; celle de la séance si elle n'est plus dans les réglages. */
  protected readonly options = computed(() => {
    const services = this.services().map((service) => ({
      id: service.id,
      label: service.label,
    }));
    const session = this.session();
    if (session.serviceId && !services.some((service) => service.id === session.serviceId)) {
      services.unshift({ id: session.serviceId, label: session.serviceLabel ?? '' });
    }
    return services;
  });
  protected readonly calculated = computed(() => {
    const rate = this.rate();
    return rate === null ? null : formatAmount(rate, this.locale);
  });
  protected readonly amountError = computed(() => {
    this.status();
    const control = this.form.controls.amount;
    if (!control.errors || (!this.submitted() && !control.touched)) return null;
    const server = control.errors[SERVER_ERROR];
    if (typeof server === 'string' && server) return server;
    return control.errors['required']
      ? $localize`:Erreur sous le montant d'une séance vide (proposé)@@billing.billable.rate.required:Indiquez un montant.`
      : $localize`:Erreur sous le montant d'une séance illisible ou nul (proposé)@@billing.billable.rate.invalid:Indiquez un montant supérieur à zéro, par exemple 60,00.`;
  });
  protected readonly serviceError = computed(() => {
    this.status();
    const server = this.form.controls.serviceId.errors?.[SERVER_ERROR];
    return typeof server === 'string' && server ? server : null;
  });

  constructor() {
    afterNextRender(() => this.amountField()?.nativeElement.focus());
  }

  ngOnInit(): void {
    const session = this.session();
    this.form.setValue({
      serviceId: session.serviceId ?? '',
      amount: session.amount === null ? '' : amountInput(session.amount, this.locale),
    });
  }

  /** Autre prestation : son prix dans « Montant » (le prix servi par les réglages, tel quel). */
  protected onService(): void {
    const id = this.form.controls.serviceId.value;
    const service = this.services().find((item) => item.id === id);
    if (service) this.form.controls.amount.setValue(amountInput(service.price, this.locale));
  }

  protected async submit(): Promise<void> {
    this.submitted.set(true);
    this.failure.set(null);
    if (this.form.invalid || this.sending()) return;
    const session = this.session();
    const { serviceId, amount } = this.form.getRawValue();
    const cents = parseAmount(amount);
    const patch: BillableSessionPatch = {};
    const serviceChanged = serviceId !== '' && serviceId !== (session.serviceId ?? '');
    if (serviceChanged) patch.serviceId = serviceId;
    // Q87 : le tarif du patient passe avant la prestation ; le montant part avec elle.
    if (serviceChanged || cents !== session.amount) patch.amount = cents;
    if (Object.keys(patch).length === 0) {
      this.closed.emit(false);
      return;
    }
    await this.send(patch);
  }

  /** « Revenir au tarif calculé » : le montant fixé et la prestation choisie sont effacés. */
  protected async reset(): Promise<void> {
    if (this.sending()) return;
    await this.send({ amount: null, serviceId: null });
  }

  protected cancel(): void {
    this.closed.emit(false);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    this.closed.emit(false);
  }

  private async send(patch: BillableSessionPatch): Promise<void> {
    this.sending.set(true);
    const outcome = await this.save()(patch);
    this.sending.set(false);
    if (outcome.ok) {
      this.closed.emit(true);
      return;
    }
    const applied = applyProblem(this.form, outcome.problem);
    if (applied.applied.length === 0) {
      this.failure.set(
        $localize`:Erreur de la fenêtre de tarif d'une séance (proposé)@@billing.billable.rate.failed:Le tarif n'a pas pu être enregistré. Réessayez.`,
      );
    }
  }
}
