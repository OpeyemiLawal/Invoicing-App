"use client";

import { useState, useTransition } from "react";
import { Check, ChevronDown, EyeOff, MoreHorizontal, Pencil, Plus, RotateCcw, Shirt, X } from "lucide-react";
import { toast } from "sonner";

import {
  addGarment,
  addMeasurementField,
  addStyle,
  renameGarment,
  renameMeasurementField,
  renameStyle,
  setGarmentHidden,
  setMeasurementFieldHidden,
  setStyleHidden,
} from "@/lib/actions/measurements";
import type { ActionResult } from "@/lib/actions/result";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type Garment = { id: string; name: string; sort_order: number; archived_at: string | null };
type Style = { id: string; garment_id: string; name: string; sort_order: number; archived_at: string | null };
type Field = {
  id: string;
  name: string;
  sort_order: number;
  is_default: boolean;
  archived_at: string | null;
  garment_id: string | null;
  varies_by_style: boolean;
};

/* -------------------------------------------------------------------------- */
/* Shared bits                                                                  */
/* -------------------------------------------------------------------------- */

function useAction() {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function run(action: () => Promise<ActionResult>, onOk?: () => void) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          toast.success(result.message ?? "Saved.");
          onOk?.();
        } else {
          setError(result.error);
        }
      } catch {
        setError("Something went wrong. Check your connection and try again.");
      }
    });
  }
  return { pending, error, setError, run };
}

/** Inline "rename" editor used by garments, styles and fields. */
function RenameForm({
  initial,
  label,
  onSave,
  onCancel,
  pending,
}: {
  initial: string;
  label: string;
  onSave: (name: string) => void;
  onCancel: () => void;
  pending: boolean;
}) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="flex flex-1 items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        onSave(name);
      }}
    >
      <Input
        value={name}
        onChange={(e) => setName(e.target.value)}
        aria-label={label}
        autoFocus
        maxLength={60}
        className="h-9"
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <Button type="submit" size="icon" variant="ghost" disabled={pending} aria-label="Save name">
        <Check />
      </Button>
      <Button type="button" size="icon" variant="ghost" aria-label="Cancel" onClick={onCancel}>
        <X />
      </Button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Styles                                                                       */
/* -------------------------------------------------------------------------- */

