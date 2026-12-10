"use client";

import { useState, useTransition } from "react";
import { Check, EyeOff, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import {
  addMeasurementField,
  renameMeasurementField,
  setMeasurementFieldHidden,
} from "@/lib/actions/measurements";
import { applyServerErrors } from "@/lib/forms";
import { measurementFieldSchema, type MeasurementFieldValues } from "@/lib/validation/measurements";
import { FormAlert } from "@/components/forms/form-alert";
import { SubmitButton } from "@/components/forms/submit-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Field = { id: string; name: string; unit: string; is_default: boolean; archived_at: string | null };

function AddFieldForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const form = useForm<MeasurementFieldValues>({
    resolver: zodResolver(measurementFieldSchema),
    defaultValues: { name: "" },
  });
  const fieldError = form.formState.errors.name?.message;

  const onSubmit = form.handleSubmit((values) => {
    setError(null);
    startTransition(async () => {
      try {
        const result = await addMeasurementField(values);
        if (result.ok) {
          toast.success(result.message);
          form.reset({ name: "" });
        } else {
          applyServerErrors(result, form.setError);
          setError(result.error);
        }
      } catch {
        setError("Something went wrong. Check your connection and try again.");
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-2">
      {error && <FormAlert>{error}</FormAlert>}
      <Label htmlFor="new-field">Add a custom field</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="new-field"
          placeholder="e.g. Agbada length"
          aria-invalid={Boolean(fieldError)}
          aria-describedby={fieldError ? "new-field-error" : undefined}
          {...form.register("name")}
        />
        <SubmitButton pending={pending} pendingText="Adding…">
          <Plus aria-hidden />
          Add field
        </SubmitButton>
      </div>
      {fieldError && <p id="new-field-error" role="alert" className="text-xs text-destructive">{fieldError}</p>}
    </form>
  );
}

function FieldRow({ field }: { field: Field }) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(field.name);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const hidden = Boolean(field.archived_at);

  function run(action: () => Promise<{ ok: boolean; message?: string; error?: string }>, onOk?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          toast.success(result.message ?? "Saved.");
          onOk?.();
        } else setError(result.error ?? "Something went wrong.");
      } catch {
        setError("Something went wrong. Check your connection and try again.");
      }
    });
  }

  return (
    <li className="grid gap-1 py-2.5">
      <div className="flex items-center gap-2">
        {editing ? (
          <form
            className="flex flex-1 items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(() => renameMeasurementField(field.id, { name }), () => setEditing(false));
            }}
          >
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              aria-label={`New name for ${field.name}`}
              autoFocus
              className="h-8"
            />
            <Button type="submit" size="icon" variant="ghost" disabled={pending} aria-label="Save name">
              <Check />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label="Cancel rename"
              onClick={() => {
                setEditing(false);
                setName(field.name);
                setError(null);
              }}
            >
              <X />
            </Button>
          </form>
        ) : (
          <>
            <span className={hidden ? "flex-1 text-muted-foreground" : "flex-1"}>
              {field.name} <span className="text-xs text-muted-foreground">({field.unit})</span>
            </span>
            {!field.is_default && <Badge variant="outline">Custom</Badge>}
            {!hidden && (
              <Button size="sm" variant="ghost" onClick={() => setEditing(true)} disabled={pending}>
                <Pencil aria-hidden />
                <span className="sr-only sm:not-sr-only">Rename</span>
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => setMeasurementFieldHidden(field.id, !hidden))}
            >
              {hidden ? <RotateCcw aria-hidden /> : <EyeOff aria-hidden />}
              <span className="sr-only sm:not-sr-only">{hidden ? "Restore" : "Hide"}</span>
            </Button>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </li>
  );
}

export function MeasurementFieldsManager({ fields }: { fields: Field[] }) {
  const active = fields.filter((f) => !f.archived_at);
  const hidden = fields.filter((f) => f.archived_at);

  return (
    <div className="grid grid-cols-1 gap-6">
      <AddFieldForm />
      <div className="grid gap-1">
        <h3 className="text-sm font-medium">In use ({active.length})</h3>
        <ul className="divide-y">{active.map((f) => <FieldRow key={f.id} field={f} />)}</ul>
      </div>
      {hidden.length > 0 && (
        <div className="grid gap-1">
          <h3 className="text-sm font-medium">Hidden ({hidden.length})</h3>
          <p className="text-xs text-muted-foreground">
            Hidden fields don&apos;t appear on new measurement forms. Past measurements still show them.
          </p>
          <ul className="divide-y">{hidden.map((f) => <FieldRow key={f.id} field={f} />)}</ul>
        </div>
      )}
    </div>
  );
}
