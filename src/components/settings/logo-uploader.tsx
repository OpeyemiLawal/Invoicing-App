"use client";

/* eslint-disable @next/next/no-img-element -- previews use blob: and signed URLs */
import { useEffect, useRef, useState, useTransition } from "react";
import { ImageUp, LoaderCircle, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { removeLogo, uploadLogo } from "@/lib/actions/business";
import { LOGO_ACCEPT, LOGO_MAX_BYTES, LOGO_TYPES } from "@/lib/validation/logo";
import { FormAlert } from "@/components/forms/form-alert";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

export function LogoUploader({ logoUrl }: { logoUrl: string | null }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const shown = preview ?? logoUrl;

  function onFileChosen(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = ""; // allow choosing the same file again
    if (!file) return;
    setError(null);

    // Quick client-side checks; the server checks the actual file bytes again.
    if (!(file.type in LOGO_TYPES)) {
      setError("Upload a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > LOGO_MAX_BYTES) {
      setError("The logo must be 2 MB or smaller.");
      return;
    }

    setPreview(URL.createObjectURL(file));
    const formData = new FormData();
    formData.append("logo", file);

    startTransition(async () => {
      try {
        const result = await uploadLogo(formData);
        if (result.ok) {
          toast.success(result.message ?? "Logo updated.");
        } else {
          setError(result.error);
        }
      } catch {
        setError("The upload failed. Check your connection and try again.");
      }
      setPreview(null);
    });
  }

  function onRemove() {
    setError(null);
    startTransition(async () => {
      try {
        const result = await removeLogo();
        if (result.ok) toast.success(result.message ?? "Logo removed.");
        else setError(result.error);
      } catch {
        setError("Something went wrong. Check your connection and try again.");
      }
    });
  }

  return (
    <div className="grid gap-4">
      {error && <FormAlert>{error}</FormAlert>}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="relative flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border bg-muted/50">
          {shown ? (
            <img src={shown} alt="Business logo" className="size-full object-contain p-2" />
          ) : (
            <ImageUp className="size-6 text-muted-foreground" aria-hidden />
          )}
          {pending && (
            <div className="absolute inset-0 flex items-center justify-center bg-card/70">
              <LoaderCircle className="size-5 animate-spin" aria-label="Working…" />
            </div>
          )}
        </div>

        <div className="grid gap-2">
          <p className="text-sm text-muted-foreground">
            PNG, JPEG or WebP, up to 2 MB. A square image works best.
          </p>
          <div className="flex flex-wrap gap-2">
            <input
              ref={inputRef}
              type="file"
              accept={LOGO_ACCEPT}
              className="sr-only"
              tabIndex={-1}
              aria-hidden
              onChange={onFileChosen}
            />
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => inputRef.current?.click()}
            >
              <ImageUp aria-hidden />
              {logoUrl ? "Replace logo" : "Upload logo"}
            </Button>

            {logoUrl && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" disabled={pending}>
                    <Trash2 aria-hidden />
                    Remove
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Remove your logo?</AlertDialogTitle>
                    <AlertDialogDescription>
                      New invoices and receipts will be created without a logo until you upload
                      another one.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={onRemove}>Remove logo</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
