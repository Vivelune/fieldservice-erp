
"use client";

import { useMemo, useState, useTransition } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from "@tanstack/react-table";
import { useRouter } from "next/navigation";

import { customerSchema } from "@/lib/validations/customer";

import {
  createCustomerAction,
  updateCustomerAction,
} from "./actions";

type CustomerRow = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  street: string;
  city: string;
  state: string | null;
  zipCode: string | null;
  country: string;
  createdAt: string;
};

type CustomerForm = {
  name: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
};

const emptyForm: CustomerForm = {
  name: "",
  email: "",
  phone: "",
  street: "",
  city: "",
  state: "",
  zipCode: "",
  country: "",
};

type Props = {
  initialCustomers: CustomerRow[];
};

export default function CustomerManagement({
  initialCustomers,
}: Props) {
  const router = useRouter();

  // Use server-provided data directly.
  // router.refresh() updates initialCustomers after successful mutations.
  const customers = initialCustomers;

  const [form, setForm] = useState<CustomerForm>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [sorting, setSorting] = useState<SortingState>([]);
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>(
    {},
  );
  const [isPending, startTransition] = useTransition();

  const columns = useMemo<ColumnDef<CustomerRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: "Customer",
      },
      {
        accessorKey: "email",
        header: "Email",
        cell: ({ row }) => row.original.email || "—",
      },
      {
        accessorKey: "phone",
        header: "Phone",
        cell: ({ row }) => row.original.phone || "—",
      },
      {
        accessorKey: "city",
        header: "City",
      },
      {
        accessorKey: "state",
        header: "State",
        cell: ({ row }) => row.original.state || "—",
      },
      {
        accessorKey: "zipCode",
        header: "ZIP",
        cell: ({ row }) => row.original.zipCode || "—",
      },
      {
        id: "actions",
        header: "Actions",
        enableSorting: false,
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => beginEdit(row.original)}
            className="rounded-md border px-3 py-1.5 text-sm hover:bg-muted"
          >
            Edit
          </button>
        ),
      },
    ],
    [],
  );

  // TanStack exposes a table instance that React Compiler cannot safely memoize.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: customers,
    columns,
    state: {
      globalFilter: search,
      sorting,
    },
    onGlobalFilterChange: setSearch,
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  function updateField(
    field: keyof CustomerForm,
    value: string,
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function beginEdit(customer: CustomerRow) {
    setEditingId(customer.id);

    setForm({
      name: customer.name,
      email: customer.email ?? "",
      phone: customer.phone ?? "",
      street: customer.street,
      city: customer.city,
      state: customer.state ?? "",
      zipCode: customer.zipCode ?? "",
      country: customer.country,
    });

    setMessage("");
    setFieldErrors({});

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetForm() {
    setForm(emptyForm);
    setEditingId(null);
    setFieldErrors({});
    setMessage("");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setMessage("");
    setFieldErrors({});

    const validation = customerSchema.safeParse(form);

    if (!validation.success) {
      const errors: Record<string, string[]> = {};

      for (const issue of validation.error.issues) {
        const field = String(issue.path[0] ?? "form");
        errors[field] ??= [];
        errors[field].push(issue.message);
      }

      setMessage("Please correct the highlighted information.");
      setFieldErrors(errors);
      return;
    }

    startTransition(async () => {
      const result = editingId
        ? await updateCustomerAction({
            id: editingId,
            ...form,
          })
        : await createCustomerAction(form);

      if (!result.success) {
        setMessage(result.message);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }

      setMessage(result.message);
      setForm(emptyForm);
      setEditingId(null);
      setFieldErrors({});

      router.refresh();
    });
  }

  function fieldError(field: keyof CustomerForm) {
    return fieldErrors[field]?.[0];
  }

  function inputField(
    field: keyof CustomerForm,
    label: string,
    placeholder: string,
    required = false,
    maxLength?: number,
  ) {
    return (
      <div className="space-y-1.5">
        <label
          htmlFor={field}
          className="text-sm font-medium"
        >
          {label}
          {required && <span className="text-red-500"> *</span>}
        </label>

        <input
          id={field}
          name={field}
          value={form[field]}
          onChange={(event) =>
            updateField(field, event.target.value)
          }
          placeholder={placeholder}
          required={required}
          maxLength={maxLength}
          aria-invalid={Boolean(fieldError(field))}
          aria-describedby={
            fieldError(field) ? `${field}-error` : undefined
          }
          className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-ring"
        />

        {fieldError(field) && (
          <p
            id={`${field}-error`}
            className="text-xs text-red-600"
          >
            {fieldError(field)}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Customers
        </h1>

        <p className="mt-1 text-sm text-muted-foreground">
          Manage your company customers and their contact details.
        </p>
      </div>

      <section className="rounded-xl border bg-card p-5">
        <div className="mb-5">
          <h2 className="text-lg font-semibold">
            {editingId ? "Edit customer" : "Register new customer"}
          </h2>

          <p className="text-sm text-muted-foreground">
            Fields marked with * are required.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {inputField("name", "Customer name", "Enter customer name", true, 150)}
            {inputField("email", "Email address", "name@example.com", false, 255)}
            {inputField("phone", "Phone number", "Enter phone number", false, 40)}
          </div>

          <div className="border-t pt-5">
            <h3 className="mb-4 font-semibold">
              Address information
            </h3>

            <div className="grid gap-4 sm:grid-cols-2">
              {inputField("street", "Street address", "Enter street address", true, 200)}
              {inputField("city", "City", "Enter city", true, 100)}
              {inputField("state", "State code", "Example: CA", true, 2)}
              {inputField("zipCode", "ZIP code", "Example: 90210", true, 5)}
              {inputField("country", "Country", "Enter country", true, 100)}
            </div>
          </div>

          {message && (
            <p
              role="status"
              className={`rounded-lg p-3 text-sm ${
                message.toLowerCase().includes("successfully")
                  ? "bg-green-50 text-green-700"
                  : "bg-red-50 text-red-700"
              }`}
            >
              {message}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={isPending}
              className="rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground disabled:opacity-50"
            >
              {isPending
                ? "Saving..."
                : editingId
                  ? "Save changes"
                  : "Create customer"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                disabled={isPending}
                className="rounded-lg border px-5 py-2.5 text-sm font-medium hover:bg-muted"
              >
                Cancel editing
              </button>
            )}
          </div>
        </form>
      </section>

      <section className="space-y-4">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-lg font-semibold">
              Customer directory
            </h2>

            <p className="text-sm text-muted-foreground">
              {customers.length} registered customers
            </p>
          </div>

          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search customers..."
            aria-label="Search customers"
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm sm:max-w-xs"
          />
        </div>

        <div className="overflow-x-auto rounded-xl border">
          <table className="w-full min-w-187.5 text-left text-sm">
            <thead className="bg-muted/50">
              {table.getHeaderGroups().map((headerGroup) => (
                <tr key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <th
                      key={header.id}
                      className="px-4 py-3 font-semibold"
                    >
                      {header.isPlaceholder ? null : (
                        <button
                          type="button"
                          disabled={!header.column.getCanSort()}
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1"
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}

                          {{
                            asc: " ↑",
                            desc: " ↓",
                          }[header.column.getIsSorted() as string] ?? ""}
                        </button>
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>

            <tbody>
              {table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  className="border-t hover:bg-muted/30"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3">
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext(),
                      )}
                    </td>
                  ))}
                </tr>
              ))}

              {table.getRowModel().rows.length === 0 && (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-10 text-center text-muted-foreground"
                  >
                    No customers found. Register your first customer above.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
