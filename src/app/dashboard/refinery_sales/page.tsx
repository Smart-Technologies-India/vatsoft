"use client";

import GetCurrentDvatRefinerySale, {
  CurrentDvatRefinerySale,
} from "@/action/refinery_sale/getcurrentdvatrefinerysale";
import GetAllRefinerySale from "@/action/refinery_sale/getallrefinerysale";
import DeleteRefinerySale from "@/action/refinery_sale/deleterefinerysale";
import GetChallanWithRefinerySales from "@/action/challan/getchallanwithrefinerysales";
import ServerTime from "@/action/servertime";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button, Spin, Modal, Input, Select, Pagination } from "antd";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import AddRefinery from "@/components/refinery/addrefinery";
import { encryptURLData } from "@/utils/methods";
import * as XLSX from "xlsx";

const formatDate = (value: Date | string) => {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
};

const formatIndianNumber = (num: number): string => {
  if (!Number.isFinite(num)) return "0";
  const numStr = Math.floor(num).toString();
  if (numStr.length <= 3) return numStr;

  const lastThree = numStr.slice(-3);
  const remaining = numStr.slice(0, -3);
  const withCommas = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${withCommas},${lastThree}`;
};

const formatIndianCurrency = (value: number): string => {
  if (!Number.isFinite(value)) return "0.00";
  const parts = value.toFixed(2).split(".");
  const integerPart = formatIndianNumber(Number(parts[0]));
  return `${integerPart}.${parts[1]}`;
};

const formatQuantity = (value: number) => {
  if (!Number.isFinite(value)) {
    return "0";
  }

  return Number.isInteger(value)
    ? String(value)
    : String(Number(value.toFixed(3)));
};

const formatDateKey = (value: Date | string) => {
  const date = new Date(value);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatMonthInputValue = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
};

const getStatusColor = (status: string) => {
  const statusColorMap: Record<string, { bg: string; text: string }> = {
    PAID: { bg: "bg-green-100", text: "text-green-800" },
    VATPAID: { bg: "bg-blue-100", text: "text-blue-800" },
    DISPATCH: { bg: "bg-amber-100", text: "text-amber-800" },
  };
  return statusColorMap[status] || { bg: "bg-gray-100", text: "text-gray-800" };
};

const getStatusRowColor = (status: string) => {
  const statusRowColorMap: Record<string, string> = {
    SALE: "bg-red-50 hover:bg-red-100 border-red-200",
    PAID: "bg-green-50 hover:bg-green-100 border-green-200",
    VATPAID: "bg-blue-50 hover:bg-blue-100 border-blue-200",
    DISPATCH: "bg-amber-50 hover:bg-amber-100 border-amber-200",
  };

  return statusRowColorMap[status] || "hover:bg-gray-50";
};

type GroupedRefinerySale = {
  id: number;
  invoiceNumber: string;
  invoiceDate: Date;
  refineryName: string;
  productSummary: string;
  count: number;
  quantity: number;
  taxPercentDisplay: string;
  vatAmount: number;
  taxableAmount: number;
  invoiceValue: number;
  status: string;
  challanId: number | null;
  challanCount: number;
  challanNumber: string | null;
  challanDate: Date | null;
};

const RefinerySalesPage = () => {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);
  const [sales, setSales] = useState<CurrentDvatRefinerySale[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [sortField, setSortField] = useState<
    "invoiceNumber" | "invoiceDate" | "refineryName" | "status" | "invoiceValue"
  >("invoiceDate");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "SALE" | "PAID" | "VATPAID" | "DISPATCH"
  >("all");
  const [selectedPeriod, setSelectedPeriod] = useState<string>(
    formatMonthInputValue(ServerTime().data as Date),
  );
  const [dateFilter, setDateFilter] = useState<{
    startDate: string;
    endDate: string;
  }>({ startDate: "", endDate: "" });
  const [deleteModalState, setDeleteModalState] = useState<{
    open: boolean;
    saleId: number | null;
    isDeleting: boolean;
  }>({
    open: false,
    saleId: null,
    isDeleting: false,
  });
  const [isChallanModalOpen, setIsChallanModalOpen] = useState(false);
  const [selectedChallanId, setSelectedChallanId] = useState<number | null>(
    null,
  );
  const [challanData, setChallanData] = useState<any>(null);
  const [isChallanLoading, setIsChallanLoading] = useState(false);
  const [pagination, setPagination] = useState({
    take: 10,
    skip: 0,
    total: 0,
  });
  const [isDownloading, setIsDownloading] = useState(false);

  const loadSales = useCallback(
    async (startDate: string = "", endDate: string = "") => {
      setIsLoading(true);
      try {
        const response = await GetCurrentDvatRefinerySale(
          startDate && endDate ? { startDate, endDate } : undefined,
        );
        if (!response.status || !response.data) {
          setSales([]);
          toast.info(response.message || "No refinery sales found.");
          return;
        }

        setSales(response.data);
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  const handleDeleteConfirm = async () => {
    if (!deleteModalState.saleId) return;

    const deleteSaleId = deleteModalState.saleId;

    setDeleteModalState((prev) => ({ ...prev, isDeleting: true }));

    try {
      const response = await DeleteRefinerySale({
        id: deleteSaleId,
      });

      if (response.status) {
        // FIRST: Close modal immediately
        setDeleteModalState({
          open: false,
          saleId: null,
          isDeleting: false,
        });

        // SECOND: Show success toast
        toast.success(
          response.message || "Refinery sale deleted successfully.",
        );

        // THIRD: Reload all data
        await loadSales();
      } else {
        toast.error(response.message || "Failed to delete refinery sale.");
        setDeleteModalState((prev) => ({ ...prev, isDeleting: false }));
      }
    } catch (error) {
      toast.error("An error occurred while deleting refinery sale.");
      setDeleteModalState((prev) => ({ ...prev, isDeleting: false }));
    }
  };

  const openDeleteModal = (saleId: number) => {
    setDeleteModalState({
      open: true,
      saleId,
      isDeleting: false,
    });
  };

  const closeDeleteModal = () => {
    setDeleteModalState({
      open: false,
      saleId: null,
      isDeleting: false,
    });
  };

  const openChallanModal = async (challanId: number) => {
    setSelectedChallanId(challanId);
    setIsChallanModalOpen(true);
    setIsChallanLoading(true);

    try {
      const response = await GetChallanWithRefinerySales(challanId);
      if (response.status && response.data) {
        setChallanData(response.data);
      } else {
        toast.error(response.message || "Failed to load challan details");
      }
    } catch (error) {
      toast.error("Error loading challan details");
      console.error(error);
    } finally {
      setIsChallanLoading(false);
    }
  };

  const closeChallanModal = () => {
    setIsChallanModalOpen(false);
    setSelectedChallanId(null);
    setChallanData(null);
  };

  // Initial load with current month
  useEffect(() => {
    const today = ServerTime().data as Date;
    const monthValue = formatMonthInputValue(today);
    setSelectedPeriod(monthValue);
  }, []);

  // Update dateFilter when selectedPeriod changes
  useEffect(() => {
    if (!selectedPeriod) {
      setDateFilter({ startDate: "", endDate: "" });
      return;
    }

    const [yearString, monthString] = selectedPeriod.split("-");
    const year = Number(yearString);
    const monthIndex = Number(monthString) - 1;

    const startDate = new Date(year, monthIndex, 1);
    const endDate = new Date(year, monthIndex + 1, 0, 23, 59, 59, 999);

    setDateFilter({
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
    });
  }, [selectedPeriod]);

  // Load sales when dateFilter changes
  useEffect(() => {
    if (!dateFilter.startDate || !dateFilter.endDate) {
      setSales([]);
      return;
    }

    const loadFilteredSales = async () => {
      await loadSales(dateFilter.startDate, dateFilter.endDate);
    };

    loadFilteredSales();
  }, [dateFilter.startDate, dateFilter.endDate, loadSales]);

  const formatQuantity = (value: number) => {
    if (!Number.isFinite(value)) {
      return "0";
    }

    return Number.isInteger(value)
      ? String(value)
      : String(Number(value.toFixed(3)));
  };

  const groupedSales = useMemo(() => {
    const grouped = new Map<string, GroupedRefinerySale>();

    sales.forEach((sale) => {
      const invoiceDateKey = formatDateKey(sale.invoice_date);
      const groupKey = `${sale.refineryId}|${sale.invoice_number}|${invoiceDateKey}`;
      const taxable = Number.parseFloat(sale.amount || "0");
      const vat = Number.parseFloat(sale.vatamount || "0");
      const status = sale.refinery_status || "SALE";
      const productName = sale.commodity_master.product_name || "Item";

      const existing = grouped.get(groupKey);

      if (!existing) {
        grouped.set(groupKey, {
          id: sale.id,
          invoiceNumber: sale.invoice_number,
          invoiceDate: new Date(sale.invoice_date),
          refineryName:
            sale.refinery.tradename || sale.refinery.name || "Refinery",
          productSummary: productName,
          count: 1,
          quantity: Number(sale.quantity || 0),
          taxPercentDisplay: `${sale.tax_percent}%`,
          vatAmount: vat,
          taxableAmount: taxable,
          invoiceValue: taxable + vat,
          status,
          challanId: sale.challanId || null,
          challanCount: sale.challanId ? 1 : 0,
          challanNumber: sale.challan?.cpin || null,
          challanDate: sale.challan?.transaction_date || null,
        });
        return;
      }

      existing.count += 1;
      existing.quantity += Number(sale.quantity || 0);
      existing.vatAmount += vat;
      existing.taxableAmount += taxable;
      existing.invoiceValue += taxable + vat;
      existing.productSummary =
        existing.count > 1 ? `${existing.count} items` : productName;
      existing.taxPercentDisplay =
        existing.count > 1 ? "Multiple" : `${sale.tax_percent}%`;

      // Track challan count
      if (
        sale.challanId &&
        (!existing.challanId || existing.challanId !== sale.challanId)
      ) {
        existing.challanCount += 1;
        if (!existing.challanId) {
          existing.challanId = sale.challanId;
        }
      }

      const statuses = [existing.status, status];
      if (statuses.includes("COMPLETED")) {
        existing.status = "COMPLETED";
      } else if (statuses.includes("DISPATCH")) {
        existing.status = "DISPATCH";
      } else if (statuses.every((value) => value === "VATPAID")) {
        existing.status = "VATPAID";
      } else if (statuses.includes("PAID")) {
        existing.status = "PAID";
      } else {
        existing.status = "SALE";
      }
    });

    return Array.from(grouped.values())
      .filter((sale) => {
        // Status filter
        if (statusFilter !== "all" && sale.status !== statusFilter) {
          return false;
        }

        // Search term filter
        if (searchTerm.trim() !== "") {
          const search = searchTerm.toLowerCase();
          const matchInvoiceNumber = sale.invoiceNumber
            .toLowerCase()
            .includes(search);
          const matchRefinery = sale.refineryName
            .toLowerCase()
            .includes(search);
          const matchProduct = sale.productSummary
            .toLowerCase()
            .includes(search);

          if (!matchInvoiceNumber && !matchRefinery && !matchProduct) {
            return false;
          }
        }

        return true;
      })
      .sort((a, b) => {
        let comparison = 0;

        switch (sortField) {
          case "invoiceNumber":
            comparison = a.invoiceNumber.localeCompare(b.invoiceNumber);
            break;
          case "invoiceDate":
            comparison = a.invoiceDate.getTime() - b.invoiceDate.getTime();
            break;
          case "refineryName":
            comparison = a.refineryName.localeCompare(b.refineryName);
            break;
          case "status":
            comparison = a.status.localeCompare(b.status);
            break;
          case "invoiceValue":
            comparison = a.invoiceValue - b.invoiceValue;
            break;
          default:
            comparison = 0;
        }

        return sortOrder === "asc" ? comparison : -comparison;
      });
  }, [sales, searchTerm, sortField, sortOrder, statusFilter]);

  useEffect(() => {
    // Reset pagination to first page when filters change
    setPagination((prev) => ({ ...prev, skip: 0, total: groupedSales.length }));
  }, [groupedSales.length, searchTerm, statusFilter]);

  const pagedSales = useMemo(() => {
    return groupedSales.slice(
      pagination.skip,
      pagination.skip + pagination.take,
    );
  }, [groupedSales, pagination.skip, pagination.take]);

  const totals = useMemo(() => {
    return sales.reduce(
      (acc, sale) => {
        const taxable = Number.parseFloat(sale.amount || "0");
        const vat = Number.parseFloat(sale.vatamount || "0");
        acc.taxableValue += taxable;
        acc.vatAmount += vat;
        acc.invoiceValue += taxable + vat;
        return acc;
      },
      { taxableValue: 0, vatAmount: 0, invoiceValue: 0 },
    );
  }, [sales]);

  const handleCreated = (saleIds: number[]) => {
    const firstSaleId = saleIds[0];
    if (!firstSaleId) {
      return;
    }

    router.push(
      `/dashboard/refinery_sales/view/${encryptURLData(firstSaleId.toString())}`,
    );
  };

  const openDrawer = () => {
    setIsDrawerOpen(true);
  };

  const onPageChange = (page: number, pageSize: number) => {
    setPagination((prev) => ({
      ...prev,
      take: pageSize,
      skip: (page - 1) * pageSize,
    }));
  };

  const handleDownloadExcel = async () => {
    setIsDownloading(true);
    try {
      const response = await GetAllRefinerySale();
      if (!response.status || !response.data || response.data.length === 0) {
        toast.info("No data to download");
        return;
      }

      const data = response.data.map((sale, index) => ({
        "Sr. No.": index + 1,
        "Invoice Number": sale.invoice_number,
        "Invoice Date": formatDate(sale.invoice_date),
        Seller: sale.refinery.tradename || sale.refinery.name || "Refinery",
        Product: sale.commodity_master.product_name || "Item",
        Litres: formatQuantity(Number(sale.quantity || 0)),
        "Challan Number": sale.challan?.cpin || "—",
        "Challan Date": sale.challan?.transaction_date
          ? formatDate(sale.challan.transaction_date)
          : "—",
        Status: sale.refinery_status || "SALE",
      }));

      const ws = XLSX.utils.json_to_sheet(data);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Refinery Sales");

      // Auto-size columns
      const colWidths = [
        { wch: 8 },
        { wch: 15 },
        { wch: 12 },
        { wch: 20 },
        { wch: 20 },
        { wch: 10 },
        { wch: 15 },
        { wch: 12 },
        { wch: 12 },
      ];
      ws["!cols"] = colWidths;

      XLSX.writeFile(
        wb,
        `Refinery-Sales-All-${new Date().toISOString().split("T")[0]}.xlsx`,
      );
      toast.success("Excel file downloaded successfully");
    } catch (error) {
      toast.error("Failed to download Excel file");
      console.error(error);
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <main className="p-3 bg-gray-50">
      <div className="max-w-7xl mx-auto space-y-3">
        <div className="">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-lg font-medium text-gray-900">
              Refinery Sales
            </h1>
            <div className="grow"></div>
            <Button
              onClick={handleDownloadExcel}
              loading={isDownloading}
              disabled={isDownloading}
            >
              Download Excel
            </Button>
            <Button type="primary" onClick={openDrawer}>
              Add Refinery Sale
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
            <p className="text-xs text-gray-600 mb-1">Total Invoices</p>
            <p className="text-lg font-medium text-gray-900">
              {groupedSales.length}
            </p>
          </div>
          <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
            <p className="text-xs text-gray-600 mb-1">Total VAT</p>
            <p className="text-lg font-medium text-gray-900">
              ₹{formatIndianCurrency(totals.vatAmount)}
            </p>
          </div>
          <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
            <p className="text-xs text-gray-600 mb-1">Total Invoice Value</p>
            <p className="text-lg font-medium text-gray-900">
              ₹{formatIndianCurrency(totals.invoiceValue)}
            </p>
          </div>
        </div>

        <AddRefinery
          open={isDrawerOpen}
          onClose={() => setIsDrawerOpen(false)}
          onCreated={handleCreated}
        />

        {isLoading ? (
          <div className="bg-white rounded shadow-sm border p-8 flex justify-center">
            <Spin />
          </div>
        ) : (
          <>
            <div className="bg-white rounded shadow-sm border p-4">
              {/* Search, Sort, and Filter Controls */}
              <div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3 items-end">
                  <div className="w-full">
                    <label className="text-xs font-medium text-gray-700 mb-1 block">
                      Search
                    </label>
                    <Input
                      size="small"
                      placeholder="Invoice number, refinery name, product..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      style={{ width: "100%" }}
                    />
                  </div>

                  <div className="w-full">
                    <label className="text-xs font-medium text-gray-700 mb-1 block">
                      Month & Year
                    </label>
                    <Select
                      size="small"
                      placeholder="Select Month & Year"
                      value={selectedPeriod || undefined}
                      onChange={setSelectedPeriod}
                      allowClear
                      style={{ width: "100%" }}
                    >
                      {Array.from({ length: 12 }, (_, i) => {
                        const startDate = new Date(2026, 6, 1); // July 2026
                        const date = new Date(startDate);
                        date.setMonth(startDate.getMonth() + i);

                        const today = ServerTime().data as Date;
                        if (date > today) return null;

                        const value = formatMonthInputValue(date);
                        const label = date.toLocaleDateString("en-US", {
                          year: "numeric",
                          month: "long",
                        });
                        return (
                          <Select.Option key={value} value={value}>
                            {label}
                          </Select.Option>
                        );
                      }).filter(Boolean)}
                    </Select>
                  </div>

                  <div className="w-full">
                    <label className="text-xs font-medium text-gray-700 mb-1 block">
                      Sort By
                    </label>
                    <Select
                      size="small"
                      value={sortField}
                      onChange={(value) => setSortField(value as any)}
                      options={[
                        { label: "Invoice Date", value: "invoiceDate" },
                        { label: "Invoice Number", value: "invoiceNumber" },
                        { label: "Refinery Name", value: "refineryName" },
                        { label: "Status", value: "status" },
                        { label: "Invoice Value", value: "invoiceValue" },
                      ]}
                      style={{ width: "100%" }}
                      />
                  </div>

                  <div className="w-full">
                    <label className="text-xs font-medium text-gray-700 mb-1 block">
                      Order
                    </label>
                    <Select
                      size="small"
                      value={sortOrder}
                      onChange={(value) =>
                        setSortOrder(value as "asc" | "desc")
                      }
                      options={[
                        { label: "Ascending", value: "asc" },
                        { label: "Descending", value: "desc" },
                      ]}
                      style={{ width: "100%" }}
                    />
                  </div>

                  <div className="w-full">
                    <label className="text-xs font-medium text-gray-700 mb-1 block">
                      Status
                    </label>
                    <Select
                      size="small"
                      value={statusFilter}
                      onChange={(value) => setStatusFilter(value as any)}
                      options={[
                        { label: "All Status", value: "all" },
                        { label: "Sale", value: "SALE" },
                        { label: "Paid", value: "PAID" },
                        { label: "VAT Paid", value: "VATPAID" },
                        { label: "Dispatch", value: "DISPATCH" },
                      ]}
                      style={{ width: "100%" }}
                    />
                  </div>

                  <div className="w-full">
                    {(searchTerm ||
                      statusFilter !== "all" ||
                      selectedPeriod) && (
                      <Button
                        size="small"
                        type="default"
                        onClick={() => {
                          setSearchTerm("");
                          setStatusFilter("all");
                          setSortField("invoiceDate");
                          setSortOrder("desc");
                          setSelectedPeriod(
                            formatMonthInputValue(ServerTime().data as Date),
                          );
                        }}
                      >
                        Clear Filters
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {groupedSales.length > 0 ? (
              <div className="bg-white rounded shadow-sm border p-3">
                <div className="overflow-x-auto">
                  <Table className="border">
                    <TableHeader>
                      <TableRow className="bg-gray-50 border-b">
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Sr. No.
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Invoice Number
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Invoice Date
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Seller
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Product
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Litres
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Tax Rate
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          VAT Amount
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Taxable Value
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Status
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Challan
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Action
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {pagedSales.map((sale, index) => {
                        const status = sale.status || "SALE";
                        const displayIndex = pagination.skip + index + 1;

                        return (
                          <TableRow
                            key={sale.id}
                            className={`border-b ${getStatusRowColor(status)}`}
                          >
                            <TableCell className="text-center p-2 text-xs">
                              {displayIndex}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.invoiceNumber}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {formatDate(sale.invoiceDate)}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.refineryName}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.productSummary}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {formatQuantity(sale.quantity)}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.taxPercentDisplay}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              ₹{formatIndianCurrency(sale.vatAmount)}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              ₹{formatIndianCurrency(sale.taxableAmount)}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              <span
                                className={`px-2 py-1 rounded-full text-xs font-medium ${
                                  getStatusColor(status).bg
                                } ${getStatusColor(status).text}`}
                              >
                                {status}
                              </span>
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.challanId && sale.challanCount > 0 ? (
                                <Button
                                  type="link"
                                  size="small"
                                  onClick={() =>
                                    openChallanModal(sale.challanId!)
                                  }
                                  className="text-blue-600 hover:text-blue-800 font-medium"
                                >
                                  {sale.challanCount}
                                </Button>
                              ) : (
                                <span className="text-gray-400 text-xs">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              <div className="flex gap-1 justify-center">
                                <Button
                                  size="small"
                                  onClick={() =>
                                    router.push(
                                      `/dashboard/refinery_sales/view/${encryptURLData(sale.id.toString())}`,
                                    )
                                  }
                                >
                                  View
                                </Button>
                                {status === "SALE" && (
                                  <Button
                                    size="small"
                                    danger
                                    onClick={() => openDeleteModal(sale.id)}
                                  >
                                    Delete
                                  </Button>
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination */}
                {groupedSales.length > 0 && (
                  <div className="flex justify-end mt-4">
                    <Pagination
                      current={
                        Math.floor(pagination.skip / pagination.take) + 1
                      }
                      pageSize={pagination.take}
                      total={pagination.total}
                      onChange={onPageChange}
                      showSizeChanger
                      pageSizeOptions={[5, 10, 20, 50]}
                    />
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-white rounded shadow-sm border p-12 text-center">
                <p className="text-gray-500">
                  No refinery sales found for selected filters.
                </p>
              </div>
            )}
          </>
        )}

        <Modal
          title="Delete Refinery Sale"
          open={deleteModalState.open}
          onCancel={closeDeleteModal}
          okText="Delete"
          cancelText="Cancel"
          okButtonProps={{ danger: true, loading: deleteModalState.isDeleting }}
          onOk={handleDeleteConfirm}
        >
          <p>
            Are you sure you want to delete this refinery sale? This action
            cannot be undone.
          </p>
        </Modal>

        <Modal
          title={`Challan Details`}
          open={isChallanModalOpen}
          onCancel={closeChallanModal}
          width={1200}
          footer={[
            <Button key="close" onClick={closeChallanModal}>
              Close
            </Button>,
          ]}
          loading={isChallanLoading}
        >
          {isChallanLoading ? (
            <div className="flex justify-center py-8">
              <Spin />
            </div>
          ) : challanData ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <h3 className="font-semibold text-gray-900 text-sm">
                  Challan Information
                </h3>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gray-50">
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Challan Number
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Challan Date
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Payment Status
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Total Amount
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow className="hover:bg-gray-50">
                        <TableCell className="text-center p-2 text-xs font-semibold">
                          {challanData.challan.cpin}
                        </TableCell>
                        <TableCell className="text-center p-2 text-xs">
                          {formatDate(challanData.challan.transaction_date)}
                        </TableCell>
                        <TableCell className="text-center p-2 text-xs">
                          <span
                            className={`px-2 py-1 rounded-full text-xs font-medium ${
                              challanData.challan.paymentstatus === "PAID"
                                ? "bg-green-100 text-green-800"
                                : challanData.challan.paymentstatus ===
                                    "PENDING"
                                  ? "bg-amber-100 text-amber-800"
                                  : "bg-gray-100 text-gray-800"
                            }`}
                          >
                            {challanData.challan.paymentstatus}
                          </span>
                        </TableCell>
                        <TableCell className="text-center p-2 text-xs font-semibold">
                          {challanData.challan.total_tax_amount}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="font-semibold text-gray-900 text-sm">
                  Mapped Refinery Sales
                </h3>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gray-50">
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Sr. No.
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Invoice Number
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Invoice Date
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Refinery
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Product
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Quantity
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          Taxable Value
                        </TableHead>
                        <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                          VAT Amount
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {challanData.refinerySales.map(
                        (sale: any, index: number) => (
                          <TableRow key={sale.id} className="hover:bg-gray-50">
                            <TableCell className="text-center p-2 text-xs">
                              {index + 1}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.invoice_number}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {formatDate(sale.invoice_date)}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.refinery?.tradename ||
                                sale.refinery?.name ||
                                "N/A"}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.commodity_master?.product_name || "N/A"}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {formatQuantity(sale.quantity)}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.amount}
                            </TableCell>
                            <TableCell className="text-center p-2 text-xs">
                              {sale.vatamount}
                            </TableCell>
                          </TableRow>
                        ),
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          ) : (
            <p className="text-gray-500 text-center py-4">
              No challan data available
            </p>
          )}
        </Modal>
      </div>
    </main>
  );
};

export default RefinerySalesPage;