function StyleChip({ style }: { style: Style }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useAction();
  const hidden = Boolean(style.archived_at);

  if (editing) {
    return (
      <div className="grid w-full grid-cols-1 gap-1 sm:w-auto sm:min-w-64">
        <RenameForm
          initial={style.name}
          label={`New name for ${style.name}`}
          pending={pending}
          onCancel={() => setEditing(false)}
          onSave={(name) => run(() => renameStyle(style.id, { name }), () => setEditing(false))}
        />
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <span className="inline-flex flex-col gap-1">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={pending}
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-full border bg-card px-3.5 text-sm outline-none transition-colors hover:border-primary/40 hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/40",
              hidden && "border-dashed text-muted-foreground",
            )}
          >
            {style.name}
            <ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
            <span className="sr-only">options</span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start">
          {!hidden && (
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              <Pencil aria-hidden /> Rename
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onSelect={() => run(() => setStyleHidden(style.id, !hidden))}>
            {hidden ? <RotateCcw aria-hidden /> : <EyeOff aria-hidden />} {hidden ? "Restore" : "Hide"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {error && <span role="alert" className="text-xs text-destructive">{error}</span>}
    </span>
  );
}

function AddStyleForm({ garment }: { garment: Garment }) {
  const [name, setName] = useState("");
  const { pending, error, run } = useAction();
  const inputId = `add-style-${garment.id}`;
  return (
    <form
      className="grid grid-cols-1 gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addStyle(garment.id, { name }), () => setName(""));
      }}
    >
      <Label htmlFor={inputId} className="sr-only">
        New style for {garment.name}
      </Label>
      <div className="flex gap-1.5">
        <Input
          id={inputId}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Add a style, e.g. Slim fit"
          maxLength={40}
          className="h-9 sm:w-56"
        />
        <Button type="submit" variant="outline" className="h-9" disabled={pending || !name.trim()}>
          <Plus aria-hidden />
          <span className="max-sm:sr-only">Add style</span>
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Fields                                                                       */
/* -------------------------------------------------------------------------- */

function FieldRow({ field, styleNames }: { field: Field; styleNames: string[] }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useAction();
  const hidden = Boolean(field.archived_at);

  return (
    <li className="grid grid-cols-1 gap-1 border-b py-1.5">
      <div className="flex min-h-9 items-center gap-2">
        {editing ? (
          <RenameForm
            initial={field.name}
            label={`New name for ${field.name}`}
            pending={pending}
            onCancel={() => setEditing(false)}
            onSave={(name) => run(() => renameMeasurementField(field.id, { name }), () => setEditing(false))}
          />
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <span className={cn("font-medium", hidden && "font-normal text-muted-foreground")}>{field.name}</span>
              {field.varies_by_style && (
                <span className="block truncate text-xs text-muted-foreground">
                  {styleNames.length ? styleNames.join(", ") : "One value per style"}
                </span>
              )}
            </div>
            {field.varies_by_style && <Badge variant="info">Per style</Badge>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" disabled={pending} aria-label={`Options for ${field.name}`}>
                  <MoreHorizontal />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!hidden && (
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    <Pencil aria-hidden /> Rename
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => run(() => setMeasurementFieldHidden(field.id, !hidden))}>
                  {hidden ? <RotateCcw aria-hidden /> : <EyeOff aria-hidden />} {hidden ? "Restore" : "Hide"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </li>
  );
}

function AddFieldForm({ garment, hasStyles }: { garment: Garment | null; hasStyles: boolean }) {
  const [name, setName] = useState("");
  const [perStyle, setPerStyle] = useState(false);
  const { pending, error, run } = useAction();
  const key = garment?.id ?? "other";

  return (
    <form
      className="grid grid-cols-1 gap-2 rounded-xl border border-dashed p-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () => addMeasurementField({ name, garmentId: garment?.id ?? null, variesByStyle: garment ? perStyle : false }),
          () => {
            setName("");
            setPerStyle(false);
          },
        );
      }}
    >
      <Label htmlFor={`add-field-${key}`}>Add a field{garment ? ` to ${garment.name}` : ""}</Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id={`add-field-${key}`}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={garment ? "e.g. Cuff" : "e.g. Agbada length"}
          maxLength={60}
        />
        <Button type="submit" disabled={pending || !name.trim()}>
          <Plus aria-hidden />
          Add field
        </Button>
      </div>
      {garment && (
        <label className={cn("flex items-start gap-2 text-sm", !hasStyles && "opacity-60")}>
          <input
            type="checkbox"
            checked={perStyle}
            disabled={!hasStyles}
            onChange={(e) => setPerStyle(e.target.checked)}
            className="mt-0.5 size-4 accent-[var(--brand)]"
          />
          <span>
            Different value for each style
            <span className="block text-xs text-muted-foreground">
              {hasStyles
                ? "For lengths that change with the style, like sleeve length or trouser length. This can't be changed later."
                : "Add a style first."}
            </span>
          </span>
        </label>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* A garment                                                                    */
/* -------------------------------------------------------------------------- */

function HiddenList({ label, children, count }: { label: string; count: number; children: React.ReactNode }) {
  if (count === 0) return null;
  return (
    <details className="group text-sm">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <ChevronDown className="size-4 transition-transform group-open:rotate-180" aria-hidden />
        {label} ({count})
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  );
}

function GarmentCard({ garment, styles, fields }: { garment: Garment; styles: Style[]; fields: Field[] }) {
  const [editing, setEditing] = useState(false);
  const { pending, error, run } = useAction();
  const hidden = Boolean(garment.archived_at);
  const activeStyles = styles.filter((s) => !s.archived_at);
  const hiddenStyles = styles.filter((s) => s.archived_at);
  const activeFields = fields.filter((f) => !f.archived_at);
  const hiddenFields = fields.filter((f) => f.archived_at);
  const styleNames = activeStyles.map((s) => s.name);

  return (
    <section
      aria-labelledby={`garment-${garment.id}`}
      className={cn("grid grid-cols-1 gap-6 rounded-2xl border bg-card p-5 sm:p-6", hidden && "border-dashed bg-card/60")}
    >
      <header className="flex items-center gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <Shirt className="size-5" aria-hidden />
        </span>
        {editing ? (
          <RenameForm
            initial={garment.name}
            label={`New name for ${garment.name}`}
            pending={pending}
            onCancel={() => setEditing(false)}
            onSave={(name) => run(() => renameGarment(garment.id, { name }), () => setEditing(false))}
          />
        ) : (
          <>
            <div className="min-w-0 flex-1">
              <h2 id={`garment-${garment.id}`} className="truncate text-xl font-semibold tracking-tight">
                {garment.name}
              </h2>
              <p className="text-sm text-muted-foreground">
                {hidden
                  ? "Hidden from new measurements"
                  : `${activeFields.length} ${activeFields.length === 1 ? "field" : "fields"}, ${activeStyles.length} ${activeStyles.length === 1 ? "style" : "styles"}`}
              </p>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={pending}>
                  <MoreHorizontal aria-hidden />
                  <span className="max-sm:sr-only">Garment</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {!hidden && (
                  <DropdownMenuItem onSelect={() => setEditing(true)}>
                    <Pencil aria-hidden /> Rename garment
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => run(() => setGarmentHidden(garment.id, !hidden))}>
                  {hidden ? <RotateCcw aria-hidden /> : <EyeOff aria-hidden />} {hidden ? "Restore garment" : "Hide garment"}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </header>
      {error && <p role="alert" className="-mt-4 text-xs text-destructive">{error}</p>}

      {!hidden && (
        <>
          <div className="grid grid-cols-1 gap-3">
            <div>
              <h3 className="font-medium">Styles</h3>
              <p className="text-sm text-muted-foreground">
                Each style gets its own box for fields marked &quot;Per style&quot;.
              </p>
            </div>
            <div className="flex flex-wrap items-start gap-2">
              {activeStyles.map((s) => (
                <StyleChip key={s.id} style={s} />
              ))}
              {activeStyles.length === 0 && <p className="text-sm text-muted-foreground">No styles yet.</p>}
            </div>
            <AddStyleForm garment={garment} />
            <HiddenList label="Hidden styles" count={hiddenStyles.length}>
              <div className="flex flex-wrap gap-2">
                {hiddenStyles.map((s) => (
                  <StyleChip key={s.id} style={s} />
                ))}
              </div>
            </HiddenList>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <h3 className="font-medium">Fields</h3>
            {activeFields.length ? (
              <ul className="grid grid-cols-1 gap-x-6 border-t sm:grid-cols-2">
                {activeFields.map((f) => (
                  <FieldRow key={f.id} field={f} styleNames={styleNames} />
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No fields yet. Add the measurements you take for this garment.</p>
            )}
            <AddFieldForm garment={garment} hasStyles={activeStyles.length > 0} />
            <HiddenList label="Hidden fields" count={hiddenFields.length}>
              <ul className="grid grid-cols-1 gap-x-6 border-t sm:grid-cols-2">
                {hiddenFields.map((f) => (
                  <FieldRow key={f.id} field={f} styleNames={[]} />
                ))}
              </ul>
            </HiddenList>
          </div>
        </>
      )}
    </section>
  );
}

function AddGarmentForm() {
  const [name, setName] = useState("");
  const { pending, error, run } = useAction();
  return (
    <form
      className="grid grid-cols-1 gap-2 rounded-2xl border border-dashed p-5 sm:p-6"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => addGarment({ name }), () => setName(""));
      }}
    >
      <Label htmlFor="add-garment" className="text-base font-semibold">
        Add a garment
      </Label>
      <p className="text-sm text-muted-foreground">For example Agbada, Gown, Suit jacket or Skirt.</p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input
          id="add-garment"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. Agbada"
          maxLength={40}
          className="sm:max-w-xs"
        />
        <Button type="submit" disabled={pending || !name.trim()}>
          <Plus aria-hidden />
          Add garment
        </Button>
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Page body                                                                    */
/* -------------------------------------------------------------------------- */

export function MeasurementSettings({
  garments,
  styles,
  fields,
}: {
  garments: Garment[];
  styles: Style[];
  fields: Field[];
}) {
  const active = garments.filter((g) => !g.archived_at);
  const hidden = garments.filter((g) => g.archived_at);
  const other = fields.filter((f) => f.garment_id === null);
  const otherActive = other.filter((f) => !f.archived_at);
  const otherHidden = other.filter((f) => f.archived_at);

  const card = (g: Garment) => (
    <GarmentCard
      key={g.id}
      garment={g}
      styles={styles.filter((s) => s.garment_id === g.id)}
      fields={fields.filter((f) => f.garment_id === g.id)}
    />
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      {active.map(card)}
      <AddGarmentForm />

      <section aria-labelledby="other-fields" className="grid grid-cols-1 gap-4 rounded-2xl border bg-card p-5 sm:p-6">
        <div>
          <h2 id="other-fields" className="text-xl font-semibold tracking-tight">
            Other fields
          </h2>
          <p className="text-sm text-muted-foreground">
            Fields that don&apos;t belong to a garment. Earlier measurement fields are kept here, hidden, so past
            measurements still show them.
          </p>
        </div>
        {otherActive.length > 0 && (
          <ul className="grid grid-cols-1 gap-x-6 border-t sm:grid-cols-2">
            {otherActive.map((f) => (
              <FieldRow key={f.id} field={f} styleNames={[]} />
            ))}
          </ul>
        )}
        <AddFieldForm garment={null} hasStyles={false} />
        <HiddenList label="Hidden fields" count={otherHidden.length}>
          <ul className="grid grid-cols-1 gap-x-6 border-t sm:grid-cols-2">
            {otherHidden.map((f) => (
              <FieldRow key={f.id} field={f} styleNames={[]} />
            ))}
          </ul>
        </HiddenList>
      </section>

      {hidden.length > 0 && (
        <HiddenList label="Hidden garments" count={hidden.length}>
          <div className="grid grid-cols-1 gap-4">{hidden.map(card)}</div>
        </HiddenList>
      )}
    </div>
  );
}
