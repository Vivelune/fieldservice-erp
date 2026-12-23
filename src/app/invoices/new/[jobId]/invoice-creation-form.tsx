"use client";

import { useCallback, useMemo, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
} from "@tanstack/react-table";
import { useRouter } from "next/navigation";

import {
  computeLineTotal,
  computeSubtotal,
  computeTax,
  formatCents,
  type ProductLineInput,
} from "@/server/money";

type InvoiceCreationFormProps = {
  jobId: string;
  jobTitle: string;
  customerName: string;
  completionNotes: string | null;
  laborMinutes: number;
};

type MaterialLine = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: string;
};

const MAX_SAFE_CENTS = BigInt(Number.MAX_SAFE_INTEGER);

function parseCents(value: string): bigint | null {
  const match = value.trim().match(/^(\d+)(?:\.(\d{0,2}))?$/);

  if (!match) {
    return null;
  }

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0") || "0");

  return whole * BigInt(100) + fraction;
}

function getValidMaterialInput(
  material: MaterialLine,
): ProductLineInput | null {
  const unitPriceCents = parseCents(material.unitPrice);

  if (
    !Number.isSafeInteger(material.quantity) ||
    material.quantity < 1 ||
    material.quantity > 100000 ||
    unitPriceCents === null ||
    unitPriceCents > MAX_SAFE_CENTS
  ) {
    return null;
  }

  return {
    quantity: material.quantity,
    unitPriceCents,
  };
}

