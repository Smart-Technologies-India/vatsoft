import { Button, Modal } from "antd";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formateDate } from "@/utils/methods";
import { useMemo, useState } from "react";
import { toast } from "react-toastify";
import BulkDeleteSale from "@/action/stock/bulkdeletesale";
import { useRouter } from "next/navigation";
import GetUserDailySale from "@/action/stock/getuserdailysale";
import { dvat04 } from "@prisma/client";

const formatIndianNumber = (num: number): string => {
  if (!Number.isFinite(num)) return "0";
  const numStr = Math.floor(num).toString();
  if (numStr.length <= 3) return numStr;

  const lastThree = numStr.slice(-3);
  const remaining = numStr.slice(0, -3);
  const withCommas = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${withCommas},${lastThree}`;
};

interface SaleBulkDeletePorps {
  dvatdata: dvat04;
  isBulkDeleteModalOpen: boolean;
  setIsBulkDeleteModalOpen: (open: boolean) => void;
  setToolbarActionsOpen: (open: boolean) => void;
}

const SaleBulkDelete = (props: SaleBulkDeletePorps) => {
  const [isBulkDeleteLoading, setIsBulkDeleteLoading] =
    useState<boolean>(false);
  const {
    isBulkDeleteModalOpen,
    setIsBulkDeleteModalOpen,
    dvatdata,
    setToolbarActionsOpen,
  } = props;
  const router = useRouter();
  const [isBulkDeleteConfirmOpen, setIsBulkDeleteConfirmOpen] =
    useState<boolean>(false);
  const [isBulkDeleting, setIsBulkDeleting] = useState<boolean>(false);

  const [bulkDeleteProgress, setBulkDeleteProgress] = useState<{
    current: number;
    total: number;
  }>({ current: 0, total: 0 });

  const [bulkDeleteRows, setBulkDeleteRows] = useState<
    Array<{
      id: number;
      invoice_number: string;
      invoice_date: Date;
      trade_name: string;
      tin_number: string;
      product_name: string;
      quantity: number;
      invoice_value: number;
    }>
  >([]);
  const [selectedBulkDeleteIds, setSelectedBulkDeleteIds] = useState<number[]>(
    [],
  );

  const groupedBulkDeleteRows = useMemo(() => {
    const groups: Record<
      string,
      {
        groupKey: string;
        groupLabel: string;
        rows: typeof bulkDeleteRows;
      }
    > = {};

    for (const row of bulkDeleteRows) {
      const groupKey = [
        row.tin_number,
        formateDate(row.invoice_date),
        row.invoice_number,
      ].join("|");

      if (!groups[groupKey]) {
        groups[groupKey] = {
          groupKey,
          groupLabel: `TIN: ${row.tin_number} | Date: ${formateDate(
            row.invoice_date,
          )} | Invoice: ${row.invoice_number}`,
          rows: [],
        };
      }

      groups[groupKey].rows.push(row);
    }

    return Object.values(groups);
  }, [bulkDeleteRows]);

  const toggleBulkDeleteSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedBulkDeleteIds(bulkDeleteRows.map((row) => row.id));
      return;
    }

    setSelectedBulkDeleteIds([]);
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedBulkDeleteIds.length === 0) {
      toast.error("Select at least one sale item to delete.");
      return;
    }

    setIsBulkDeleting(true);
    setBulkDeleteProgress({ current: 0, total: selectedBulkDeleteIds.length });
    await delete_sale_entry(selectedBulkDeleteIds);
    setIsBulkDeleting(false);
    setBulkDeleteProgress({ current: 0, total: 0 });
    setIsBulkDeleteConfirmOpen(false);
    setIsBulkDeleteModalOpen(false);
    setSelectedBulkDeleteIds([]);
    setBulkDeleteRows([]);
  };

  const delete_sale_entry = async (ids: number[]) => {
    if (ids.length === 0) {
      toast.error("No sale record selected to delete.");
      return;
    }

    try {
      setBulkDeleteProgress({ current: 0, total: ids.length });

      const response = await BulkDeleteSale({
        ids,
        batchSize: 50,
      });

      if (response.status && response.data) {
        setBulkDeleteProgress({
          current: response.data.successCount,
          total: ids.length,
        });

        if (response.data.successCount > 0) {
          toast.success(
            `${response.data.successCount} sale record(s) deleted successfully.`,
          );
        }
        if (response.data.failedCount > 0) {
          toast.error(
            `${response.data.failedCount} sale record(s) could not be deleted.\n${response.data.errors.join("\n")}`,
          );
        }
      } else {
        toast.error(response.message || "Failed to delete sale records.");
      }

      router.refresh();
    } catch (error) {
      toast.error("Error during bulk delete: " + String(error));
    } finally {
      // setDeleteBox(false);
    }
  };

  const openBulkDeleteModal = async () => {
    if (!dvatdata) {
      toast.error("DVAT not found.");
      return;
    }

    setIsBulkDeleteLoading(true);
    setSelectedBulkDeleteIds([]);
    try {
      const dailySaleResponse = await GetUserDailySale();

      if (!dailySaleResponse.status || !dailySaleResponse.data.result) {
        toast.error("Unable to load sale entries for bulk delete.");
        return;
      }

      const rows = dailySaleResponse.data.result.flatMap((group) =>
        group.records
          .filter((record) => !record.is_accept)
          .map((record) => ({
            id: record.id,
            invoice_number: group.invoice_number,
            invoice_date: group.invoice_date,
            trade_name: group.seller_tin_number.name_of_dealer,
            tin_number: group.seller_tin_number.tin_number,
            product_name: record.commodity_master.product_name,
            quantity: record.quantity,
            invoice_value:
              parseFloat(record.amount) + parseFloat(record.vatamount),
          })),
      );

      setBulkDeleteRows(rows);
      setIsBulkDeleteModalOpen(true);

      if (rows.length === 0) {
        toast.info("No non-accepted sale items found.");
      }
    } catch {
      toast.error("Unable to load sale entries for bulk delete.");
    } finally {
      setIsBulkDeleteLoading(false);
    }
    setIsBulkDeleteLoading(false);
  };
  return (
    <>
      <Button
        size="small"
        block
        type="default"
        loading={isBulkDeleteLoading}
        onClick={() => {
          setToolbarActionsOpen(false);
          openBulkDeleteModal();
        }}
      >
        Bulk Delete
      </Button>
      <Modal
        title="Bulk Delete Sale Items"
        open={isBulkDeleteModalOpen}
        width={1200}
        onCancel={() => {
          setIsBulkDeleteModalOpen(false);
          setSelectedBulkDeleteIds([]);
          setBulkDeleteRows([]);
        }}
        footer={null}
      >
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={
                bulkDeleteRows.length > 0 &&
                selectedBulkDeleteIds.length === bulkDeleteRows.length
              }
              onChange={(event) =>
                toggleBulkDeleteSelectAll(event.target.checked)
              }
              disabled={bulkDeleteRows.length === 0}
            />
            Select All
          </label>
          <span className="text-xs text-gray-600">
            Selected: {selectedBulkDeleteIds.length} / {bulkDeleteRows.length}
          </span>
        </div>

        <div className="max-h-[60vh] overflow-auto border rounded">
          <Table>
            <TableHeader>
              <TableRow className="bg-gray-100">
                <TableHead className="border text-center text-xs">
                  Pick
                </TableHead>
                <TableHead className="border text-center text-xs">
                  Invoice No.
                </TableHead>
                <TableHead className="border text-center text-xs">
                  Invoice Date
                </TableHead>
                <TableHead className="border text-center text-xs">
                  Trade Name
                </TableHead>
                <TableHead className="border text-center text-xs">
                  TIN Number
                </TableHead>
                <TableHead className="border text-center text-xs">
                  Product
                </TableHead>
                <TableHead className="border text-center text-xs">
                  Quantity
                </TableHead>
                <TableHead className="border text-center text-xs">
                  Invoice Value
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bulkDeleteRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-sm py-4">
                    No non-accepted sale items available.
                  </TableCell>
                </TableRow>
              ) : (
                groupedBulkDeleteRows.flatMap((group) => {
                  const allSelected = group.rows.every((row) =>
                    selectedBulkDeleteIds.includes(row.id),
                  );
                  const someSelected = group.rows.some((row) =>
                    selectedBulkDeleteIds.includes(row.id),
                  );

                  return [
                    <TableRow
                      key={`group-${group.groupKey}`}
                      className="bg-blue-50"
                    >
                      <TableCell className="border text-center text-xs">
                        <input
                          type="checkbox"
                          checked={allSelected}
                          ref={(el) => {
                            if (el)
                              el.indeterminate = !allSelected && someSelected;
                          }}
                          onChange={(event) => {
                            const checked = event.target.checked;
                            if (checked) {
                              setSelectedBulkDeleteIds((prev) => [
                                ...prev,
                                ...group.rows
                                  .map((row) => row.id)
                                  .filter((id) => !prev.includes(id)),
                              ]);
                            } else {
                              setSelectedBulkDeleteIds((prev) =>
                                prev.filter(
                                  (id) =>
                                    !group.rows.some((row) => row.id === id),
                                ),
                              );
                            }
                          }}
                        />
                      </TableCell>
                      <TableCell
                        colSpan={7}
                        className="border text-xs font-semibold"
                      >
                        {group.groupLabel}
                      </TableCell>
                    </TableRow>,
                    ...group.rows.map((row) => (
                      <TableRow key={row.id} className="hover:bg-gray-50">
                        <TableCell className="border text-center text-xs text-gray-400">
                          —
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {row.invoice_number}
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {formateDate(row.invoice_date)}
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {row.trade_name}
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {row.tin_number}
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {row.product_name}
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {row.quantity}
                        </TableCell>
                        <TableCell className="border text-center text-xs">
                          {formatIndianNumber(row.invoice_value)}
                        </TableCell>
                      </TableRow>
                    )),
                  ];
                })
              )}
            </TableBody>
          </Table>
        </div>

        <div className="mt-3 flex gap-2">
          <div className="grow"></div>
          <Button
            onClick={() => {
              setIsBulkDeleteModalOpen(false);
              setSelectedBulkDeleteIds([]);
              setBulkDeleteRows([]);
            }}
          >
            Close
          </Button>
          <Button
            danger
            type="primary"
            disabled={selectedBulkDeleteIds.length === 0}
            onClick={() => setIsBulkDeleteConfirmOpen(true)}
          >
            Delete Selected
          </Button>
        </div>
      </Modal>

      <Modal
        title="Confirm Bulk Delete"
        open={isBulkDeleteConfirmOpen}
        onCancel={() => !isBulkDeleting && setIsBulkDeleteConfirmOpen(false)}
        onOk={handleConfirmBulkDelete}
        okText="Delete Permanently"
        okButtonProps={{ danger: true, loading: isBulkDeleting }}
        cancelButtonProps={{ disabled: isBulkDeleting }}
      >
        {!isBulkDeleting ? (
          <>
            <p className="text-sm text-gray-700">
              You are about to delete {selectedBulkDeleteIds.length} sale
              item(s).
            </p>
            <p className="mt-2 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
              Warning: This action cannot be reversed. Deleted items cannot be
              restored.
            </p>
          </>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-gray-700">
                Deleting items...
              </span>
              <span className="text-sm font-semibold text-blue-600">
                {bulkDeleteProgress.current} / {bulkDeleteProgress.total}
              </span>
            </div>
            <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-blue-600 h-2.5 rounded-full transition-all duration-300 ease-in-out"
                style={{
                  width: `${(bulkDeleteProgress.current / bulkDeleteProgress.total) * 100}%`,
                }}
              ></div>
            </div>
            <p className="text-xs text-gray-500 text-center">
              {Math.round(
                (bulkDeleteProgress.current / bulkDeleteProgress.total) * 100,
              )}
              % Complete
            </p>
          </div>
        )}
      </Modal>
    </>
  );
};

export default SaleBulkDelete;
