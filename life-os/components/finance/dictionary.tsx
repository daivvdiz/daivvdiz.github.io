"use client";

import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { BookMarked, Check, Plus, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Label, FieldError } from "@/components/ui/label";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { useResetOnOpen } from "@/lib/use-reset-on-open";
import { formatDay } from "@/lib/format";
import { PAYMENT_METHODS, TX_TYPES } from "@/lib/finance/schema";
import { dictionarySchema, txKey, type DescriptionGroup, type DictionaryEntry, type DictionaryInput, type DictionaryUsage } from "@/lib/finance/dictionary";
import { applyDictionary, deleteDictionaryEntry, saveDictionaryEntry } from "@/lib/finance/dictionary-actions";
import type { Category } from "@/lib/finance/queries";

const txs = (n: number) => `${n} ${n === 1 ? "transaction" : "transactions"}`;

type Editing = { entry?: DictionaryEntry; group?: DescriptionGroup };

function EntryForm({ open, onOpenChange, editing, entries, categories }: {
  open: boolean; onOpenChange: (o: boolean) => void; editing: Editing; entries: DictionaryEntry[]; categories: Category[];
}) {
  const { entry, group } = editing;
  const from = entry ?? group;
  const { register, handleSubmit, formState, watch, setValue, reset } = useForm<DictionaryInput>({
    resolver: zodResolver(dictionarySchema),
    values: {
      type: from?.type ?? "expense", description: from?.description ?? "",
      category_id: from?.category_id ?? "", payment_method: from?.payment_method ?? "",
    },
  });
  useResetOnOpen(open, () => reset());
  const type = watch("type");

  // Otra entrada que ya tiene esta descripción: al guardar, las dos se unen.
  const findTarget = (t: string, d: string) => entries.find((e) => e.id !== entry?.id && e.type === t && txKey(e.description) === txKey(d));
  const target = findTarget(type, watch("description"));
  /** Al coincidir con otra entrada, muestra sus datos (salvo los que ya se cambiaron a mano). */
  const showDetails = (t: string, d: string) => {
    const next = findTarget(t, d);
    if (next?.id === target?.id) return;
    if (!formState.dirtyFields.category_id) setValue("category_id", next?.category_id ?? (from?.type === t ? from.category_id : null) ?? "");
    if (!formState.dirtyFields.payment_method) setValue("payment_method", next?.payment_method ?? from?.payment_method ?? "");
  };

  const onSubmit = handleSubmit(async (v) => {
    const r = await saveDictionaryEntry(v, entry?.id, group?.description, target?.id);
    if (!r.ok) return void toast.error(r.error);
    toast.success(target && from ? `Merged into “${v.description.trim()}”` : entry ? "Dictionary entry saved" : "Added to the dictionary");
    onOpenChange(false);
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{entry ? "Edit dictionary entry" : "Add to dictionary"}</DialogTitle>
          <DialogDescription>Amount, date and notes aren&apos;t saved here: you enter them each time.</DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="dic-desc">Description</Label>
            <Input id="dic-desc" maxLength={200} placeholder="E.g. Sueldo Básico" aria-invalid={!!formState.errors.description} {...register("description", { onChange: (e) => showDetails(type, e.target.value) })} />
            <FieldError message={formState.errors.description?.message} />
            {target && (
              <p className="text-xs text-warning" role="status">
                {from
                  ? `“${target.description}” is already in the dictionary. Saving merges “${from.description}” into it with the details below.`
                  : `“${target.description}” is already in the dictionary. Saving changes its details to the ones below.`}
              </p>
            )}
          </div>
          {from ? (
            <p className="text-xs text-muted">Type: {TX_TYPES[type]}</p>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="dic-type">Type</Label>
              <Select id="dic-type" {...register("type", { onChange: (e) => { setValue("category_id", ""); showDetails(e.target.value, watch("description")); } })}>
                <option value="expense">{TX_TYPES.expense}</option>
                <option value="income">{TX_TYPES.income}</option>
              </Select>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="dic-cat">Category</Label>
              <Select id="dic-cat" value={watch("category_id") ?? ""} onChange={(e) => setValue("category_id", e.target.value, { shouldDirty: true })}>
                <option value="">Not set</option>
                {categories.filter((c) => c.kind === type).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dic-pay">Payment method</Label>
              <Input id="dic-pay" list="dic-pay-list" maxLength={60} placeholder="Not set" {...register("payment_method")} />
              <datalist id="dic-pay-list">{PAYMENT_METHODS.map((m) => <option key={m} value={m} />)}</datalist>
            </div>
          </div>
          <p className="text-[11px] text-muted">Fields that aren&apos;t set are left as they are when you update. New categories are created in the Budget tab.</p>
          <DialogFooter className="sm:justify-between">
            {entry ? (
              <ConfirmDialog
                trigger={<Button type="button" variant="ghost"><Trash2 /> Remove</Button>}
                title={`Remove “${entry.description}” from the dictionary?`}
                description="Your transactions aren't changed or deleted."
                confirmLabel="Remove"
                onConfirm={async () => {
                  const r = await deleteDictionaryEntry(entry.id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Removed from the dictionary");
                  setTimeout(() => onOpenChange(false), 0);
                }}
              />
            ) : <span />}
            <Button type="submit" disabled={formState.isSubmitting}>{formState.isSubmitting ? "Saving…" : target && from ? "Merge" : "Save"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Muestra qué va a cambiar antes de tocar los movimientos. */
function UpdateButton({ entries, usage }: { entries: DictionaryEntry[]; usage: Map<string, DictionaryUsage> }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const changes = entries.flatMap((e) => {
    const u = usage.get(e.id);
    return u?.pending ? [{ e, u }] : [];
  });
  const total = changes.reduce((a, c) => a + c.u.pending, 0);
  return (
    <>
      <Button size="sm" disabled={!total} onClick={() => setOpen(true)}><RefreshCw /> Update{total > 0 && ` (${total})`}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Update {txs(total)}?</DialogTitle>
            <DialogDescription>From every month. Amounts, dates and notes stay the same. This can&apos;t be undone.</DialogDescription>
          </DialogHeader>
          <ul className="divide-y divide-border rounded-md border border-border">
            {changes.map(({ e, u }) => (
              <li key={e.id} className="px-3 py-2">
                <p className="line-clamp-2 break-words text-sm">{e.description}</p>
                <p className="text-[11px] text-muted">
                  {txs(u.pending)}: {[
                    u.descriptions && `description in ${u.descriptions}`, u.categories && `category in ${u.categories}`, u.payments && `payment method in ${u.payments}`,
                  ].filter(Boolean).join(", ")}
                </p>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
            <Button disabled={pending || !total} onClick={async () => {
              setPending(true);
              const r = await applyDictionary();
              setPending(false);
              if (!r.ok) return void toast.error(r.error);
              toast.success(`${txs(r.count)} updated`);
              setOpen(false);
            }}>{pending ? "Updating…" : "Update"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DictionaryView({ entries, usage, groups, categories }: {
  entries: DictionaryEntry[]; usage: DictionaryUsage[]; groups: DescriptionGroup[]; categories: Category[];
}) {
  const [editing, setEditing] = useState<Editing>({});
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [show, setShow] = useState("");
  const edit = (e: Editing) => { setEditing(e); setOpen(true); };

  const usageBy = new Map(usage.map((u) => [u.entry_id, u]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));
  const shown = useMemo(() => {
    const term = txKey(q);
    return groups.filter((g) => (!term || g.key.includes(term)) && (!show || (show === "in") === !!g.entry_id));
  }, [groups, q, show]);

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader className="flex-wrap">
          <div><CardTitle>Dictionary</CardTitle><CardDescription>Repeated transactions with their details saved. Tap one to edit it.</CardDescription></div>
          <div className="flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => edit({})}><Plus /> New entry</Button>
            <UpdateButton entries={entries} usage={usageBy} />
          </div>
        </CardHeader>
        <CardContent>
          {!entries.length ? (
            <EmptyState icon={BookMarked} title="Your dictionary is empty" description="Add the transactions you repeat from the list below, or create a new entry." />
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {entries.map((e) => {
                const u = usageBy.get(e.id);
                return (
                  <li key={e.id}>
                    <button type="button" onClick={() => edit({ entry: e })} className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-surface">
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 break-words text-sm">{e.description}</span>
                        <span className="line-clamp-2 break-words text-[11px] text-muted">
                          {[TX_TYPES[e.type], catName.get(e.category_id ?? "") ?? "Category not set", e.payment_method ?? "Payment method not set"].join(" · ")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right text-[11px] text-muted tabular-nums">
                        <span className="block">{txs(u?.uses ?? 0)}</span>
                        {!!u?.pending && <span className="block text-warning">{u.pending} to update</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><div>
          <CardTitle>Your transactions by description</CardTitle>
          <CardDescription>All months, most repeated first. Savings contributions aren&apos;t included.</CardDescription>
        </div></CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
              <Input aria-label="Search descriptions" placeholder="Search" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
            <Select aria-label="Filter descriptions" value={show} onChange={(e) => setShow(e.target.value)}>
              <option value="">All</option>
              <option value="out">Not in dictionary</option>
              <option value="in">In dictionary</option>
            </Select>
          </div>
          {!shown.length ? (
            <p className="py-6 text-center text-sm text-muted">{groups.length ? "No descriptions match." : "No transactions yet."}</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {shown.map((g) => (
                <li key={`${g.type}:${g.key}`} className="flex items-center gap-3 px-3 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 break-words text-sm">{g.description}</p>
                    <p className="text-[11px] text-muted">
                      {[
                        TX_TYPES[g.type],
                        g.mixed_category ? "Several categories" : catName.get(g.category_id ?? "") ?? "Uncategorized",
                        g.mixed_payment ? "Several payment methods" : g.payment_method,
                        g.spellings > 1 && `${g.spellings} spellings`,
                      ].filter(Boolean).join(" · ")}
                    </p>
                    <p className="text-[11px] text-muted tabular-nums">{txs(g.uses)} · last {formatDay(g.last_on)}</p>
                  </div>
                  {g.entry_id ? (
                    <span className="flex shrink-0 items-center gap-1 text-xs text-muted"><Check className="size-3.5 text-success" aria-hidden /> In dictionary</span>
                  ) : (
                    <Button size="sm" variant="secondary" aria-label={`Add ${g.description} to dictionary`} onClick={() => edit({ group: g })}><Plus /> Add</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <EntryForm open={open} onOpenChange={setOpen} editing={editing} entries={entries} categories={categories} />
    </div>
  );
}
