import React from 'react';
import { Bell, Mail, MessageCircle, Smartphone } from 'lucide-react';
import clsx from 'clsx';
import type { OrbiTalkChannel, OrbiTalkLanguage, OrbiTalkMessageType } from '../../types';

interface OrbiTalkPreviewCardProps {
  channel: OrbiTalkChannel;
  language: OrbiTalkLanguage;
  messageType: OrbiTalkMessageType;
  templateName: string;
  subject: string;
  body: string;
  fromEmail?: string;
  missingVars?: string[];
}

export function OrbiTalkPreviewCard({
  channel,
  language,
  messageType,
  templateName,
  subject,
  body,
  fromEmail,
  missingVars = [],
}: OrbiTalkPreviewCardProps) {
  const charCount = body.length;
  const smsSegments = Math.max(1, Math.ceil(charCount / 160));
  const channelLabel =
    channel === 'sms'
      ? 'SMS · ORBI Talk Gateway'
      : channel === 'whatsapp'
      ? 'WhatsApp · ORBI Talk Gateway'
      : channel === 'email'
      ? 'Email · ORBI Talk Gateway'
      : 'Push · Firebase Admin (FCM)';

  return (
    <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/50">
        <div className="flex items-center gap-2 min-w-0">
          {channel === 'sms' && <Smartphone className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />}
          {channel === 'email' && <Mail className="w-4 h-4 text-[var(--color-orbi-accent)] shrink-0" />}
          {channel === 'whatsapp' && <MessageCircle className="w-4 h-4 text-[var(--color-orbi-success)] shrink-0" />}
          {channel === 'push' && <Bell className="w-4 h-4 text-[var(--color-orbi-warning)] shrink-0" />}
          <span className="text-xs font-medium text-[var(--color-orbi-text)] truncate">{channelLabel}</span>
        </div>
        <span className="text-[11px] font-mono text-[var(--color-orbi-text-muted)] whitespace-nowrap shrink-0">
          {language.toUpperCase()} · {messageType}
        </span>
      </div>

      <div className="p-4">
        {channel === 'email' ? (
          <div className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/70 p-4 space-y-3">
            <div className="space-y-1 text-xs border-b border-[var(--color-orbi-border)] pb-3">
              <div className="flex items-center gap-2">
                <span className="text-[var(--color-orbi-text-muted)] w-14 shrink-0">From</span>
                <span className="text-[var(--color-orbi-text)] font-mono truncate">
                  {fromEmail || 'ORBI Support <support@orbifinancial.com>'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[var(--color-orbi-text-muted)] w-14 shrink-0">Subject</span>
                <span className="text-[var(--color-orbi-text)] font-medium truncate">
                  {subject || '(no subject)'}
                </span>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[var(--color-orbi-text-secondary)] whitespace-pre-wrap break-words">
              {body || 'Select a template and populate variables to preview the rendered message.'}
            </p>
          </div>
        ) : channel === 'push' ? (
          <div className="rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/70 p-3.5 max-w-md mx-auto">
            <div className="flex items-center justify-between text-[11px] text-[var(--color-orbi-text-muted)] mb-1.5">
              <span className="font-semibold text-[var(--color-orbi-text)] tracking-wide">ORBI Financial</span>
              <span className="font-numeric">now</span>
            </div>
            {subject && (
              <p className="text-xs font-semibold text-[var(--color-orbi-text)] mb-1">{subject}</p>
            )}
            <p className="text-xs leading-relaxed text-[var(--color-orbi-text-secondary)] whitespace-pre-wrap break-words">
              {body || 'Push notification copy preview.'}
            </p>
          </div>
        ) : (
          <div className="max-w-md mx-auto rounded-lg border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/70 p-3.5">
            <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-[var(--color-orbi-border)]">
              <span className="text-xs font-semibold text-[var(--color-orbi-text)]">
                {channel === 'whatsapp' ? 'ORBI Official Business' : 'ORBI'}
              </span>
              <span className="text-[11px] text-[var(--color-orbi-text-muted)]">
                {channel === 'whatsapp' ? 'Verified sender' : 'Alphanumeric ID'}
              </span>
            </div>
            <div
              className={clsx(
                'rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words border',
                channel === 'whatsapp'
                  ? 'border-[var(--color-orbi-success)]/25 bg-[var(--color-orbi-success)]/8 text-[var(--color-orbi-text)]'
                  : 'border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface-elevated)] text-[var(--color-orbi-text)]',
              )}
            >
              {body || 'Select a template to preview live rendered text.'}
            </div>
          </div>
        )}

        <div className="mt-3 pt-3 border-t border-[var(--color-orbi-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--color-orbi-text-muted)]">
          <span className="font-mono truncate">
            templateName: <strong className="text-[var(--color-orbi-text-secondary)]">{templateName || '—'}</strong>
          </span>
          <span className="font-numeric whitespace-nowrap shrink-0">
            {charCount} chars{channel === 'sms' ? ` · ${smsSegments} SMS segment${smsSegments === 1 ? '' : 's'}` : ''}
          </span>
        </div>

        {missingVars.length > 0 && (
          <p className="mt-2 text-[11px] text-[var(--color-orbi-warning)]">
            Unfilled variables: <span className="font-mono">{missingVars.join(', ')}</span>
          </p>
        )}
      </div>
    </div>
  );
}
