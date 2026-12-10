"use client";

import { useState } from "react";
import { Download, MessageCircle, Printer, Share2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

/** Nigerian numbers to WhatsApp's international format (0803… -> 234803…). */
export function toWhatsAppNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("234") && digits.length >= 12) return digits;
  if (digits.startsWith("0") && digits.length === 11) return `234${digits.slice(1)}`;
  return digits.length >= 10 ? digits : null;
}

/**
 * View/print, download and share a PDF document.
 * Sharing attaches the PDF where the device supports it (most phones). Otherwise
 * it opens WhatsApp with a prepared message; the PDF must then be attached by hand
 * (a WhatsApp link cannot carry a file), and we say so.
 */
export function DocumentActions({
  pdfUrl,
  filename,
  shareTitle,
  shareText,
  phone,
}: {
  pdfUrl: string;
  filename: string;
  shareTitle: string;
  shareText: string;
  phone: string | null;
}) {
  const [sharing, setSharing] = useState(false);
  const wa = toWhatsAppNumber(phone);
  const whatsappHref = `https://wa.me/${wa ?? ""}?text=${encodeURIComponent(shareText)}`;

  async function share() {
    setSharing(true);
    try {
      const res = await fetch(pdfUrl);
      if (!res.ok) throw new Error("download failed");
      const file = new File([await res.blob()], filename, { type: "application/pdf" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: shareTitle, text: shareText });
      } else {
        window.open(whatsappHref, "_blank", "noopener");
        toast.info("WhatsApp opened with a message. Download the PDF and attach it in the chat.");
      }
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") toast.error("Sharing didn't work. Download the PDF and share it instead.");
    } finally {
      setSharing(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline">
        <a href={pdfUrl} target="_blank" rel="noopener">
          <Printer aria-hidden />
          View / print
        </a>
      </Button>
      <Button asChild variant="outline">
        <a href={`${pdfUrl}?download=1`} download={filename}>
          <Download aria-hidden />
          Download PDF
        </a>
      </Button>
      <Button variant="outline" onClick={share} disabled={sharing}>
        <Share2 aria-hidden />
        Share
      </Button>
      <Button asChild variant="ghost">
        <a href={whatsappHref} target="_blank" rel="noopener" title="Opens WhatsApp with a prepared message. Attach the PDF yourself.">
          <MessageCircle aria-hidden />
          WhatsApp message
        </a>
      </Button>
    </div>
  );
}
