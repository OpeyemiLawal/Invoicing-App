import Link from "next/link";
import type { Metadata } from "next";
import { Plus, Users } from "lucide-react";

import { listCustomers, type CustomerView } from "@/lib/data/customers";
import { firstParam, parsePage, sanitizeSearch } from "@/lib/data/pagination";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/page-header";
import { ListSearch } from "@/components/list-search";
import { Pagination } from "@/components/pagination";
import { EmptyState } from "@/components/empty-state";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: PageProps<"/customers">) {
  const params = await searchParams;
  const q = sanitizeSearch(params.q);
  const view: CustomerView = firstParam(params.view) === "archived" ? "archived" : "active";
  const { customers, total, page } = await listCustomers({ q, view, page: parsePage(params.page) });

  const tab = (value: CustomerView, label: string) => (
    <Link
      href={value === "archived" ? "/customers?view=archived" : "/customers"}
      aria-current={view === value ? "page" : undefined}
      className={cn(
        "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
        view === value ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHeader
        title="Customers"
        description="Everyone you sew for. Search by name or phone number."
        actions={
          <Button asChild>
            <Link href="/customers/new">
              <Plus aria-hidden />
              Add customer
            </Link>
          </Button>
        }
      />

      <div className="grid gap-3">
        <div className="inline-flex w-fit gap-1 rounded-lg bg-muted p-1">
          {tab("active", "Active")}
          {tab("archived", "Archived")}
        </div>
        <ListSearch
          action="/customers"
          q={q}
          placeholder="Search by name or phone"
          hidden={{ view: view === "archived" ? "archived" : "" }}
        />
      </div>

      {customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={q ? "No customers match your search" : view === "archived" ? "No archived customers" : "No customers yet"}
          description={
            q
              ? "Check the spelling, or search by phone number instead."
              : view === "archived"
                ? "Customers you archive appear here. You can restore them at any time."
                : "Add your first customer to start recording measurements and orders."
          }
          action={
            !q && view === "active" ? (
              <Button asChild>
                <Link href="/customers/new">
                  <Plus aria-hidden />
                  Add customer
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="gap-0 py-0">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead>Name</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead className="hidden md:table-cell">Email</TableHead>
                <TableHead className="hidden sm:table-cell">Added</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customers.map((c) => (
                <TableRow key={c.id} className="relative">
                  <TableCell className="font-medium">
                    <Link href={`/customers/${c.id}`} className="after:absolute after:inset-0 hover:underline">
                      {c.full_name}
                    </Link>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">{c.phone ?? <span className="text-muted-foreground">—</span>}</TableCell>
                  <TableCell className="hidden text-muted-foreground md:table-cell">{c.email ?? "—"}</TableCell>
                  <TableCell className="hidden whitespace-nowrap text-muted-foreground sm:table-cell">
                    {formatDate(c.created_at)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      <Pagination
        basePath="/customers"
        params={{ q, view: view === "archived" ? "archived" : "" }}
        page={page}
        total={total}
      />
    </div>
  );
}
