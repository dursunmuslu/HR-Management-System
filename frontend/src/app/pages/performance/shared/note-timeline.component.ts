import { CommonModule } from '@angular/common';
import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  CATEGORY_LABELS,
  EmployeeNoteItem,
  PRIORITY_LABELS,
  ROLE_LABELS
} from '../../../core/models/performance.model';
import { HrIconComponent } from '../../../shared/components/hr-icon.component';
import { formatDateTime, initials } from '../../../shared/utils/time-format';

export interface AcknowledgeEvent {
  note: EmployeeNoteItem;
  reply: string | null;
}

/**
 * Yönetici notları akışı.
 * viewer = EMPLOYEE  -> "Okudum" + yanıt
 * viewer = MANAGER   -> okundu durumu + silme
 */
@Component({
  selector: 'hr-note-timeline',
  standalone: true,
  imports: [CommonModule, FormsModule, HrIconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (notes().length === 0) {
      <div class="empty">
        <hr-icon name="message" [size]="28" />
        <strong>{{ viewer() === 'EMPLOYEE' ? 'Henüz yönetici notu yok' : 'Bu personele henüz not bırakılmadı' }}</strong>
        <span>{{ viewer() === 'EMPLOYEE' ? 'Yöneticileriniz geri bildirim bıraktığında burada görünür.' : 'Hedef altı konular için koçluk notu bırakabilirsiniz.' }}</span>
      </div>
    } @else {
      <ol class="timeline">
        @for (note of notes(); track note.id) {
          <li [class.unread]="!note.is_acknowledged" [class.praise]="note.category === 'TAKDIR'">
            <span class="avatar">{{ initials(note.author_name) }}</span>
            <div class="bubble">
              <header>
                <div>
                  <strong>{{ note.author_name }}</strong>
                  <small>{{ roleLabels[note.author_role] || note.author_role }} • {{ formatDateTime(note.created_at) }}</small>
                </div>
                <div class="tags">
                  <span class="cat" [class]="'cat c-' + note.category">{{ categoryLabels[note.category] }}</span>
                  @if (note.priority === 'HIGH') {
                    <span class="prio">{{ priorityLabels[note.priority] }}</span>
                  }
                </div>
              </header>

              @if (note.related_metric) {
                <span class="metric"><hr-icon name="target" [size]="12" /> {{ note.related_metric }}</span>
              }

              <p>{{ note.content }}</p>

              @if (note.employee_reply) {
                <div class="reply">
                  <hr-icon name="message" [size]="13" />
                  <div><strong>Personel yanıtı</strong><span>{{ note.employee_reply }}</span></div>
                </div>
              }

              <footer>
                @if (note.is_acknowledged) {
                  <span class="ack"><hr-icon name="checkCircle" [size]="14" /> Okundu • {{ formatDateTime(note.acknowledged_at) }}</span>
                } @else if (viewer() === 'MANAGER') {
                  <span class="pending"><hr-icon name="clock" [size]="14" /> Okunmayı bekliyor</span>
                }

                @if (viewer() === 'EMPLOYEE' && !note.is_acknowledged) {
                  @if (replyingId() === note.id) {
                    <div class="reply-form">
                      <textarea rows="2" maxlength="1000" placeholder="İsteğe bağlı yanıtınız…" [(ngModel)]="replyText"></textarea>
                      <div class="actions">
                        <button type="button" class="ghost" (click)="replyingId.set(null)">Vazgeç</button>
                        <button type="button" class="primary" [disabled]="busyId() === note.id" (click)="submit(note)">Okudum, gönder</button>
                      </div>
                    </div>
                  } @else {
                    <div class="actions">
                      <button type="button" class="ghost" (click)="startReply(note)">Yanıt yaz</button>
                      <button type="button" class="primary" [disabled]="busyId() === note.id" (click)="acknowledge.emit({ note: note, reply: null })">
                        <hr-icon name="check" [size]="14" /> Okudum
                      </button>
                    </div>
                  }
                }

                @if (viewer() === 'MANAGER' && canDelete(note)) {
                  <button type="button" class="icon" title="Notu sil" (click)="remove.emit(note)">
                    <hr-icon name="trash" [size]="15" />
                  </button>
                }
              </footer>
            </div>
          </li>
        }
      </ol>
    }
  `,
  styles: [`
    @use '../../../shared/styles/hr-ui' as ui;
    :host { display: block; }
    .empty { @include ui.empty-state; }
    .timeline { display: flex; flex-direction: column; gap: 14px; margin: 0; padding: 0; list-style: none; }
    li { display: flex; gap: 12px; }
    .avatar {
      display: grid; place-items: center; flex-shrink: 0;
      width: 38px; height: 38px; border-radius: 12px;
      background: ui.$ink; color: #fff; font-size: 13px; font-weight: 800;
    }
    .bubble {
      flex: 1; min-width: 0;
      padding: 14px 16px; border: 1px solid ui.$line; border-radius: 4px ui.$radius ui.$radius ui.$radius;
      background: ui.$surface;
    }
    li.unread .bubble { border-color: #bfdbfe; background: #f8fbff; box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.06); }
    li.praise .bubble { border-color: #a7f3d0; background: #f6fefa; }
    header { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
    header strong { display: block; color: ui.$ink; font-size: 14px; }
    header small { color: ui.$muted; font-size: 12px; }
    .tags { display: flex; gap: 6px; align-items: flex-start; }
    .cat { @include ui.badge(ui.$primary-ink, ui.$primary-soft); }
    .c-TAKDIR { color: ui.$success; background: ui.$success-soft; }
    .c-MOLA { color: #9a3412; background: ui.$meal-soft; }
    .c-PUANTAJ { color: ui.$violet; background: ui.$violet-soft; }
    .c-GENEL { color: ui.$text; background: ui.$line-soft; }
    .prio { @include ui.badge(ui.$danger, ui.$danger-soft); }
    .metric { display: inline-flex; align-items: center; gap: 4px; margin-top: 8px; color: ui.$muted; font-size: 12px; font-weight: 650; }
    p { margin: 8px 0 0; color: ui.$ink-2; font-size: 14px; line-height: 1.6; white-space: pre-line; }
    .reply {
      display: flex; gap: 8px; margin-top: 10px; padding: 10px 12px;
      border-radius: ui.$radius-sm; background: ui.$soft; color: ui.$muted; font-size: 13px;
      strong { display: block; color: ui.$ink-2; font-size: 12px; }
    }
    footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-top: 12px; }
    .ack { display: inline-flex; align-items: center; gap: 5px; color: ui.$success; font-size: 12px; font-weight: 700; }
    .pending { display: inline-flex; align-items: center; gap: 5px; color: ui.$warning; font-size: 12px; font-weight: 700; }
    .actions { display: flex; gap: 8px; margin-left: auto; }
    .reply-form { display: flex; flex-direction: column; gap: 8px; width: 100%; }
    textarea { @include ui.input; height: auto; padding: 10px 12px; resize: vertical; }
    button.primary { @include ui.btn-primary; height: 34px; font-size: 13px; }
    button.ghost { @include ui.btn-secondary; height: 34px; font-size: 13px; }
    button.icon {
      margin-left: auto; width: 32px; height: 32px; display: grid; place-items: center;
      border: 1px solid ui.$line; border-radius: 9px; background: ui.$surface; color: ui.$muted; cursor: pointer;
      &:hover { color: ui.$danger; border-color: #fecaca; background: ui.$danger-soft; }
    }
  `]
})
export class NoteTimelineComponent {
  readonly notes = input.required<EmployeeNoteItem[]>();
  readonly viewer = input<'EMPLOYEE' | 'MANAGER'>('EMPLOYEE');
  readonly currentUserId = input<number | null>(null);
  readonly isCompanyManager = input(false);
  readonly busyId = input<number | null>(null);

  readonly acknowledge = output<AcknowledgeEvent>();
  readonly remove = output<EmployeeNoteItem>();

  readonly replyingId = signal<number | null>(null);
  replyText = '';

  readonly categoryLabels = CATEGORY_LABELS;
  readonly priorityLabels = PRIORITY_LABELS;
  readonly roleLabels = ROLE_LABELS;
  readonly formatDateTime = formatDateTime;
  readonly initials = initials;

  startReply(note: EmployeeNoteItem): void {
    this.replyText = '';
    this.replyingId.set(note.id);
  }

  submit(note: EmployeeNoteItem): void {
    this.acknowledge.emit({ note, reply: this.replyText.trim() || null });
    this.replyingId.set(null);
  }

  canDelete(note: EmployeeNoteItem): boolean {
    return this.isCompanyManager() || (this.currentUserId() !== null && note.author_user_id === this.currentUserId());
  }
}
