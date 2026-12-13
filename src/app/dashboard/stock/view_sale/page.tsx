"use client";
import AcceptSaleWithoutDvat from "@/action/stock/acceptsalewithoutdvat";
import AcceptSaleForPendingProcess from "@/action/stock/acceptsaleforpendingprocess";
import AutoAcceptSaleByDays from "@/action/stock/autoacceptsalebydays";
import DeleteSaleItem from "@/action/stock/deletesaleitem";
import DeleteSaleForRestaurantLiquor from "@/action/stock/deletesaleforrestaurantliquor";
import UpdateInvoiceNumber from "@/action/stock/updateinvoicenumber";
import { PayByWalletLiquor } from "@/action/challan/paybywalletliquor";
import {
  DailySaleSummary,
  GroupedDailySale,
} from "@/action/stock/getuserdailysale";
import GetUserDailySaleFiltered from "@/action/stock/getuserdailysalefiltered";
import { DailySaleProvider } from "@/components/forms/dailysale/dailysale";
import { CreditNoteDrawer } from "@/components/forms/creditnote/creditnotedrawer";
import { DebitNoteDrawer } from "@/components/forms/debitnote/debitnotedrawer";
import { AntDesignMenuOutlined } from "@/components/icons";
import { WalletPaymentModal } from "@/components/payment/WalletPaymentModal";
import { PaymentButtons } from "@/components/payment/PaymentButtons";
import { PostPaymentAddItemDrawer } from "@/components/stock/PostPaymentAddItemDrawer";
import { usePaymentState } from "@/hooks/usePaymentState";
import { usePostPaymentAddItem } from "@/hooks/usePostPaymentAddItem";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { encryptURLData, formateDate } from "@/utils/methods";
import { dvat04 } from "@prisma/client";
import {
  Button,
  Drawer,
  Input,
  Modal,
  Pagination,
  Popover,
  Radio,
  RadioChangeEvent,
  Select,
} from "antd";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "react-toastify";
import * as XLSX from "xlsx";

import GetUserDvat04Anx from "@/action/dvat/getuserdvatanx";
import GetAllDvat04 from "@/action/dvat/getalldvat";
import GetAllTinNumberMaster from "@/action/tin_number/getalltinnumber";
import DownloadSaleSample from "./downloadsalesample";
import GetReturnMonth from "@/action/dvat/getreturnmonth";
import SaleBulkUpload from "./salebulk";
import ServerTime from "@/action/servertime";
import ConvertToDvat31 from "./converttodvat31";
import SaleBulkDelete from "./salebulkdelete";

type DailySaleFilteredSummary = {
  overallSummary: DailySaleSummary;
  filteredSummary: DailySaleSummary;
};

const DEFAULT_SALE_SUMMARY: DailySaleSummary = {
  totalInvoices: 0,
  totalTaxableValue: 0,
  totalVatAmount: 0,
  totalInvoiceValue: 0,
};