export default function InvoiceCreationForm({
  jobId,
  jobTitle,
  customerName,
  completionNotes,
  laborMinutes: initialLaborMinutes,
}: InvoiceCreationFormProps) {
  const router = useRouter();

  const [laborDescription, setLaborDescription] = useState("Labor");
  const [laborMinutes, setLaborMinutes] = useState(initialLaborMinutes);
  const [hourlyRate, setHourlyRate] = useState("50.00");
  const [materials, setMaterials] = useState<MaterialLine[]>([]);
  const [taxRate, setTaxRate] = useState("0.00");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addMaterial = () => {
    setMaterials((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        description: "",
        quantity: 1,
        unitPrice: "0.00",
      },
    ]);
  };

  const updateMaterial = useCallback(
    (
      id: string,
      field: "description" | "quantity" | "unitPrice",
      value: string | number,
    ) => {
      setMaterials((current) =>
        current.map((material) =>
          material.id === id
            ? {
                ...material,
                [field]: value,
              }
            : material,
        ),
      );
    },
    [],
  );

  const removeMaterial = useCallback((id: string) => {
    setMaterials((current) =>
      current.filter((material) => material.id !== id),
    );
  }, []);

  const columns = useMemo<ColumnDef<MaterialLine>[]>(
    () => [
      {
        accessorKey: "description",
        header: "Description",
        cell: ({ row }) => (
          <input
            type="text"
            value={row.original.description}
            onChange={(event) =>
              updateMaterial(
                row.original.id,
                "description",
                event.target.value,
              )
            }
            aria-label={`Description for material ${row.index + 1}`}
            placeholder="Material description"
            maxLength={255}
            className="w-full min-w-48 rounded-md border bg-background px-2 py-1.5"
          />
        ),
      },
      {
        accessorKey: "quantity",
        header: "Quantity",
        cell: ({ row }) => (
          <input
            type="number"
            min="1"
            max="100000"
            step="1"
            value={row.original.quantity}
            onChange={(event) =>
              updateMaterial(
                row.original.id,
                "quantity",
                Number(event.target.value),
              )
            }
            aria-label={`Quantity for material ${row.index + 1}`}
            className="w-24 rounded-md border bg-background px-2 py-1.5"
          />
        ),
      },
      {
        accessorKey: "unitPrice",
        header: "Unit price (USD)",
        cell: ({ row }) => (
          <input
            type="number"
            min="0"
            max="90071992547409.91"
            step="0.01"
            value={row.original.unitPrice}
            onChange={(event) =>
              updateMaterial(
                row.original.id,
                "unitPrice",
                event.target.value,
              )
            }
            aria-label={`Unit price for material ${row.index + 1}`}
            className="w-36 rounded-md border bg-background px-2 py-1.5"
          />
        ),
      },
      {
        id: "lineTotal",
        header: "Line total",
        cell: ({ row }) => {
          const input = getValidMaterialInput(row.original);
          const cents = input
            ? computeLineTotal(input)
            : BigInt(0);

          return (
            <span className="whitespace-nowrap">
              {formatCents(cents, "USD")}
            </span>
          );
        },
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => removeMaterial(row.original.id)}
            aria-label={`Remove material ${row.index + 1}`}
            className="rounded-md border px-2 py-1.5 text-sm text-destructive hover:bg-muted"
          >
            Remove
          </button>
        ),
      },
    ],
    [removeMaterial, updateMaterial],
  );

  // TanStack Table's hook cannot be safely memoized by the React Compiler.
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: materials,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  const hourlyRateCents = parseCents(hourlyRate);
  const taxRateBps = parseCents(taxRate);
  const validLaborMinutes =
    Number.isSafeInteger(laborMinutes) &&
    laborMinutes >= 1 &&
    laborMinutes <= 525600;

  const laborTotalCents =
    validLaborMinutes &&
    hourlyRateCents !== null &&
    hourlyRateCents <= MAX_SAFE_CENTS
      ? computeLineTotal({
          laborMinutes,
          hourlyRateCents,
        })
      : BigInt(0);

  const materialInputs = materials
    .map(getValidMaterialInput)
    .filter((input): input is ProductLineInput => input !== null);
  const materialsTotalCents = computeSubtotal(materialInputs);
  const subtotalCents = laborTotalCents + materialsTotalCents;
  const validTaxRate =
    taxRateBps !== null && taxRateBps <= BigInt(10000);
  const taxCents = validTaxRate
    ? computeTax(subtotalCents, Number(taxRateBps))
    : BigInt(0);
  const totalCents = subtotalCents + taxCents;

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (!laborDescription.trim()) {
        throw new Error("Enter a labor description.");
      }

      if (!validLaborMinutes) {
        throw new Error("Enter a valid labor duration.");
      }

      if (
        hourlyRateCents === null ||
        hourlyRateCents > MAX_SAFE_CENTS
      ) {
        throw new Error("Enter a valid hourly rate with up to two decimals.");
      }

      if (!validTaxRate) {
        throw new Error("Tax rate must be between 0% and 100%.");
      }

      const validatedMaterials = materials.map((material) => {
        if (!material.description.trim()) {
          throw new Error("Every material must have a description.");
        }

        const input = getValidMaterialInput(material);

        if (!input) {
          throw new Error(
            "Material quantities and prices must be valid.",
          );
        }

        return {
          description: material.description.trim(),
          quantity: input.quantity,
          unitPriceCents: Number(input.unitPriceCents),
        };
      });

      const response = await fetch("/api/invoices", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          jobId,
          laborDescription: laborDescription.trim(),
          laborMinutes,
          hourlyRateCents: Number(hourlyRateCents),
          materials: validatedMaterials,
          taxRateBps: Number(taxRateBps),
        }),
      });
      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Invoice creation failed.");
      }

      router.push("/invoices");
      router.refresh();
    } catch (submissionError) {
      setError(
        submissionError instanceof Error
          ? submissionError.message
          : "An unexpected error occurred.",
      );
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <section className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Labor charges</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          For {customerName} · {jobTitle}
        </p>

        {completionNotes && (
          <p className="mt-3 whitespace-pre-wrap text-sm text-muted-foreground">
            {completionNotes}
          </p>
        )}

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span className="font-medium">Description</span>
            <input
              type="text"
              value={laborDescription}
              onChange={(event) => setLaborDescription(event.target.value)}
              maxLength={255}
              required
              className="w-full rounded-lg border bg-background px-3 py-2"
            />
          </label>

          <label className="space-y-2 text-sm">
            <span className="font-medium">Labor duration (minutes)</span>
            <input
              type="number"
              min="1"
              max="525600"
              step="1"
              value={laborMinutes}
              onChange={(event) =>
                setLaborMinutes(Number(event.target.value))
              }
              required
              className="w-full rounded-lg border bg-background px-3 py-2"
            />
          </label>

          <label className="space-y-2 text-sm">
            <span className="font-medium">Hourly rate (USD)</span>
            <input
              type="number"
              min="0"
              max="90071992547409.91"
              step="0.01"
              value={hourlyRate}
              onChange={(event) => setHourlyRate(event.target.value)}
              required
              className="w-full rounded-lg border bg-background px-3 py-2"
            />
          </label>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">Materials</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Add the materials used to complete this job.
            </p>
          </div>
          <button
            type="button"
            onClick={addMaterial}
            className="rounded-lg border px-4 py-2 text-sm font-medium hover:bg-muted"
          >
            + Add material
          </button>
        </div>

        {materials.length === 0 ? (
          <p className="rounded-lg bg-muted p-4 text-sm text-muted-foreground">
            No materials added yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-muted-foreground">
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th key={header.id} className="px-3 py-2 font-medium">
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext(),
                            )}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody className="divide-y">
                {table.getRowModel().rows.map((row) => (
                  <tr key={row.id}>
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-3 py-3">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext(),
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-xl border bg-card p-5">
        <h2 className="text-lg font-semibold">Tax and invoice totals</h2>

        <label className="mt-4 block max-w-xs space-y-2 text-sm">
          <span className="font-medium">Tax rate (%)</span>
          <input
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={taxRate}
            onChange={(event) => setTaxRate(event.target.value)}
            className="w-full rounded-lg border bg-background px-3 py-2"
          />
        </label>

        <div className="mt-6 space-y-3 border-t pt-4 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Labor</span>
            <span>{formatCents(laborTotalCents, "USD")}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Materials</span>
            <span>{formatCents(materialsTotalCents, "USD")}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">Subtotal</span>
            <span>{formatCents(subtotalCents, "USD")}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              Tax ({taxRate}%)
            </span>
            <span>{formatCents(taxCents, "USD")}</span>
          </div>
          <div className="flex justify-between border-t pt-4 text-lg font-bold">
            <span>Total</span>
            <span>{formatCents(totalCents, "USD")}</span>
          </div>
          <p className="text-xs text-muted-foreground">
            These figures are previews. The server independently recalculates
            all invoice amounts before saving.
          </p>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      <div className="flex flex-wrap justify-end gap-3">
        <button
          type="button"
          onClick={() => router.back()}
          disabled={isSubmitting}
          className="rounded-lg border px-5 py-3 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="rounded-lg bg-primary px-5 py-3 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? "Creating invoice..." : "Create Draft Invoice"}
        </button>
      </div>
    </form>
  );
}
