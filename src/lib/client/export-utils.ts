"use client";

import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { formatManilaDateTime, formatPhp } from "@/lib/date";
import type { ReceiptDTO } from "@/types/contracts";

/**
 * Formats currency with "PHP " prefix for jsPDF built-in fonts that lack the ₱ glyph.
 */
function formatPdfPhp(value: string | number): string {
  const num = typeof value === "number" ? value : Number(value);
  const safe = Number.isFinite(num) ? num : 0;
  return `PHP ${safe.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) {
    return "";
  }
  const str = String(value);
  // Neutralize spreadsheet formula injection while preserving plain text
  const sanitized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\r\n]/.test(sanitized)) {
    return `"${sanitized.replace(/"/g, '""')}"`;
  }
  return sanitized;
}

/**
 * Exports tabular data to a UTF-8 BOM CSV file and triggers a browser download.
 */
export function exportToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<string | number | boolean | null | undefined>>
): void {
  const headerLine = headers.map(escapeCsvCell).join(",");
  const bodyLines = rows.map((row) => row.map(escapeCsvCell).join(","));
  const csvContent = "\uFEFF" + [headerLine, ...bodyLines].join("\r\n");

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Generates and downloads a compact official payment receipt PDF using jsPDF.
 */
export function downloadReceiptPdf(receipt: ReceiptDTO): void {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: [90, 175],
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 7;
  const contentWidth = pageWidth - marginX * 2;
  let y = 10;

  // Header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);
  doc.text(receipt.gymName.toUpperCase(), pageWidth / 2, y, { align: "center" });
  y += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  if (receipt.gymAddress) {
    const addrLines = doc.splitTextToSize(receipt.gymAddress, contentWidth);
    doc.text(addrLines, pageWidth / 2, y, { align: "center" });
    y += addrLines.length * 3.5;
  }
  if (receipt.gymContact) {
    doc.text(receipt.gymContact, pageWidth / 2, y, { align: "center" });
    y += 4;
  }

  // Divider
  y += 1.5;
  doc.setDrawColor(203, 213, 225);
  doc.setLineDashPattern([1, 1], 0);
  doc.line(marginX, y, pageWidth - marginX, y);
  doc.setLineDashPattern([], 0);
  y += 5;

  // Title & Status
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(15, 23, 42);
  doc.text("OFFICIAL PAYMENT RECEIPT", marginX, y);
  y += 5;

  doc.setFont("courier", "bold");
  doc.setFontSize(8.5);
  doc.text(receipt.receiptNumber, marginX, y);

  if (receipt.status === "VOIDED") {
    doc.setTextColor(220, 38, 38);
    doc.setFont("helvetica", "bold");
    doc.text("[VOIDED]", pageWidth - marginX, y, { align: "right" });
  } else {
    doc.setTextColor(5, 150, 105);
    doc.setFont("helvetica", "bold");
    doc.text("[PAID]", pageWidth - marginX, y, { align: "right" });
  }
  y += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Date/Time: ${formatManilaDateTime(receipt.paidAt)} PHT`, marginX, y);
  y += 4.5;

  // Divider
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // Customer info
  doc.setFontSize(8);
  doc.setTextColor(15, 23, 42);
  doc.text("Customer:", marginX, y);
  doc.setFont("helvetica", "bold");
  doc.text(receipt.payerName, marginX + 18, y);
  y += 4.5;

  doc.setFont("helvetica", "normal");
  doc.text("Gym ID:", marginX, y);
  doc.setFont("courier", "bold");
  doc.text(receipt.gymId ?? "Walk-In", marginX + 18, y);
  y += 5;

  // Divider
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;

  // Line Item
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("DESCRIPTION", marginX, y);
  doc.text("AMOUNT", pageWidth - marginX, y, { align: "right" });
  y += 4.5;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  const planLines = doc.splitTextToSize(receipt.planNameSnapshot, contentWidth - 26);
  doc.text(planLines, marginX, y);
  doc.text(formatPdfPhp(receipt.amount), pageWidth - marginX, y, {
    align: "right",
  });
  y += Math.max(planLines.length * 4, 5) + 2;

  // Total
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.text("TOTAL PAID (CASH)", marginX, y);
  doc.text(formatPdfPhp(receipt.amount), pageWidth - marginX, y, {
    align: "right",
  });
  y += 5;

  if (receipt.status === "VOIDED") {
    y += 2;
    doc.setFillColor(254, 242, 242);
    doc.setDrawColor(239, 68, 68);
    doc.rect(marginX, y, contentWidth, 18, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(185, 28, 28);
    doc.text("RECEIPT VOIDED", marginX + 2.5, y + 4.5);
    doc.setFont("helvetica", "normal");
    if (receipt.voidedAt) {
      doc.text(
        `Voided: ${formatManilaDateTime(receipt.voidedAt)} PHT`,
        marginX + 2.5,
        y + 8.5
      );
    }
    if (receipt.voidReason) {
      const reasonLines = doc.splitTextToSize(
        `Reason: ${receipt.voidReason}`,
        contentWidth - 5
      );
      doc.text(reasonLines.slice(0, 2), marginX + 2.5, y + 12.5);
    }
    y += 22;
  }

  // Footer
  y += 3;
  doc.setDrawColor(203, 213, 225);
  doc.line(marginX, y, pageWidth - marginX, y);
  y += 5;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("* Full cash payment. Non-refundable. *", pageWidth / 2, y, {
    align: "center",
  });

  doc.save(`${receipt.receiptNumber}.pdf`);
}

export interface ReportPdfOptions {
  title: string;
  subtitle?: string;
  dateRangeLabel?: string;
  gymName?: string;
  summaryItems?: Array<{ label: string; value: string }>;
  columns: string[];
  rows: Array<Array<string | number>>;
  filename: string;
}

/**
 * Generates and downloads a formatted A4 landscape/portrait report PDF via jsPDF + autoTable.
 */
export function downloadReportPdf(options: ReportPdfOptions): void {
  const orientation = options.columns.length > 5 ? "landscape" : "portrait";
  const doc = new jsPDF({
    orientation,
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 14;
  let y = 16;

  // Brand + Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(15, 23, 42);
  doc.text(options.gymName ?? "GymFlow Fitness", marginX, y);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `Generated: ${formatManilaDateTime(new Date())} PHT`,
    pageWidth - marginX,
    y,
    { align: "right" }
  );
  y += 7;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(5, 150, 105);
  doc.text(options.title, marginX, y);
  y += 5;

  if (options.subtitle || options.dateRangeLabel) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    const meta = [options.subtitle, options.dateRangeLabel]
      .filter(Boolean)
      .join("  |  ");
    doc.text(meta, marginX, y);
    y += 6;
  }

  // Optional summary cards row
  if (options.summaryItems && options.summaryItems.length > 0) {
    const count = options.summaryItems.length;
    const gap = 3;
    const boxWidth = (pageWidth - marginX * 2 - gap * (count - 1)) / count;
    options.summaryItems.forEach((item, index) => {
      const x = marginX + index * (boxWidth + gap);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(x, y, boxWidth, 14, 1.5, 1.5, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7);
      doc.setTextColor(100, 116, 139);
      doc.text(item.label.toUpperCase(), x + 3, y + 5);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(15, 23, 42);
      // Replace ₱ with PHP in PDF rendering to ensure crisp font output
      const safeVal = item.value.replace(/₱/g, "PHP ");
      doc.text(safeVal, x + 3, y + 11);
    });
    y += 19;
  }

  // Sanitize any ₱ inside table cells for Helvetica font compatibility
  const cleanRows = options.rows.map((row) =>
    row.map((cell) =>
      typeof cell === "string" ? cell.replace(/₱/g, "PHP ") : String(cell)
    )
  );

  autoTable(doc, {
    startY: y,
    head: [options.columns],
    body: cleanRows,
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 8.5,
      cellPadding: 3,
      textColor: [15, 23, 42],
      lineColor: [226, 232, 240],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text(
        `Page ${data.pageNumber} of ${pageCount}`,
        pageWidth - marginX,
        doc.internal.pageSize.getHeight() - 8,
        { align: "right" }
      );
    },
  });

  const safeFilename = options.filename.endsWith(".pdf")
    ? options.filename
    : `${options.filename}.pdf`;
  doc.save(safeFilename);
}

/**
 * Formats Philippine Peso amounts for UI display (re-exported convenience helper).
 */
export { formatPhp };

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    return null;
  }
  return new AudioCtx();
}

/**
 * Plays a short pleasant two-note ascending chime via Web Audio API for check-in success.
 */
export function playSuccessChime(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = [
      { freq: 587.33, start: 0, duration: 0.1 }, // D5
      { freq: 880.0, start: 0.09, duration: 0.18 }, // A5
    ];

    for (const note of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(0.18, now + note.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + note.start + note.duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.duration + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 500);
  } catch {
    // Ignore Web Audio errors when autoplay/audio is restricted
  }
}

/**
 * Plays a distinct double-low tone via Web Audio API for blocked/expired check-ins.
 */
export function playErrorTone(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const pulses = [
      { freq: 220, start: 0, duration: 0.14 },
      { freq: 175, start: 0.17, duration: 0.22 },
    ];

    for (const pulse of pulses) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(pulse.freq, now + pulse.start);

      gain.gain.setValueAtTime(0.001, now + pulse.start);
      gain.gain.exponentialRampToValueAtTime(0.22, now + pulse.start + 0.015);
      gain.gain.exponentialRampToValueAtTime(
        0.001,
        now + pulse.start + pulse.duration
      );

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + pulse.start);
      osc.stop(now + pulse.start + pulse.duration + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 600);
  } catch {
    // Ignore Web Audio errors when autoplay/audio is restricted
  }
}