const formatDateInputValue = (date: Date): string => {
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

// Indian number formatting function (e.g., 344234 -> 3,44,234)
const formatIndianNumber = (num: number): string => {
  if (!Number.isFinite(num)) return "0";
  const numStr = Math.floor(num).toString();
  if (numStr.length <= 3) return numStr;

  const lastThree = numStr.slice(-3);
  const remaining = numStr.slice(0, -3);
  const withCommas = remaining.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
  return `${withCommas},${lastThree}`;
};

const DocumentWiseDetails = () => {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [toolbarActionsOpen, setToolbarActionsOpen] = useState(false);

  // Search and Filter states for daily sale table
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedPeriod, setSelectedPeriod] = useState<string>(
    formatMonthInputValue(ServerTime().data as Date),
  );
  const [dateFilter, setDateFilter] = useState<{
    startDate: string;
    endDate: string;
  }>({ startDate: "", endDate: "" });
  const [acceptStatusFilter, setAcceptStatusFilter] = useState<
    "all" | "pending" | "accepted"
  >("all");

  const [dailySale, setDailySale] = useState<Array<GroupedDailySale>>([]);
  const [overallSaleSummary, setOverallSaleSummary] =
    useState<DailySaleSummary>(DEFAULT_SALE_SUMMARY);
  const [filteredSaleSummary, setFilteredSaleSummary] =
    useState<DailySaleSummary>(DEFAULT_SALE_SUMMARY);

  const isFilterApplied = useMemo(
    () =>
      searchTerm.trim() !== "" ||
      dateFilter.startDate !== "" ||
      dateFilter.endDate !== "" ||
      acceptStatusFilter !== "all",
    [searchTerm, dateFilter.startDate, dateFilter.endDate, acceptStatusFilter],
  );

  const cardSummary = isFilterApplied
    ? filteredSaleSummary
    : overallSaleSummary;

  const route = useRouter();
  const [openPopovers, setOpenPopovers] = useState<{ [key: number]: boolean }>(
    {},
  );
  const handleOpenChange = (newOpen: boolean, index: number) => {
    setOpenPopovers((prev) => ({
      ...prev,
      [index]: newOpen,
    }));
  };

  const handleNavigateGeneratedInvoices = useCallback(() => {
    setToolbarActionsOpen(false);
    setTimeout(() => {
      router.push("/dashboard/stock/view_generated_invoice");
    }, 0);
  }, [router]);

  const handelClose = (index: number) => {
    setOpenPopovers((prev) => ({
      ...prev,
      [index]: false,
    }));
  };

  const [pagination, setPaginatin] = useState<{
    take: number;
    skip: number;
    total: number;
  }>({
    take: 25,
    skip: 0,
    total: 0,
  });

  const [dvatdata, setDvatData] = useState<dvat04>();
  const [allDvatTinNumbers, setAllDvatTinNumbers] = useState<Set<string>>(
    new Set(),
  );
  const [allTinMasterTinNumbers, setAllTinMasterTinNumbers] = useState<
    Set<string>
  >(new Set());

  const [selectedGroup, setSelectedGroup] = useState<GroupedDailySale | null>(
    null,
  );
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isSingleAcceptLoading, setIsSingleAcceptLoading] =
    useState<boolean>(false);

  const [isDeleteLoading, setIsDeleteLoading] = useState<boolean>(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [itemsToDeleteGroup, setItemsToDeleteGroup] =
    useState<GroupedDailySale | null>(null);
  const [itemsToDelete, setItemsToDelete] = useState<any[]>([]);

  const {
    isWalletPaymentLoading,
    setIsWalletPaymentLoading,
    walletBalance,
    setWalletBalance,
    isWalletConfirmModalOpen,
    setIsWalletConfirmModalOpen,
    isPaid,
    setIsPaid,
  } = usePaymentState();

  const { isDrawerOpen, setIsDrawerOpen } = usePostPaymentAddItem();

  const [filedReturnPeriods, setFiledReturnPeriods] = useState<Set<string>>(
    new Set(),
  );

  const normalizeTin = (tinNumber: string): string => tinNumber.trim();

  const downloadDailySaleReport = async () => {
    if (!dvatdata) {
      toast.error("DVAT not found.");
      return;
    }

    setIsDownloadingSaleDailyReport(true);
    try {
      const BATCH_SIZE = 1000;
      let skip = 0;
      let total = Number.POSITIVE_INFINITY;
      const reportData: GroupedDailySale[] = [];

      // Determine the date range to use for filtering
      let reportStartDate = "";
      let reportEndDate = "";

      // If there's a custom date filter applied, use it
      if (dateFilter.startDate && dateFilter.endDate) {
        reportStartDate = dateFilter.startDate;
        reportEndDate = dateFilter.endDate;
      } else if (selectedPeriod) {
        // Otherwise, if a month is selected, calculate the date range for that month
        const [year, month] = selectedPeriod.split("-");
        const monthStart = new Date(parseInt(year), parseInt(month) - 1, 1);
        const monthEnd = new Date(parseInt(year), parseInt(month), 0);
        reportStartDate = formatDateInputValue(monthStart);
        reportEndDate = formatDateInputValue(monthEnd);
      }
      // If neither is true, leave dates empty to fetch all data

      while (skip < total) {
        const reportResponse = await GetUserDailySaleFiltered({
          dvatid: dvatdata.id,
          skip,
          take: BATCH_SIZE,
          searchTerm: "",
          startDate: reportStartDate,
          endDate: reportEndDate,
          acceptStatusFilter: "all",
        });

        if (!reportResponse.status || !reportResponse.data?.result) {
          toast.error(reportResponse.message || "Unable to load report data.");
          return;
        }

        const batch = reportResponse.data.result;
        reportData.push(...batch);
        total = reportResponse.data.total;
        skip += BATCH_SIZE;

        if (batch.length === 0) {
          break;
        }
      }

      if (reportData.length === 0) {
        toast.info("No sale records found to export.");
        return;
      }

      const detailRows = reportData.flatMap((group) =>
        group.records.map((record) => ({
          "Invoice No.": group.invoice_number,
          "Invoice Date": formateDate(group.invoice_date),
          "Trade Name": group.seller_tin_number.name_of_dealer,
          "TIN Number": group.seller_tin_number.tin_number,
          "Product Name": record.commodity_master.product_name,
          "Item Code": record.commodity_master.id,
          Quantity: record.quantity,
          "Invoice Value": Number(
            (parseFloat(record.vatamount) + parseFloat(record.amount)).toFixed(
              2,
            ),
          ),
          "Tax Rate": record.tax_percent,
          "VAT Amount": Number(parseFloat(record.vatamount).toFixed(2)),
          "Taxable Value": Number(parseFloat(record.amount).toFixed(2)),
          URN: record.urn_number ?? "",
          "Accept Status": record.is_accept ? "ACCEPTED" : "PENDING",
        })),
      );

      if (detailRows.length === 0) {
        toast.info("No invoice item records found to export.");
        return;
      }

      const worksheet = XLSX.utils.json_to_sheet(detailRows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Invoice Details");

      const fileDate = (ServerTime().data as Date).toISOString().slice(0, 10);
      XLSX.writeFile(workbook, `dailySale_report_${fileDate}.xlsx`);
      toast.success(
        `Excel file downloaded successfully! (${detailRows.length} items)`,
      );
    } catch (error) {
      console.error("Download error:", error);
      toast.error("Failed to download Excel file.");
    } finally {
      setIsDownloadingSaleDailyReport(false);
    }
  };

  const init = async () => {
    // setLoading(true);

    const dvat_response = await GetUserDvat04Anx({});

    if (dvat_response.status && dvat_response.data) {
      setDvatData(dvat_response.data);
      setWalletBalance(parseFloat(dvat_response.data.wallet || "0"));
      await loadFiledReturnPeriods(dvat_response.data.id);
      const daily_sale_response = await GetUserDailySaleFiltered({
        dvatid: dvat_response.data.id,
        skip: 0,
        take: 25,
        searchTerm,
        startDate: dateFilter.startDate,
        endDate: dateFilter.endDate,
        acceptStatusFilter,
      });

      if (daily_sale_response.status && daily_sale_response.data.result) {
        setPaginatin({
          skip: daily_sale_response.data.skip,
          take: daily_sale_response.data.take,
          total: daily_sale_response.data.total,
        });
        setDailySale(daily_sale_response.data.result);
        const summary = daily_sale_response.data.summary as
          | DailySaleFilteredSummary
          | undefined;
        setOverallSaleSummary(summary?.overallSummary ?? DEFAULT_SALE_SUMMARY);
        setFilteredSaleSummary(
          summary?.filteredSummary ?? DEFAULT_SALE_SUMMARY,
        );
      }
    }
    // setLoading(false);
  };

  const refreshSelectedGroupModal = async () => {
    if (!selectedGroup || !dvatdata) return;

    const daily_sale_response = await GetUserDailySaleFiltered({
      dvatid: dvatdata.id,
      skip: 0,
      take: 25,
      searchTerm,
      startDate: dateFilter.startDate,
      endDate: dateFilter.endDate,
      acceptStatusFilter,
    });

    if (daily_sale_response.status && daily_sale_response.data.result) {
      const groupKey = `${selectedGroup.seller_tin_number.tin_number}-${selectedGroup.invoice_number}`;
      const updatedGroup = daily_sale_response.data.result.find(
        (group) =>
          `${group.seller_tin_number.tin_number}-${group.invoice_number}` ===
          groupKey,
      );

      if (updatedGroup) {
        setSelectedGroup(updatedGroup);
      } else {
        setIsGroupModalOpen(false);
        setSelectedGroup(null);
        toast.info("Invoice group no longer available.");
      }
    }
  };

  const getPeriodKey = (year: string | number, month: string) =>
    `${year}-${month}`;

  const loadFiledReturnPeriods = useCallback(async (dvatid: number) => {
    const returnMonthResponse = await GetReturnMonth({ dvatid });
    if (returnMonthResponse.status && returnMonthResponse.data) {
      const periods = new Set<string>();
      returnMonthResponse.data.forEach((entry) => {
        if (entry.filing_status) {
          periods.add(getPeriodKey(entry.year, entry.month));
        }
      });
      setFiledReturnPeriods(periods);
      return;
    }

    setFiledReturnPeriods(new Set());
  }, []);

  // Phase 1: Load essential data (auth, DVAT, filed return periods)
  useEffect(() => {
    const initEssentialData = async () => {
      setIsLoading(true);
      try {
        const dvat_response = await GetUserDvat04Anx({});

        if (dvat_response.status && dvat_response.data) {
          setDvatData(dvat_response.data);
          setWalletBalance(parseFloat(dvat_response.data.wallet || "0"));

          // Load filed return periods in background
          await loadFiledReturnPeriods(dvat_response.data.id);
        }
      } finally {
        setIsLoading(false);
      }
    };
    initEssentialData();
  }, [loadFiledReturnPeriods]);

  const [isValidationDataReady, setIsValidationDataReady] = useState(false);

  // OPTIMIZATION: Lazy load only when needed (removed auto-loading)
  const isValidationDataLoaded = useRef(false);
  const loadValidationDataOnDemand = useCallback(async () => {
    if (isValidationDataLoaded.current) return; // Skip if already loaded

    try {
      const [allDvatResponse, allTinMasterResponse] = await Promise.all([
        GetAllDvat04({}),
        GetAllTinNumberMaster(),
      ]);

      if (allDvatResponse.status && allDvatResponse.data) {
        setAllDvatTinNumbers(
          new Set(
            allDvatResponse.data
              .map((row) => row.tinNumber)
              .filter((tin): tin is string => Boolean(tin))
              .map(normalizeTin),
          ),
        );
      } else {
        setAllDvatTinNumbers(new Set());
      }

      if (allTinMasterResponse.status && allTinMasterResponse.data) {
        setAllTinMasterTinNumbers(
          new Set(
            allTinMasterResponse.data
              .map((row) => row.tin_number)
              .filter((tin): tin is string => Boolean(tin))
              .map(normalizeTin),
          ),
        );
      } else {
        setAllTinMasterTinNumbers(new Set());
      }

      isValidationDataLoaded.current = true;
      setIsValidationDataReady(true);
    } catch (error) {
      setAllDvatTinNumbers(new Set());
      setAllTinMasterTinNumbers(new Set());
      isValidationDataLoaded.current = true;
      setIsValidationDataReady(true);
    }
  }, []);

  const canManualAcceptSale = useCallback(
    (tinNumber: string): boolean => {
      if (!tinNumber) return false;

      // Trigger lazy load if not ready (will load in background)
      if (!isValidationDataReady) {
        loadValidationDataOnDemand();
        return false; // Return false while loading
      }

      const normalizedTin = normalizeTin(tinNumber);
      const existsInDvat = allDvatTinNumbers.has(normalizedTin);
      const existsInTinMaster = allTinMasterTinNumbers.has(normalizedTin);

      // Manual accept is allowed only when TIN exists in tin_number_master
      // and does not exist in dvat04.
      return existsInTinMaster && !existsInDvat;
    },
    [
      isValidationDataReady,
      allDvatTinNumbers,
      allTinMasterTinNumbers,
      loadValidationDataOnDemand,
    ],
  );

  const handleAcceptGroupRecords = async (group: GroupedDailySale) => {
    const pendingRecords = group.records.filter((record) => !record.is_accept);

    if (pendingRecords.length === 0) {
      toast.info("No pending sale records found for this invoice.");
      return;
    }

    setIsSingleAcceptLoading(true);

    try {
      for (const record of pendingRecords) {
        let response = await AcceptSaleForPendingProcess({
          saleId: record.id,
        });

        if (
          !response.status &&
          response.message === "Seller DVAT status is not pendingprocess."
        ) {
          response = await AcceptSaleWithoutDvat({ saleId: record.id });
        }

        if (!response.status || !response.data) {
          toast.error(response.message);
          return;
        }
      }

      toast.success(`${pendingRecords.length} sale record(s) accepted.`);
      await init();
    } finally {
      setIsSingleAcceptLoading(false);
    }
  };


  const handleDeleteRestaurantLiquorItems = async (
    group: GroupedDailySale,
  ) => {
    const itemsForDelete = group.records.filter(
      (record) => !record.is_accept,
    );

    if (itemsForDelete.length === 0) {
      toast.info(
        "No items available for deletion in this group.",
      );
      return;
    }

    setItemsToDelete(itemsForDelete);
    setItemsToDeleteGroup(group);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!itemsToDeleteGroup) return;

    setIsDeleteLoading(true);
    try {
      const response = await DeleteSaleForRestaurantLiquor({
        ids: itemsToDelete.map((r) => r.id),
      });

      if (!response.status) {
        toast.error(response.message || "Failed to delete items.");
        return;
      }

      toast.success(response.message);
      setIsDeleteModalOpen(false);
      setItemsToDelete([]);
      setItemsToDeleteGroup(null);
      await init();
      handelClose(dailySale.indexOf(itemsToDeleteGroup));
    } catch (error) {
      toast.error("An error occurred while deleting items.");
    } finally {
      setIsDeleteLoading(false);
    }
  };

  const handleCancelDelete = () => {
    setIsDeleteModalOpen(false);
    setItemsToDelete([]);
    setItemsToDeleteGroup(null);
    setIsDeleteLoading(false);
  };

  const handlePayVat = async () => {
    router.push("/dashboard/payments/add-liquor-wallet-transaction");
  };

  const handlePayByWallet = () => {
    if (!selectedGroup || selectedGroup.records.length === 0 || !dvatdata)
      return;

    const totalAmount = selectedGroup.totalVatAmount;

    if (walletBalance < totalAmount - 0.01) {
      toast.error(
        `Insufficient wallet balance. Available: ₹${walletBalance.toFixed(
          2,
        )}, Required: ₹${totalAmount.toFixed(2)}`,
      );
      return;
    }

    setIsWalletConfirmModalOpen(true);
  };

  const confirmWalletPayment = async () => {
    if (!selectedGroup || selectedGroup.records.length === 0 || !dvatdata)
      return;

    const totalAmount = selectedGroup.totalVatAmount;

    setIsWalletPaymentLoading(true);
    try {
      const response = await PayByWalletLiquor({
        totalAmount: totalAmount.toFixed(2),
        invoiceNo: selectedGroup.invoice_number,
        sellerId: selectedGroup.seller_tin_number.id,
        invoiceDate: selectedGroup.invoice_date,
      });

      if (!response.status) {
        toast.error(response.message);
        return;
      }

      toast.success("Payment successful via wallet!");
      setWalletBalance(parseFloat(response.data?.new_wallet || "0"));
      setIsPaid(true);
      setIsWalletConfirmModalOpen(false);
      setTimeout(() => {
        setIsGroupModalOpen(false);
        setSelectedGroup(null);
      }, 1500);
      await init();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Payment failed. Please try again.",
      );
    } finally {
      setIsWalletPaymentLoading(false);
    }
  };

  // Initial data load when DVAT is set and dateFilter is ready (from selectedPeriod)
  // Clear data when dateFilter changes to ensure no stale data is shown
  useEffect(() => {
    if (!dvatdata?.id || !dateFilter.startDate) {
      setDailySale([]);
      setFilteredSaleSummary(DEFAULT_SALE_SUMMARY);
      return;
    }

    const loadInitialData = async () => {
      const daily_sale_response = await GetUserDailySaleFiltered({
        dvatid: dvatdata.id,
        skip: 0,
        take: pagination.take,
        searchTerm: "",
        startDate: dateFilter.startDate,
        endDate: dateFilter.endDate,
        acceptStatusFilter: "all",
      });

      if (daily_sale_response.status && daily_sale_response.data.result) {
        setPaginatin({
          skip: daily_sale_response.data.skip,
          take: daily_sale_response.data.take,
          total: daily_sale_response.data.total,
        });
        setDailySale(daily_sale_response.data.result);
        const summary = daily_sale_response.data.summary as
          | DailySaleFilteredSummary
          | undefined;
        setOverallSaleSummary(summary?.overallSummary ?? DEFAULT_SALE_SUMMARY);
        setFilteredSaleSummary(
          summary?.filteredSummary ?? DEFAULT_SALE_SUMMARY,
        );
      }
    };

    loadInitialData();
  }, [dvatdata?.id, dateFilter.startDate, dateFilter.endDate, pagination.take]);

  useEffect(() => {
    if (!dvatdata?.id) return;

    // If only one of startDate/endDate is set, wait for the user to finish
    // selecting the range before firing the request. This prevents the page
    // from refreshing as soon as the first date is picked and gives the user
    // enough time to choose the second date.
    const hasIncompleteRange =
      (dateFilter.startDate && !dateFilter.endDate) ||
      (!dateFilter.startDate && dateFilter.endDate);

    if (hasIncompleteRange) {
      return;
    }

    const timer = setTimeout(() => {
      const loadFilteredPage = async () => {
        // Clear data first to show no data for the selected period if applicable
        setDailySale([]);
        setFilteredSaleSummary(DEFAULT_SALE_SUMMARY);

        const daily_sale_response = await GetUserDailySaleFiltered({
          dvatid: dvatdata.id,
          skip: 0,
          take: pagination.take,
          searchTerm,
          startDate: dateFilter.startDate,
          endDate: dateFilter.endDate,
          acceptStatusFilter,
        });

        if (daily_sale_response.status && daily_sale_response.data.result) {
          setDailySale(daily_sale_response.data.result);
          setPaginatin((prev) => ({
            ...prev,
            skip: 0,
            total: daily_sale_response.data.total,
          }));
          const summary = daily_sale_response.data.summary as
            | DailySaleFilteredSummary
            | undefined;
          setOverallSaleSummary(
            summary?.overallSummary ?? DEFAULT_SALE_SUMMARY,
          );
          setFilteredSaleSummary(
            summary?.filteredSummary ?? DEFAULT_SALE_SUMMARY,
          );
        }
      };

      loadFilteredPage();
    }, 600);

    return () => clearTimeout(timer);
  }, [
    dvatdata?.id,
    pagination.take,
    searchTerm,
    dateFilter.startDate,
    dateFilter.endDate,
    acceptStatusFilter,
  ]);

  useEffect(() => {
    if (!selectedPeriod) {
      setDateFilter({ startDate: "", endDate: "" });
      return;
    }

    const [yearString, monthString] = selectedPeriod.split("-");
    const year = Number(yearString);
    const monthIndex = Number(monthString) - 1;
    const startDate = new Date(year, monthIndex, 1);
    const monthEndDate = new Date(year, monthIndex + 1, 0);
    const today = ServerTime().data as Date;

    // Determine the actual end date to use
    let endDate: Date;
    if (year === today.getFullYear() && monthIndex === today.getMonth()) {
      endDate = today;
    } else {
      endDate = monthEndDate;
    }

    // Format start date as is (beginning of month)
    const startDateStr = formatDateInputValue(startDate);

    // Format end date ensuring we capture the full day by adding 1 day and subtracting 1 second
    // This ensures the date range includes the entire last day of the month
    const nextDay = new Date(endDate);
    nextDay.setDate(nextDay.getDate() + 1);
    const endDateStr = formatDateInputValue(nextDay);

    setDateFilter({
      startDate: startDateStr,
      endDate: endDateStr,
    });
  }, [selectedPeriod]);

  // Refresh wallet balance and check payment status when modal opens
  useEffect(() => {
    if (!isGroupModalOpen || !dvatdata?.id || !selectedGroup) return;

    const refreshData = async () => {
      // Get fresh wallet balance
      const dvat_response = await GetUserDvat04Anx({});

      if (dvat_response.status && dvat_response.data) {
        setWalletBalance(parseFloat(dvat_response.data.wallet || "0"));
      }

      // Check if payment is already done using is_paid column from daily_sale
      if (selectedGroup.records.some((record) => record.is_paid)) {
        setIsPaid(true);
      } else {
        setIsPaid(false);
      }
    };

    refreshData();
  }, [isGroupModalOpen, dvatdata?.id, selectedGroup]);

  const onChangePageCount = async (page: number, pagesize: number) => {
    if (!dvatdata?.id) return;

    const skip = pagesize * (page - 1);
    const daily_sale_response = await GetUserDailySaleFiltered({
      dvatid: dvatdata.id,
      take: pagesize,
      skip,
      searchTerm,
      startDate: dateFilter.startDate,
      endDate: dateFilter.endDate,
      acceptStatusFilter,
    });

    if (daily_sale_response.status && daily_sale_response.data.result) {
      setDailySale(daily_sale_response.data.result);
      setPaginatin({
        skip: daily_sale_response.data.skip,
        take: daily_sale_response.data.take,
        total: daily_sale_response.data.total,
      });
      const summary = daily_sale_response.data.summary as
        | DailySaleFilteredSummary
        | undefined;
      setOverallSaleSummary(summary?.overallSummary ?? DEFAULT_SALE_SUMMARY);
      setFilteredSaleSummary(summary?.filteredSummary ?? DEFAULT_SALE_SUMMARY);
    }
  };
  const [addBox, setAddBox] = useState<boolean>(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isInvoiceNumberModalOpen, setIsInvoiceNumberModalOpen] =
    useState(false);
  const [selectedRecordsForInvoiceEdit, setSelectedRecordsForInvoiceEdit] =
    useState<any[]>([]);
  const [invoiceNumberInput, setInvoiceNumberInput] = useState("");
  const [isUpdatingInvoiceNumber, setIsUpdatingInvoiceNumber] = useState(false);

  const hasPendingAcceptableForSelectedDateRange =
    async (): Promise<boolean> => {
      if (!dvatdata) return false;

      // First, try to auto-accept eligible sales (older than 8 days)
      const autoAcceptResponse = await AutoAcceptSaleByDays({
        startDate: new Date(
          dateFilter.startDate ||
            new Date(
              (ServerTime().data as Date).setMonth(
                (ServerTime().data as Date).getMonth() - 1,
              ),
            ),
        ),
        endDate: new Date(dateFilter.endDate || (ServerTime().data as Date)),
      });

      if (autoAcceptResponse.status && autoAcceptResponse.data) {
        if (autoAcceptResponse.data.acceptedCount > 0) {
          toast.success(
            `Auto-accepted ${autoAcceptResponse.data.acceptedCount} pending sales that are older than 12 days.`,
          );
          // Reload data to reflect changes
          await init();
        }
      }

      // Then check for remaining pending sales
      const pendingResponse = await GetUserDailySaleFiltered({
        dvatid: dvatdata.id,
        skip: 0,
        take: 1,
        searchTerm: "",
        startDate: dateFilter.startDate,
        endDate: dateFilter.endDate,
        acceptStatusFilter: "pending",
      });

      if (!pendingResponse.status || !pendingResponse.data) {
        toast.error(
          pendingResponse.message ||
            "Unable to validate pending sales invoices for generation.",
        );
        return true;
      }

      return pendingResponse.data.total > 0;
    };

  const checkForEmptyInvoices = (): {
    hasEmpty: boolean;
    emptyInvoices: Array<{ invoiceNumber: string; reason: string }>;
  } => {
    const emptyInvoices: Array<{ invoiceNumber: string; reason: string }> = [];

    dailySale.forEach((group) => {
      group.records.forEach((record) => {
        const issues: string[] = [];

        // Check critical fields
        if (!record.invoice_number || record.invoice_number.trim() === "") {
          issues.push("missing invoice number");
        }
        if (!record.invoice_date) {
          issues.push("missing invoice date");
        }
        if (!record.amount || parseFloat(record.amount) <= 0) {
          issues.push("zero or missing taxable value");
        }
        if (!record.vatamount || parseFloat(record.vatamount) < 0) {
          issues.push("missing VAT amount");
        }
        if (!record.seller_tin_number) {
          issues.push("missing seller/trade information");
        }

        if (issues.length > 0) {
          emptyInvoices.push({
            invoiceNumber: record.invoice_number || "Unknown",
            reason: issues.join(", "),
          });
        }
      });
    });

    return {
      hasEmpty: emptyInvoices.length > 0,
      emptyInvoices,
    };
  };

  const [isDownloadingSaleDailyReport, setIsDownloadingSaleDailyReport] =
    useState<boolean>(false);

  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] =
    useState<boolean>(false);

  const [creditNoteBox, setCreditNoteBox] = useState<boolean>(false);
  const [creditNoteGroup, setCreditNoteGroup] =
    useState<GroupedDailySale | null>(null);
  const [debitNoteBox, setDebitNoteBox] = useState<boolean>(false);
  const [debitNoteGroup, setDebitNoteGroup] = useState<GroupedDailySale | null>(
    null,
  );
  const [isDeleteItemLoading, setIsDeleteItemLoading] =
    useState<boolean>(false);
  const [deleteItemId, setDeleteItemId] = useState<number | null>(null);

  const handleDeleteSaleItem = async (recordId: number) => {
    if (!selectedGroup) return;

    setIsDeleteItemLoading(true);
    setDeleteItemId(recordId);
    try {
      const response = await DeleteSaleItem({ id: recordId });
      if (response.status) {
        toast.success("Sale item deleted and stock reversed successfully.");
        // Refresh the modal data
        if (selectedGroup) {
          const updatedRecords = selectedGroup.records.filter(
            (r) => r.id !== recordId,
          );
          setSelectedGroup({
            ...selectedGroup,
            records: updatedRecords,
            count: updatedRecords.length,
          });
        }
        await init();
      } else {
        toast.error(response.message || "Failed to delete item.");
      }
    } catch (error) {
      toast.error("Error deleting sale item.");
      console.error(error);
    } finally {
      setIsDeleteItemLoading(false);
      setDeleteItemId(null);
    }
  };

  const handleUpdateInvoiceNumber = async () => {
    if (selectedRecordsForInvoiceEdit.length === 0) {
      toast.error("No records selected.");
      return;
    }

    if (!invoiceNumberInput || invoiceNumberInput.trim() === "") {
      toast.error("Please enter an invoice number.");
      return;
    }

    setIsUpdatingInvoiceNumber(true);

    const recordIds = selectedRecordsForInvoiceEdit.map((record) => record.id);
    const response = await UpdateInvoiceNumber({
      ids: recordIds,
      invoiceNumber: invoiceNumberInput.trim(),
    });

    if (response.status) {
      toast.success("Invoice number updated successfully.");
      setIsInvoiceNumberModalOpen(false);
      setSelectedRecordsForInvoiceEdit([]);
      setInvoiceNumberInput("");
      // Refresh data
      await init();
    } else {
      toast.error(response.message || "Failed to update invoice number.");
    }

    setIsUpdatingInvoiceNumber(false);
  };

  const openInvoiceNumberModal = (records: any[]) => {
    setSelectedRecordsForInvoiceEdit(records);
    setInvoiceNumberInput("");
    setIsInvoiceNumberModalOpen(true);
  };

  const [quantityCount, setQuantityCount] = useState("pcs");

  const onChange = ({ target: { value } }: RadioChangeEvent) => {
    setQuantityCount(value);
  };

  // 1 crate 2 pcs
  const showCrates = (quantity: number, crate_size: number): string => {
    // return "";

    const crates = Math.floor(quantity / crate_size);
    const pcs = quantity % crate_size;
    if (crates == 0) return `${pcs} Pcs`;
    if (pcs == 0) return `${crates} Crate`;
    return `${crates} Crate ${pcs} Pcs`;
  };

  const formatAmount = (value: number | string | null | undefined): string => {
    const numericValue = typeof value === "number" ? value : Number(value ?? 0);
    return Number.isFinite(numericValue)
      ? formatIndianNumber(numericValue)
      : "0";
  };

  if (isLoading)
    return (
      <div className="h-screen w-full grid place-items-center text-3xl text-gray-600 bg-gray-200">
        Loading...
      </div>
    );

  return (
    <>
      <Modal
        title="Invoice Details"
        open={isGroupModalOpen}
        onCancel={() => {
          setIsGroupModalOpen(false);
          setSelectedGroup(null);
        }}
        footer={
          selectedGroup && (
            <div className="flex justify-between items-center">
              <div>
                {dvatdata &&
                  ["RESTAURANT", "LIQUOR", "FUEL"].includes(
                    dvatdata.commodity ?? "",
                  ) &&
                  selectedGroup.records.some((record) => !record.is_accept) &&
                  selectedGroup.records.some((record) => record.is_paid) && (
                    <Button
                      type="primary"
                      danger
                      onClick={() => {
                        if (selectedGroup) {
                          handleAcceptGroupRecords(selectedGroup);
                        }
                      }}
                      loading={isSingleAcceptLoading}
                      disabled={
                        isSingleAcceptLoading ||
                        !selectedGroup.records.some(
                          (record) => !record.is_accept,
                        ) ||
                        !selectedGroup.records.some((record) => record.is_paid)
                      }
                    >
                      Accept All
                    </Button>
                  )}
              </div>
              <Button
                onClick={() => {
                  setIsGroupModalOpen(false);
                  setSelectedGroup(null);
                }}
              >
                Close
              </Button>
            </div>
          )
        }
        width={1200}
      >
        {selectedGroup && (
          <div>
            <div className="mb-4 p-3 bg-gray-50 rounded">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <p className="text-xs text-gray-600">Invoice Number</p>
                  <p className="font-semibold">
                    {selectedGroup.invoice_number}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600">Invoice Date</p>
                  <p className="font-semibold">
                    {formateDate(selectedGroup.invoice_date)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600">Purchaser</p>
                  <p className="font-semibold">
                    {selectedGroup.seller_tin_number.name_of_dealer}
                  </p>
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <Table className="border">
                <TableHeader>
                  <TableRow className="bg-gray-100">
                    <TableHead className="border text-center text-xs">
                      Sr. No.
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      Product Name
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      Item Code
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      {quantityCount == "pcs"
                        ? dvatdata?.commodity == "FUEL"
                          ? "Litres"
                          : "Qty"
                        : "Crate"}
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      Taxable Value
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      Rate of Tax
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      VAT Amount
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      Invoice Value
                    </TableHead>
                    <TableHead className="border text-center text-xs">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedGroup.records.map((record, idx) => (
                    <TableRow key={idx} className="hover:bg-gray-50">
                      <TableCell className="p-2 border text-center text-xs">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        {record.commodity_master.product_name}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        {record.commodity_master.id}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        {quantityCount == "pcs"
                          ? record.quantity
                          : showCrates(
                              record.quantity,
                              record.commodity_master.crate_size,
                            )}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        ₹{formatIndianNumber(parseFloat(record.amount))}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        {dvatdata?.compositionScheme ? "1" : record.tax_percent}
                        %
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        {formatIndianNumber(parseFloat(record.vatamount))}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        {record.amount
                          ? formatIndianNumber(
                              parseFloat(record.amount) +
                                parseFloat(record.vatamount),
                            )
                          : "0"}
                      </TableCell>
                      <TableCell className="p-2 border text-center text-xs">
                        <div className="flex flex-col gap-1">
                          {/* Delete Button - Only for specific TIN IDs */}
                          {([1, 2, 821].includes(record.seller_tin_number.id) ||
                            !record.seller_tin_number.tin_number.startsWith(
                              "26",
                            ) ||
                            !record.seller_tin_number.tin_number.startsWith(
                              "25",
                            )) &&
                            !record.is_accept &&
                            (["RESTAURENT", "LIQUOR", "FUEL"].includes(
                              dvatdata?.commodity ?? "",
                            )
                              ? true
                              : !record.is_paid) && (
                              <button
                                onClick={() => {
                                  handleDeleteSaleItem(record.id);
                                }}
                                disabled={
                                  isDeleteItemLoading &&
                                  deleteItemId === record.id
                                }
                                className="text-xs bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white py-1 px-2 rounded"
                              >
                                {isDeleteItemLoading &&
                                deleteItemId === record.id
                                  ? "Deleting..."
                                  : "Delete"}
                              </button>
                            )}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="mt-4 p-3 bg-gray-50 rounded">
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <p className="text-xs text-gray-600">Total Taxable Value</p>
                  <p className="font-semibold">
                    {formatIndianNumber(selectedGroup.totalTaxableValue)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600">Total VAT Amount</p>
                  <p className="font-semibold">
                    {formatIndianNumber(selectedGroup.totalVatAmount)}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-600">Total Invoice Value</p>
                  <p className="font-semibold">
                    {formatIndianNumber(selectedGroup.totalInvoiceValue)}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {selectedGroup &&
          !["RESTAURENT", "LIQUOR", "FUEL"].includes(
            dvatdata?.commodity ?? "",
          ) && (
            <PaymentButtons
              isPaid={isPaid}
              isWalletPaymentLoading={isWalletPaymentLoading}
              walletBalance={walletBalance}
              selectedGroup={selectedGroup}
              onPayByWallet={handlePayByWallet}
              onPayOnline={handlePayVat}
              onAddItem={() => setIsDrawerOpen(true)}
            />
          )}
      </Modal>

      <WalletPaymentModal
        isOpen={isWalletConfirmModalOpen}
        isLoading={isWalletPaymentLoading}
        walletBalance={walletBalance}
        selectedGroup={selectedGroup}
        onConfirm={confirmWalletPayment}
        onCancel={() => setIsWalletConfirmModalOpen(false)}
      />

      <PostPaymentAddItemDrawer
        isOpen={isDrawerOpen}
        selectedGroup={selectedGroup}
        walletBalance={walletBalance}
        dvatData={dvatdata ?? null}
        onClose={() => setIsDrawerOpen(false)}
        onSuccess={async () => {
          await init();
          await refreshSelectedGroupModal();
        }}
      />

      {dvatdata && (
        <ConvertToDvat31
          dvatdata={dvatdata}
          dateFilter={dateFilter}
          dailySale={dailySale}
          isModalOpen={isModalOpen}
          setIsModalOpen={setIsModalOpen}
        />
      )}

      <Modal
        title="Fill Invoice Number"
        open={isInvoiceNumberModalOpen}
        onCancel={() => {
          setIsInvoiceNumberModalOpen(false);
          setSelectedRecordsForInvoiceEdit([]);
          setInvoiceNumberInput("");
        }}
        onOk={handleUpdateInvoiceNumber}
        okText="Update"
        okButtonProps={{ loading: isUpdatingInvoiceNumber }}
        cancelButtonProps={{ disabled: isUpdatingInvoiceNumber }}
      >
        <div className="space-y-4 py-2">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Invoice Number
            </label>
            <input
              type="text"
              value={invoiceNumberInput}
              onChange={(e) => setInvoiceNumberInput(e.target.value)}
              placeholder="Enter invoice number"
              disabled={isUpdatingInvoiceNumber}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleUpdateInvoiceNumber();
                }
              }}
            />
          </div>
          {selectedRecordsForInvoiceEdit.length > 0 && (
            <div className="bg-blue-50 border border-blue-200 rounded p-3">
              <p className="text-xs text-blue-800 font-semibold mb-2">
                📋 Records to be updated: {selectedRecordsForInvoiceEdit.length}
              </p>
              <div className="max-h-40 overflow-y-auto space-y-1">
                {selectedRecordsForInvoiceEdit.map((record, idx) => (
                  <div
                    key={idx}
                    className="text-xs text-blue-700 pb-1 border-b border-blue-100 last:border-0"
                  >
                    <p>
                      <strong>#{idx + 1}</strong> - Invoice:{" "}
                      {record.invoice_number || "Empty"} | Trade:{" "}
                      {record.seller_tin_number?.name_of_dealer}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </Modal>

      <Drawer
        placement="right"
        closeIcon={null}
        onClose={() => {
          setAddBox(false);
        }}
        open={addBox}
        size="large"
      >
        <div className="mb-3 pb-2 border-b">
          <h2 className="text-sm font-medium text-gray-900">Sale Invoice</h2>
        </div>
        <DailySaleProvider setAddBox={setAddBox} init={init} />
      </Drawer>
      <Drawer
        placement="right"
        closeIcon={null}
        onClose={() => {
          setCreditNoteBox(false);
          setCreditNoteGroup(null);
        }}
        open={creditNoteBox}
        size="large"
      >
        <div className="mb-3 pb-2 border-b">
          <h2 className="text-sm font-medium text-gray-900">
            Sale Credit Note
          </h2>
        </div>
        {creditNoteGroup && dvatdata && (
          <CreditNoteDrawer
            group={creditNoteGroup}
            dvat04Id={dvatdata.id}
            setOpen={setCreditNoteBox}
            init={init}
          />
        )}
      </Drawer>
      <Drawer
        placement="right"
        closeIcon={null}
        onClose={() => {
          setDebitNoteBox(false);
          setDebitNoteGroup(null);
        }}
        open={debitNoteBox}
        size="large"
      >
        <div className="mb-3 pb-2 border-b">
          <h2 className="text-sm font-medium text-gray-900">Sale Debit Note</h2>
        </div>
        {debitNoteGroup && dvatdata && (
          <DebitNoteDrawer
            group={debitNoteGroup}
            dvat04Id={dvatdata.id}
            setOpen={setDebitNoteBox}
            init={init}
          />
        )}
      </Drawer>
      <main className="p-3 bg-gray-50">
        <div className="max-w-7xl mx-auto">
          <div className="bg-white border border-gray-200 p-3 rounded-lg shadow-sm mb-3">
            <div className="flex flex-col lg:flex-row gap-3 items-start lg:items-center">
              <div>
                <h1 className="text-lg font-medium text-gray-900">
                  Daily Sale
                </h1>
              </div>
              <div className="grow"></div>

              {/* {(dvatdata?.commodity === "OIDC" ||
                [84, 542, 93].includes(dvatdata?.id ?? 0)) && (
                <Button
                  size="small"
                  type="default"
                  onClick={handleNavigateTallySale}
                >
                  Tally Sale
                </Button>
              )} */}
              <Button
                size="small"
                type="default"
                onClick={handleNavigateGeneratedInvoices}
              >
                Generated Invoices
              </Button>

              <div className="flex flex-wrap gap-2 items-center">
                {dvatdata?.commodity != "FUEL" && (
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-gray-600">View:</span>
                    <Radio.Group
                      size="small"
                      onChange={onChange}
                      value={quantityCount}
                      optionType="button"
                    >
                      <Radio.Button value="pcs">Pcs</Radio.Button>
                      <Radio.Button value="crate">Crate</Radio.Button>
                    </Radio.Group>
                  </div>
                )}

                <Popover
                  trigger={["click"]}
                  placement="bottomRight"
                  open={toolbarActionsOpen}
                  onOpenChange={setToolbarActionsOpen}
                  content={
                    <div className="w-48 space-y-3">
                      <div>
                        <p className="px-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
                          Sale Actions
                        </p>
                        <div className="mt-2 flex flex-col gap-2">
                          {dailySale.length > 0 && (
                            <Button
                              size="small"
                              block
                              type="default"
                              onClick={async () => {
                                setToolbarActionsOpen(false);

                                // check all is_paid column should be true
                                // if (dailySale.some((sale) => !sale.is_paid)) {
                                // if (dailySale.some((sale) => !sale.is_paid)) {
                                //   toast.error(
                                //     "All sale invoices should be paid before generating DVAT 31/31 A.",
                                //   );
                                //   return;
                                // }

                                for (const sale of dailySale) {
                                  if (
                                    !sale.records.every(
                                      (record) => record.is_paid,
                                    )
                                  ) {
                                    toast.error(
                                      "All sale invoices should be paid before generating DVAT 31/31 A.",
                                    );
                                    return;
                                  }
                                }

                                const hasPendingInSelectedRange =
                                  await hasPendingAcceptableForSelectedDateRange();

                                if (hasPendingInSelectedRange) {
                                  toast.error(
                                    "All sale invoices should be accepted by buyer for the selected date range before generating DVAT 31/31 A.",
                                  );
                                  return;
                                }

                                // Check for empty invoices
                                const emptyCheck = checkForEmptyInvoices();
                                if (emptyCheck.hasEmpty) {
                                  const emptyList = emptyCheck.emptyInvoices
                                    .map(
                                      (inv) =>
                                        `• Invoice ${inv.invoiceNumber}: ${inv.reason}`,
                                    )
                                    .join("\n");
                                  toast.error(
                                    `❌ Cannot generate DVAT 31/31 A - The following invoices are incomplete:\n\n${emptyList}\n\nPlease fill in or correct these invoices before proceeding.`,
                                    {
                                      autoClose: false,
                                    },
                                  );
                                  return;
                                }

                                setIsModalOpen(true);
                              }}
                            >
                              Generate DVAT 31/31 A
                            </Button>
                          )}

                          <DownloadSaleSample
                            commodity={dvatdata?.commodity ?? "OTHER"}
                            setToolbarActionsOpen={setToolbarActionsOpen}
                          />
                          <SaleBulkUpload
                            setToolbarActionsOpen={setToolbarActionsOpen}
                            filedReturnPeriods={filedReturnPeriods}
                            onUploadComplete={init}
                          />

                          {dvatdata && (
                            <SaleBulkDelete
                              dvatdata={dvatdata}
                              setToolbarActionsOpen={setToolbarActionsOpen}
                              isBulkDeleteModalOpen={isBulkDeleteModalOpen}
                              setIsBulkDeleteModalOpen={
                                setIsBulkDeleteModalOpen
                              }
                            />
                          )}

                          <Button
                            size="small"
                            block
                            type="primary"
                            onClick={() => {
                              setToolbarActionsOpen(false);
                              setAddBox(true);
                            }}
                          >
                            Add
                          </Button>
                        </div>
                      </div>
                    </div>
                  }
                >
                  <Button
                    size="small"
                    type="default"
                    icon={<AntDesignMenuOutlined />}
                    className="border-gray-300 text-[#172e57] hover:border-blue-500 hover:text-blue-600"
                  >
                    Actions
                  </Button>
                </Popover>
              </div>
            </div>
          </div>
          {/* Statistics Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
            <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
              <p className="text-xs text-gray-600 mb-1">Total Invoices</p>
              <p className="text-lg font-medium text-gray-900">
                {cardSummary.totalInvoices}
              </p>
            </div>
            <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
              <p className="text-xs text-gray-600 mb-1">Total Taxable Value</p>
              <p className="text-lg font-medium text-gray-900">
                {formatAmount(cardSummary.totalTaxableValue)}
              </p>
            </div>
            <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
              <p className="text-xs text-gray-600 mb-1">Total Tax</p>
              <p className="text-lg font-medium text-gray-900">
                {formatIndianNumber(cardSummary.totalVatAmount)}
              </p>
            </div>
            <div className="bg-white p-3 rounded shadow-sm border border-gray-200">
              <p className="text-xs text-gray-600 mb-1">Total Sale Price</p>
              <p className="text-lg font-medium text-gray-900">
                {formatAmount(cardSummary.totalInvoiceValue)}
              </p>
            </div>
          </div>

          <div className="bg-white rounded shadow-sm border p-3">
            {/* Search, and Filter Controls */}
            <div className="mb-4 space-y-3">
              <div className="flex gap-3 items-end">
                <div className="xl:col-span-2">
                  <label className="text-xs font-medium text-gray-700 mb-1 block">
                    Search
                  </label>
                  <Input
                    size="small"
                    placeholder="Invoice, TIN, dealer name..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>

                <div>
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
                      const startDate = new Date(2026, 3, 1); // April 2026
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

                <div>
                  <label className="text-xs font-medium text-gray-700 mb-1 block">
                    Accept Status
                  </label>
                  <Select
                    size="small"
                    className="w-80"
                    value={acceptStatusFilter}
                    onChange={(value) => setAcceptStatusFilter(value as any)}
                    options={[
                      { label: "All", value: "all" },
                      { label: "Pending", value: "pending" },
                      { label: "Accepted", value: "accepted" },
                    ]}
                  />
                </div>
                <div className="grow"></div>

                <div className="flex gap-2">
                  {(searchTerm || selectedPeriod) && (
                    <Button
                      size="small"
                      type="default"
                      onClick={() => {
                        setSearchTerm("");
                        setSelectedPeriod("");
                        setDateFilter({ startDate: "", endDate: "" });
                        setAcceptStatusFilter("all");
                      }}
                    >
                      Clear Filters
                    </Button>
                  )}
                  {!selectedPeriod ? (
                    <Button
                      size="small"
                      type="primary"
                      onClick={() => downloadDailySaleReport()}
                      loading={isDownloadingSaleDailyReport}
                      disabled={
                        dailySale.length === 0 || isDownloadingSaleDailyReport
                      }
                    >
                      📥 Download Excel (All Pages)
                    </Button>
                  ) : (
                    <Button
                      size="small"
                      type="default"
                      onClick={() => downloadDailySaleReport()}
                      loading={isDownloadingSaleDailyReport}
                      disabled={
                        dailySale.length === 0 || isDownloadingSaleDailyReport
                      }
                    >
                      📥 Download Excel (Select Month)
                    </Button>
                  )}
                </div>
              </div>
            </div>

            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50 border-b">
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Count
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Invoice no.
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Invoice Date
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Trade Name
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      TIN Number
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Taxable Value
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      VAT Amount
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Invoice value (₹)
                    </TableHead>
                    <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                      Actions
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dailySale.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-8">
                        <p className="text-gray-500 text-sm">
                          No sale records match your filters.
                        </p>
                      </TableCell>
                    </TableRow>
                  ) : (
                    dailySale.map((group: GroupedDailySale, index: number) => (
                      <TableRow
                        key={index}
                        className={
                          group.records.some((record) => record.is_paid)
                            ? "border-b bg-green-50 hover:bg-green-100"
                            : "border-b bg-red-50 hover:bg-red-100"
                        }
                      >
                        <TableCell className="p-2 text-center text-xs">
                          <button
                            onClick={() => {
                              setSelectedGroup(group);
                              setIsGroupModalOpen(true);
                            }}
                            className="text-blue-600 hover:text-blue-800 underline"
                          >
                            {group.count} items
                          </button>
                          {/* {group.count > 1 ? <></> : <span>{group.count}</span>} */}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {group.invoice_number}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {formateDate(group.invoice_date)}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {group.seller_tin_number.name_of_dealer}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {group.seller_tin_number.tin_number}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {formatIndianNumber(group.totalTaxableValue)}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {formatIndianNumber(group.totalVatAmount)}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          {formatIndianNumber(group.totalInvoiceValue)}
                        </TableCell>
                        <TableCell className="p-2 text-center text-xs">
                          <Popover
                            content={
                              <div className="flex flex-col gap-2">
                                {canManualAcceptSale(
                                  group.seller_tin_number.tin_number,
                                ) &&
                                  group.records.some(
                                    (record) => !record.is_accept,
                                  ) && (
                                    <button
                                      onClick={async () => {
                                        await handleAcceptGroupRecords(group);
                                        handelClose(index);
                                      }}
                                      disabled={isSingleAcceptLoading}
                                      className="text-sm bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-white py-1 px-3 rounded"
                                    >
                                      {isSingleAcceptLoading
                                        ? "Accepting..."
                                        : "Accept"}
                                    </button>
                                  )}
                                {!group.records[0].is_accept && (
                                  <button
                                    onClick={() => {
                                      if (group.count === 1) {
                                        route.push(
                                          `/dashboard/stock/edit_sale/${encryptURLData(
                                            group.records[0].id.toString(),
                                          )}`,
                                        );
                                      } else {
                                        toast.info(
                                          "Please select a specific record from Show More",
                                        );
                                      }
                                      handelClose(index);
                                    }}
                                    className="text-sm bg-white border hover:border-blue-500 hover:text-blue-600 text-gray-700 py-1 px-3 rounded"
                                  >
                                    Update
                                  </button>
                                )}

                                {!group.records[0].invoice_number ||
                                group.records[0].invoice_number.trim() ===
                                  "" ? (
                                  <button
                                    onClick={() => {
                                      openInvoiceNumberModal(group.records);
                                      handelClose(index);
                                    }}
                                    className="text-sm bg-white border hover:border-purple-500 hover:text-purple-600 text-gray-700 py-1 px-3 rounded"
                                  >
                                    Fill Invoice No.
                                  </button>
                                ) : null}

                                {(dvatdata?.commodity === "RESTAURANT" ||
                                  dvatdata?.commodity === "LIQUOR") &&
                                  group.records.some(
                                    (record) => !record.is_accept,
                                  ) && (
                                  <button
                                    onClick={async () => {
                                      await handleDeleteRestaurantLiquorItems(
                                        group,
                                      );
                                    }}
                                    disabled={isDeleteLoading}
                                    className="text-sm bg-red-500 hover:bg-red-600 disabled:opacity-50 text-white py-1 px-3 rounded"
                                  >
                                    {isDeleteLoading ? "Deleting..." : "Delete"}
                                  </button>
                                )}
                              </div>
                            }
                            title="Actions"
                            trigger="click"
                            open={!!openPopovers[index]}
                            onOpenChange={(newOpen) =>
                              handleOpenChange(newOpen, index)
                            }
                          >
                            <button className="text-sm bg-white border hover:border-blue-500 hover:text-blue-500 text-[#172e57] py-1 px-4">
                              Actions
                            </button>
                          </Popover>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            {/* Pagination */}
            <div className="px-3 py-2 border-t bg-gray-50">
              <div className="lg:hidden">
                <Pagination
                  align="center"
                  current={Math.floor(pagination.skip / pagination.take) + 1}
                  pageSize={pagination.take}
                  onChange={onChangePageCount}
                  showSizeChanger
                  total={pagination.total}
                  showTotal={(total: number) => `Total ${total} items`}
                />
              </div>
              <div className="hidden lg:block">
                <Pagination
                  showQuickJumper
                  align="center"
                  current={Math.floor(pagination.skip / pagination.take) + 1}
                  pageSize={pagination.take}
                  onChange={onChangePageCount}
                  showSizeChanger
                  pageSizeOptions={[2, 5, 10, 20, 25, 50, 100]}
                  total={pagination.total}
                  responsive={true}
                  showTotal={(total: number, range: number[]) =>
                    `${range[0]}-${range[1]} of ${total} items`
                  }
                />
              </div>
            </div>
          </div>
        </div>
      </main>

      <Modal
        title="Delete Sale Items"
        open={isDeleteModalOpen}
        onOk={handleConfirmDelete}
        onCancel={handleCancelDelete}
        loading={isDeleteLoading}
        okText="Delete"
        cancelText="Cancel"
        okButtonProps={{ danger: true }}
      >
        <p>
          Are you sure you want to delete {itemsToDelete.length} item(s)? This
          action cannot be undone.
        </p>
      </Modal>
    </>
  );
};

export default DocumentWiseDetails;
