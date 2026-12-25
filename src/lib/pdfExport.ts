import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { ActorActivityEntry, ActorWallet, AgentProfile } from '../types';

export interface PdfSummaryItem {
  label: string;
  value: string;
}

function formatAmount(amount: number, currency: string): string {
  return `${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} ${currency}`;
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 10)} ${d.toISOString().slice(11, 16)} UTC`;
}

function drawHeaderAndFooter(
  doc: jsPDF,
  title: string,
  subtitle: string,
  summaryItems: PdfSummaryItem[]
) {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Brand header band
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, pageWidth, 24, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('ORBI', 14, 11);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(203, 213, 225);
  doc.text(`|  ${title}`, 30, 11);

  doc.setFontSize(8);
  doc.setTextColor(148, 163, 184);
  doc.text(subtitle, 14, 18);
  doc.text(`Generated: ${formatTimestamp(new Date().toISOString())}`, pageWidth - 14, 11, {
    align: 'right',
  });

  // Summary strip
  let startY = 30;
  if (summaryItems.length > 0) {
    const gap = 4;
    const cardWidth = (pageWidth - 28 - gap * (summaryItems.length - 1)) / summaryItems.length;
    summaryItems.forEach((item, idx) => {
      const x = 14 + idx * (cardWidth + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, 29, cardWidth, 14, 2, 2, 'FD');

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x + 4, 34.2);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(15, 23, 42);
      doc.text(item.value, x + 4, 40.2);
    });
    startY = 48;
  }

  return startY;
}

function finalizeFooters(doc: jsPDF) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text('ORBI Operations — Confidential Agent Ledger Statement', 14, pageHeight - 7);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - 14, pageHeight - 7, { align: 'right' });
  }
}

export function downloadAgentTransactionsPdf(options: {
  title: string;
  subtitle: string;
  filename: string;
  summaryItems: PdfSummaryItem[];
  entries: ActorActivityEntry[];
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawHeaderAndFooter(doc, options.title, options.subtitle, options.summaryItems);

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 14 },
    head: [[
      'Reference',
      'Date (UTC)',
      'Agent',
      'Operation',
      'Dir',
      'Counterparty / Note',
      'Amount',
      'Fee / Comm.',
      'Status',
      'Actor',
    ]],
    body: options.entries.length > 0
      ? options.entries.map((e) => [
          e.reference,
          formatTimestamp(e.timestamp).replace(' UTC', ''),
          `${e.actorName}\n(${e.actorId})`,
          e.kind.replace(/_/g, ' '),
          e.direction,
          e.note ? `${e.counterparty}\n${e.note}` : e.counterparty,
          `${e.direction === 'IN' ? '+' : e.direction === 'OUT' ? '-' : ''}${formatAmount(e.amount, e.currency)}`,
          e.fee > 0 ? formatAmount(e.fee, e.currency) : '—',
          e.status.replace(/_/g, ' '),
          e.actor,
        ])
      : [['—', '—', '—', 'No transactions match current filters', '—', '—', '—', '—', '—', '—']],
    theme: 'striped',
    headStyles: {
      fillColor: [16, 185, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      cellPadding: 2.5,
    },
    styles: {
      fontSize: 7,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      valign: 'top',
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 22 },
      1: { cellWidth: 25 },
      2: { cellWidth: 32 },
      3: { cellWidth: 26 },
      4: { cellWidth: 11, halign: 'center' },
      5: { cellWidth: 55 },
      6: { cellWidth: 28, halign: 'right' },
      7: { cellWidth: 22, halign: 'right' },
      8: { cellWidth: 19, halign: 'center' },
      9: { cellWidth: 24 },
    },
  });

  finalizeFooters(doc);
  doc.save(options.filename);
}

export function downloadAgentWalletsPdf(options: {
  title: string;
  subtitle: string;
  filename: string;
  summaryItems: PdfSummaryItem[];
  rows: { agent: AgentProfile; wallet: ActorWallet }[];
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawHeaderAndFooter(doc, options.title, options.subtitle, options.summaryItems);

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 14 },
    head: [[
      'Wallet ID',
      'Agent Outlet',
      'Agent Code',
      'Wallet Label',
      'Currency',
      'Available Balance',
      'Held Balance',
      'Status',
      'Account Reference',
    ]],
    body: options.rows.length > 0
      ? options.rows.map(({ agent, wallet }) => [
          wallet.id,
          agent.name,
          agent.agentCode,
          wallet.label,
          wallet.currency,
          formatAmount(wallet.availableBalance, wallet.currency),
          wallet.heldBalance > 0 ? formatAmount(wallet.heldBalance, wallet.currency) : '—',
          wallet.status,
          wallet.accountRef,
        ])
      : [['—', 'No wallets match current filters', '—', '—', '—', '—', '—', '—', '—']],
    theme: 'striped',
    headStyles: {
      fillColor: [16, 185, 129],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      cellPadding: 2.5,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.4,
      textColor: [30, 41, 59],
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      4: { halign: 'center' },
      5: { halign: 'right' },
      6: { halign: 'right' },
      7: { halign: 'center' },
    },
  });

  finalizeFooters(doc);
  doc.save(options.filename);
}

export interface ActorLedgerPdfPosting {
  reference: string;
  timestamp: string;
  direction: string;
  debitSourceLabel: string;
  debitSourceGl: string;
  creditDestLabel: string;
  creditDestGl: string;
  debitAmount: number;
  creditAmount: number;
  currency: string;
  runningBalance: number;
  status: string;
  description: string;
}

export function downloadActorLedgerPdf(options: {
  title: string;
  subtitle: string;
  filename: string;
  accentColor?: [number, number, number];
  summaryItems: PdfSummaryItem[];
  postings: ActorLedgerPdfPosting[];
}) {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const startY = drawHeaderAndFooter(doc, options.title, options.subtitle, options.summaryItems);
  const headFill = options.accentColor || [11, 87, 208];

  autoTable(doc, {
    startY,
    margin: { left: 14, right: 14, bottom: 14 },
    head: [[
      'Reference',
      'Date (UTC)',
      'Dir',
      'Debit Source (DR) & GL',
      'Credit Destination (CR) & GL',
      'Debit (DR)',
      'Credit (CR)',
      'Running Bal.',
      'Status',
    ]],
    body: options.postings.length > 0
      ? options.postings.map((p) => [
          p.reference,
          formatTimestamp(p.timestamp).replace(' UTC', ''),
          p.direction,
          `${p.debitSourceLabel}\nGL ${p.debitSourceGl}`,
          `${p.creditDestLabel}\nGL ${p.creditDestGl}`,
          p.debitAmount > 0 ? formatAmount(p.debitAmount, p.currency) : '—',
          p.creditAmount > 0 ? formatAmount(p.creditAmount, p.currency) : '—',
          formatAmount(p.runningBalance, p.currency),
          p.status.replace(/_/g, ' '),
        ])
      : [['—', '—', '—', 'No ledger postings match current filters', '—', '—', '—', '—', '—']],
    theme: 'striped',
    headStyles: {
      fillColor: headFill,
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: 7.5,
      cellPadding: 2.4,
    },
    styles: {
      fontSize: 7,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      valign: 'top',
      overflow: 'linebreak',
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 24 },
      1: { cellWidth: 25 },
      2: { cellWidth: 14, halign: 'center' },
      3: { cellWidth: 58 },
      4: { cellWidth: 58 },
      5: { cellWidth: 24, halign: 'right' },
      6: { cellWidth: 24, halign: 'right' },
      7: { cellWidth: 25, halign: 'right' },
      8: { cellWidth: 17, halign: 'center' },
    },
  });

  finalizeFooters(doc);
  doc.save(options.filename);
}

