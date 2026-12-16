"use client";

import { formateDate } from "@/utils/methods";
import getSaleReport from "@/action/report/getsalereport";
import getPurchaseReport from "@/action/report/getpurchasereport";
import { useEffect, useState, useMemo } from "react";
import { toast } from "react-toastify";
import { Button, Spin, Input, Tabs, Card, Select, Modal, Switch } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { TabsProps } from "antd/es/tabs";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";
import {
  Table as UITable,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

interface SaleData {
  id: number;
  invoice_number: string;
  invoice_date: Date;
  seller_tin: string;
  seller_name: string;
  commodity: string;
  quantity: number;
  amount: string;
  vat_amount: string;
  total_amount: string;
  is_local: boolean;
}

interface PurchaseData {
  id: number;
  invoice_number: string;
  invoice_date: Date;
  seller_tin: string;
  seller_name: string;
  commodity: string;
  quantity: number;
  amount: string;
  vat_amount: string;
  total_amount: string;
  is_local: boolean;
}

interface GroupedSaleData {
  invoice_number: string;
  invoice_date: Date;
  seller_tin: string;
  seller_name: string;
  records: SaleData[];
  count: number;
  totalQuantity: number;
  totalAmount: number;
  totalVatAmount: number;
  totalInvoiceValue: number;
}

interface GroupedPurchaseData {
  invoice_number: string;
  invoice_date: Date;
  seller_tin: string;
  seller_name: string;
  records: PurchaseData[];
  count: number;
  totalQuantity: number;
  totalAmount: number;
  totalVatAmount: number;
  totalInvoiceValue: number;
}

const formatIndianNumber = (value: string | number | null | undefined) => {
  const numericValue =
    typeof value === "number"
      ? value
      : parseFloat((value ?? "0").toString().replaceAll(",", "")) || 0;

  return numericValue.toLocaleString("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
};

const SalePurchaseReportPage = () => {
  const router = useRouter();
  const [loading, setLoading] = useState<boolean>(true);
  const [saleData, setSaleData] = useState<SaleData[]>([]);
  const [purchaseData, setPurchaseData] = useState<PurchaseData[]>([]);
  const [dataFetched, setDataFetched] = useState<boolean>(false);
  const [saleLoading, setSaleLoading] = useState<boolean>(false);
  const [purchaseLoading, setPurchaseLoading] = useState<boolean>(false);
  
  // Filter loading states
  const [saleFilterLoading, setSaleFilterLoading] = useState<boolean>(false);
  const [purchaseFilterLoading, setPurchaseFilterLoading] = useState<boolean>(false);

  // Modal and selection states
  const [isSaleDetailsModalOpen, setIsSaleDetailsModalOpen] =
    useState<boolean>(false);
  const [isPurchaseDetailsModalOpen, setIsPurchaseDetailsModalOpen] =
    useState<boolean>(false);
  const [selectedSaleGroup, setSelectedSaleGroup] =
    useState<GroupedSaleData | null>(null);
  const [selectedPurchaseGroup, setSelectedPurchaseGroup] =
    useState<GroupedPurchaseData | null>(null);

  // Month and Year filters
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState<number>(
    now.getMonth() + 1,
  ); // 1-12
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());

  // Inter-state filters
  const [saleInterState, setSaleInterState] = useState<boolean>(false);
  const [purchaseInterState, setPurchaseInterState] = useState<boolean>(false);

  // Sale filters
  const [searchSaleInvoice, setSearchSaleInvoice] = useState<string>("");
  const [searchSaleSeller, setSearchSaleSeller] = useState<string>("");

  // Purchase filters
  const [searchPurchaseInvoice, setSearchPurchaseInvoice] =
    useState<string>("");
  const [searchPurchaseSeller, setSearchPurchaseSeller] = useState<string>("");

  // Load data based on selected month and year
  useEffect(() => {
    const fetchSaleData = async () => {
      try {
        setSaleLoading(true);
        const response = await getSaleReport(selectedMonth, selectedYear);

        if (!response.status || !response.data) {
          setSaleData([]);
          return;
        }

        setSaleData(response.data);
      } catch (error) {
        console.error("Error fetching sale data:", error);
        toast.error("Failed to load sale report");
        setSaleData([]);
      } finally {
        setSaleLoading(false);
      }
    };

    fetchSaleData();
  }, [selectedMonth, selectedYear]);

  // Load purchase data based on selected month and year
  useEffect(() => {
    const fetchPurchaseData = async () => {
      try {
        setPurchaseLoading(true);
        const response = await getPurchaseReport(selectedMonth, selectedYear);

        if (!response.status || !response.data) {
          setPurchaseData([]);
          setDataFetched(true);
          return;
        }

        setPurchaseData(response.data);
        setDataFetched(true);
      } catch (error) {
        console.error("Error fetching purchase data:", error);
        toast.error("Failed to load purchase report");
        setPurchaseData([]);
        setDataFetched(true);
      } finally {
        setPurchaseLoading(false);
        setLoading(false);
      }
    };

    fetchPurchaseData();
  }, [selectedMonth, selectedYear]);

  // Handle sale filter loading
  useEffect(() => {
    setSaleFilterLoading(true);
    const timer = setTimeout(() => {
      setSaleFilterLoading(false);
    }, 300); // Small delay to show loading state
    return () => clearTimeout(timer);
  }, [searchSaleInvoice, searchSaleSeller, saleInterState]);

  // Handle purchase filter loading
  useEffect(() => {
    setPurchaseFilterLoading(true);
    const timer = setTimeout(() => {
      setPurchaseFilterLoading(false);
    }, 300); // Small delay to show loading state
    return () => clearTimeout(timer);
  }, [searchPurchaseInvoice, searchPurchaseSeller, purchaseInterState]);

  // Filter and format sale data for table
  const filteredSaleData = saleData
    .filter((item) => {
      const matchInvoice = item.invoice_number
        .toLowerCase()
        .includes(searchSaleInvoice.toLowerCase());
      const matchSeller = item.seller_name
        .toLowerCase()
        .includes(searchSaleSeller.toLowerCase());
      return matchInvoice && matchSeller;
    })
    .map((item, index) => ({
      key: item.id,
      serialNo: index + 1,
      invoice_number: item.invoice_number,
      invoice_date: formateDate(item.invoice_date),
      seller_tin: item.seller_tin,
      seller_name: item.seller_name,
      commodity: item.commodity,
      quantity: item.quantity,
      amount: formatIndianNumber(item.amount),
      vat_amount: formatIndianNumber(item.vat_amount),
      total_amount: formatIndianNumber(item.total_amount),
    }));

  // Filter and format purchase data for table
  const filteredPurchaseData = purchaseData
    .filter((item) => {
      const matchInvoice = item.invoice_number
        .toLowerCase()
        .includes(searchPurchaseInvoice.toLowerCase());
      const matchSeller = item.seller_name
        .toLowerCase()
        .includes(searchPurchaseSeller.toLowerCase());
      return matchInvoice && matchSeller;
    })
    .map((item, index) => ({
      key: item.id,
      serialNo: index + 1,
      invoice_number: item.invoice_number,
      invoice_date: formateDate(item.invoice_date),
      seller_tin: item.seller_tin,
      seller_name: item.seller_name,
      commodity: item.commodity,
      quantity: item.quantity,
      amount: formatIndianNumber(item.amount),
      vat_amount: formatIndianNumber(item.vat_amount),
      total_amount: formatIndianNumber(item.total_amount),
    }));

  // Group sale data by invoice_number and invoice_date
  const groupedSaleData = useMemo(() => {
    const filtered = saleData.filter((item) => {
      const matchInvoice = item.invoice_number
        .toLowerCase()
        .includes(searchSaleInvoice.toLowerCase());
      const matchSeller = item.seller_name
        .toLowerCase()
        .includes(searchSaleSeller.toLowerCase());
      // Filter by inter-state: when saleInterState is true (ON), show only is_local = false; when OFF, show only is_local = true
      const matchInterState = item.is_local === !saleInterState;
      return matchInvoice && matchSeller && matchInterState;
    });

    const grouped = new Map<string, GroupedSaleData>();

    filtered.forEach((item) => {
      const key = `${item.invoice_number}_${item.invoice_date}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          invoice_number: item.invoice_number,
          invoice_date: item.invoice_date,
          seller_tin: item.seller_tin,
          seller_name: item.seller_name,
          records: [],
          count: 0,
          totalQuantity: 0,
          totalAmount: 0,
          totalVatAmount: 0,
          totalInvoiceValue: 0,
        });
      }

      const group = grouped.get(key)!;
      group.records.push(item);
      group.count += 1;
      group.totalQuantity += item.quantity;
      group.totalAmount += parseFloat(item.amount || "0");
      group.totalVatAmount += parseFloat(item.vat_amount || "0");
      group.totalInvoiceValue += parseFloat(item.total_amount || "0");
    });

    return Array.from(grouped.values()).sort(
      (a, b) =>
        new Date(b.invoice_date).getTime() - new Date(a.invoice_date).getTime(),
    );
  }, [saleData, searchSaleInvoice, searchSaleSeller, saleInterState]);

  // Group purchase data by invoice_number and invoice_date
  const groupedPurchaseData = useMemo(() => {
    const filtered = purchaseData.filter((item) => {
      const matchInvoice = item.invoice_number
        .toLowerCase()
        .includes(searchPurchaseInvoice.toLowerCase());
      const matchSeller = item.seller_name
        .toLowerCase()
        .includes(searchPurchaseSeller.toLowerCase());
      // Filter by inter-state: when purchaseInterState is true (ON), show only is_local = false; when OFF, show only is_local = true
      const matchInterState = item.is_local === !purchaseInterState;
      return matchInvoice && matchSeller && matchInterState;
    });

    const grouped = new Map<string, GroupedPurchaseData>();

    filtered.forEach((item) => {
      const key = `${item.invoice_number}_${item.invoice_date}`;

      if (!grouped.has(key)) {
        grouped.set(key, {
          invoice_number: item.invoice_number,
          invoice_date: item.invoice_date,
          seller_tin: item.seller_tin,
          seller_name: item.seller_name,
          records: [],
          count: 0,
          totalQuantity: 0,
          totalAmount: 0,
          totalVatAmount: 0,
          totalInvoiceValue: 0,
        });
      }

      const group = grouped.get(key)!;
      group.records.push(item);
      group.count += 1;
      group.totalQuantity += item.quantity;
      group.totalAmount += parseFloat(item.amount || "0");
      group.totalVatAmount += parseFloat(item.vat_amount || "0");
      group.totalInvoiceValue += parseFloat(item.total_amount || "0");
    });

    return Array.from(grouped.values()).sort(
      (a, b) =>
        new Date(b.invoice_date).getTime() - new Date(a.invoice_date).getTime(),
    );
  }, [purchaseData, searchPurchaseInvoice, searchPurchaseSeller, purchaseInterState]);

  const saleColumns: ColumnsType<any> = [
    {
      title: "S.No",
      dataIndex: "serialNo",
      key: "serialNo",
      width: 50,
      fixed: "left",
    },
    {
      title: "Invoice Number",
      dataIndex: "invoice_number",
      key: "invoice_number",
      width: 120,
      fixed: "left",
    },
    {
      title: "Invoice Date",
      dataIndex: "invoice_date",
      key: "invoice_date",
      width: 110,
    },
    {
      title: "Seller TIN",
      dataIndex: "seller_tin",
      key: "seller_tin",
      width: 100,
    },
    {
      title: "Seller Name",
      dataIndex: "seller_name",
      key: "seller_name",
      width: 140,
    },
    {
      title: "Commodity",
      dataIndex: "commodity",
      key: "commodity",
      width: 250,
    },
    {
      title: "Quantity",
      dataIndex: "quantity",
      key: "quantity",
      width: 80,
      align: "right",
    },
    {
      title: "Amount (₹)",
      dataIndex: "amount",
      key: "amount",
      width: 110,
      align: "right",
    },
    {
      title: "VAT (₹)",
      dataIndex: "vat_amount",
      key: "vat_amount",
      width: 110,
      align: "right",
    },
    {
      title: "Total (₹)",
      dataIndex: "total_amount",
      key: "total_amount",
      width: 120,
      align: "right",
    },
  ];

  const purchaseColumns: ColumnsType<any> = [
    {
      title: "S.No",
      dataIndex: "serialNo",
      key: "serialNo",
      width: 50,
      fixed: "left",
    },
    {
      title: "Invoice Number",
      dataIndex: "invoice_number",
      key: "invoice_number",
      width: 120,
      fixed: "left",
    },
    {
      title: "Invoice Date",
      dataIndex: "invoice_date",
      key: "invoice_date",
      width: 110,
    },
    {
      title: "Seller TIN",
      dataIndex: "seller_tin",
      key: "seller_tin",
      width: 100,
    },
    {
      title: "Seller Name",
      dataIndex: "seller_name",
      key: "seller_name",
      width: 140,
    },
    {
      title: "Commodity",
      dataIndex: "commodity",
      key: "commodity",
      width: 250,
    },
    {
      title: "Quantity",
      dataIndex: "quantity",
      key: "quantity",
      width: 80,
      align: "right",
    },
    {
      title: "Amount (₹)",
      dataIndex: "amount",
      key: "amount",
      width: 110,
      align: "right",
    },
    {
      title: "VAT (₹)",
      dataIndex: "vat_amount",
      key: "vat_amount",
      width: 110,
      align: "right",
    },
    {
      title: "Total (₹)",
      dataIndex: "total_amount",
      key: "total_amount",
      width: 120,
      align: "right",
    },
  ];

  // Sale Tab Content with grouped data
  const SaleTabContent = () => (
    <div className="space-y-1">
      {/* Month/Year Selection and Filters */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-1">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Month
          </label>
          <Select
            value={selectedMonth}
            onChange={(value) => setSelectedMonth(value)}
            size="small"
            style={{ width: "100%", height: "26px" }}
            options={[
              { label: "January", value: 1 },
              { label: "February", value: 2 },
              { label: "March", value: 3 },
              { label: "April", value: 4 },
              { label: "May", value: 5 },
              { label: "June", value: 6 },
              { label: "July", value: 7 },
              { label: "August", value: 8 },
              { label: "September", value: 9 },
              { label: "October", value: 10 },
              { label: "November", value: 11 },
              { label: "December", value: 12 },
            ]}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Year
          </label>
          <Select
            value={selectedYear}
            onChange={(value) => setSelectedYear(value)}
            size="small"
            style={{ width: "100%", height: "26px" }}
            options={Array.from({ length: 5 }, (_, i) => ({
              label: (now.getFullYear() - i).toString(),
              value: now.getFullYear() - i,
            }))}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Invoice Number
          </label>
          <Input
            placeholder="Search..."
            value={searchSaleInvoice}
            onChange={(e) => setSearchSaleInvoice(e.target.value)}
            allowClear
            size="small"
            style={{ padding: "2px 6px", height: "26px", fontSize: "11px" }}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Seller Name
          </label>
          <Input
            placeholder="Search..."
            value={searchSaleSeller}
            onChange={(e) => setSearchSaleSeller(e.target.value)}
            allowClear
            size="small"
            style={{ padding: "2px 6px", height: "26px", fontSize: "11px" }}
          />
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-700 h-7">
            <span>Inter-State</span>
            <Switch
              checked={saleInterState}
              onChange={(checked) => setSaleInterState(checked)}
              size="small"
            />
          </label>
        </div>
      </div>

      {/* Loading and Data Section */}
      {saleFilterLoading ? (
        <div className="flex justify-center items-center py-10">
          <Spin size="large" description="Loading..." />
        </div>
      ) : (
        <>
          {/* Stats Section */}
          {groupedSaleData.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-1 my-2">
              <div className="text-center p-2 shadow">
                <p className="text-xs text-gray-600 mb-0.5">Total Invoices</p>
                <p className="text-base font-bold text-blue-600">
                  {groupedSaleData.length}
                </p>
              </div>
              <div className="text-center p-2 shadow">
                <p className="text-xs text-gray-600 mb-0.5">Total Quantity</p>
                <p className="text-base font-bold text-green-600">
                  {groupedSaleData.reduce(
                    (sum, group) => sum + group.totalQuantity,
                    0,
                  )}
                </p>
              </div>
              <div className="text-center p-2 shadow">
                <p className="text-xs text-gray-600 mb-0.5">Total Amount</p>
                <p className="text-base font-bold text-purple-600">
                  ₹{" "}
                  {formatIndianNumber(
                    groupedSaleData.reduce(
                      (sum, group) => sum + group.totalInvoiceValue,
                      0,
                    ),
                  )}
                </p>
              </div>
            </div>
          )}

          {/* Grouped Table Section */}
          {groupedSaleData.length > 0 ? (
            <div className="overflow-x-auto text-xs">
              <UITable>
            <TableHeader>
              <TableRow className="bg-gray-50 border-b">
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Items
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Invoice No.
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
                  Quantity
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Amount (₹)
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  VAT (₹)
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Total (₹)
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupedSaleData.map((group, index) => (
                <TableRow
                  key={index}
                  className="border-b bg-blue-50 hover:bg-blue-100 cursor-pointer"
                  onClick={() => {
                    setSelectedSaleGroup(group);
                    setIsSaleDetailsModalOpen(true);
                  }}
                >
                  <TableCell className="p-2 text-center text-xs text-blue-600 hover:text-blue-800 underline font-medium">
                    {group.count} items
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {group.invoice_number}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formateDate(group.invoice_date)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {group.seller_name}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {group.seller_tin}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formatIndianNumber(group.totalQuantity)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formatIndianNumber(group.totalAmount)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formatIndianNumber(group.totalVatAmount)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs font-medium text-gray-900">
                    {formatIndianNumber(group.totalInvoiceValue)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </UITable>
        </div>
      ) : (
        <div className="text-center py-2">
          <p className="text-xs text-gray-500">No sale records found</p>
        </div>
      )}
        </>
      )}
    </div>
  );

  // Purchase Tab Content with grouped data
  const PurchaseTabContent = () => (
    <div className="space-y-1">
      {/* Month/Year Selection and Filters */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-1">
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Month
          </label>
          <Select
            value={selectedMonth}
            onChange={(value) => setSelectedMonth(value)}
            size="small"
            style={{ width: "100%", height: "26px" }}
            options={[
              { label: "January", value: 1 },
              { label: "February", value: 2 },
              { label: "March", value: 3 },
              { label: "April", value: 4 },
              { label: "May", value: 5 },
              { label: "June", value: 6 },
              { label: "July", value: 7 },
              { label: "August", value: 8 },
              { label: "September", value: 9 },
              { label: "October", value: 10 },
              { label: "November", value: 11 },
              { label: "December", value: 12 },
            ]}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Year
          </label>
          <Select
            value={selectedYear}
            onChange={(value) => setSelectedYear(value)}
            size="small"
            style={{ width: "100%", height: "26px" }}
            options={Array.from({ length: 5 }, (_, i) => ({
              label: (now.getFullYear() - i).toString(),
              value: now.getFullYear() - i,
            }))}
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Invoice Number
          </label>
          <Input
            placeholder="Search..."
            value={searchPurchaseInvoice}
            onChange={(e) => setSearchPurchaseInvoice(e.target.value)}
            allowClear
            size="small"
            style={{ padding: "2px 6px", height: "26px", fontSize: "11px" }}
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-0.5">
            Seller Name
          </label>
          <Input
            placeholder="Search..."
            value={searchPurchaseSeller}
            onChange={(e) => setSearchPurchaseSeller(e.target.value)}
            allowClear
            size="small"
            style={{ padding: "2px 6px", height: "26px", fontSize: "11px" }}
          />
        </div>
        <div className="flex items-end">
          <label className="flex items-center gap-2 text-xs font-medium text-gray-700 h-7">
            <span>Inter-State</span>
            <Switch
              checked={purchaseInterState}
              onChange={(checked) => setPurchaseInterState(checked)}
              size="small"
            />
          </label>
        </div>
      </div>

      {/* Loading and Data Section */}
      {purchaseFilterLoading ? (
        <div className="flex justify-center items-center py-10">
          <Spin size="large" description="Loading..." />
        </div>
      ) : (
        <>
          {/* Stats Section */}
          {groupedPurchaseData.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-1 my-2">
              <div className="text-center p-2 shadow">
                <p className="text-xs text-gray-600 mb-0.5">Total Invoices</p>
                <p className="text-base font-bold text-blue-600">
                  {groupedPurchaseData.length}
                </p>
              </div>
              <div className="text-center p-2 shadow">
                <p className="text-xs text-gray-600 mb-0.5">Total Quantity</p>
                <p className="text-base font-bold text-green-600">
              {groupedPurchaseData.reduce(
                (sum, group) => sum + group.totalQuantity,
                0,
              )}
            </p>
          </div>
          <div className="text-center p-2 shadow">
            <p className="text-xs text-gray-600 mb-0.5">Total Amount</p>
            <p className="text-base font-bold text-purple-600">
              ₹{" "}
              {formatIndianNumber(
                groupedPurchaseData.reduce(
                  (sum, group) => sum + group.totalInvoiceValue,
                  0,
                ),
              )}
            </p>
          </div>
        </div>
          )}

          {/* Grouped Table Section */}
          {groupedPurchaseData.length > 0 ? (
            <div className="overflow-x-auto text-xs">
              <UITable>
            <TableHeader>
              <TableRow className="bg-gray-50 border-b">
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Items
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Invoice No.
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
                  Quantity
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Amount (₹)
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  VAT (₹)
                </TableHead>
                <TableHead className="text-center p-2 font-medium text-gray-700 text-xs">
                  Total (₹)
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groupedPurchaseData.map((group, index) => (
                <TableRow
                  key={index}
                  className="border-b bg-green-50 hover:bg-green-100 cursor-pointer"
                  onClick={() => {
                    setSelectedPurchaseGroup(group);
                    setIsPurchaseDetailsModalOpen(true);
                  }}
                >
                  <TableCell className="p-2 text-center text-xs text-green-600 hover:text-green-800 underline font-medium">
                    {group.count} items
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {group.invoice_number}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formateDate(group.invoice_date)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {group.seller_name}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {group.seller_tin}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formatIndianNumber(group.totalQuantity)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formatIndianNumber(group.totalAmount)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs">
                    {formatIndianNumber(group.totalVatAmount)}
                  </TableCell>
                  <TableCell className="p-2 text-center text-xs font-medium text-gray-900">
                    {formatIndianNumber(group.totalInvoiceValue)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </UITable>
        </div>
      ) : (
        <div className="text-center py-2">
          <p className="text-xs text-gray-500">No purchase records found</p>
        </div>
      )}
        </>
      )}
    </div>
  );

  const tabItems: TabsProps["items"] = [
    {
      key: "sale",
      label: (
        <span>
          <span className="font-medium">Sale Report</span>
          {/* {saleData.length > 0 && (
            <span className="ml-2 bg-blue-100 text-blue-700 px-2 py-1 rounded text-xs">
              {saleData.length}
            </span>
          )} */}
        </span>
      ),
      children: <SaleTabContent />,
    },
    {
      key: "purchase",
      label: (
        <span>
          <span className="font-medium">Purchase Report</span>
          {/* {purchaseData.length > 0 && (
            <span className="ml-2 bg-green-100 text-green-700 px-2 py-1 rounded text-xs">
              {purchaseData.length}
            </span>
          )} */}
        </span>
      ),
      children: <PurchaseTabContent />,
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50 py-2 md:py-3">
      <div className="w-5/6 mx-auto px-3 md:px-4 space-y-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-lg font-bold text-gray-900">
              Sale & Purchase Report
            </h1>
          </div>
          <Button
            type="text"
            size="small"
            icon={<ArrowLeftOutlined />}
            onClick={() => router.back()}
            className="text-gray-600"
          >
            Back
          </Button>
        </div>

        {/* Loading State */}
        {loading ? (
          <Card className="border-0 shadow-sm">
            <div className="flex justify-center items-center py-3">
              <Spin size="small" description="Loading..." />
            </div>
          </Card>
        ) : !dataFetched ||
          (saleData.length === 0 && purchaseData.length === 0) ? (
          <Card className="border-0 shadow-sm">
            <div className="text-center py-2">
              <p className="text-gray-500 text-xs">
                No sale or purchase records found
              </p>
            </div>
          </Card>
        ) : (
          /* Tabs Section */
          <Card className="border-0 shadow-sm">
            <Tabs
              items={tabItems}
              defaultActiveKey="sale"
              size="small"
              tabBarStyle={{
                marginBottom: "8px",
                borderBottom: "1px solid #f0f0f0",
              }}
            />
          </Card>
        )}
      </div>

      {/* Sale Invoice Details Modal */}
      <Modal
        title={
          selectedSaleGroup
            ? `Sale Invoice Details - ${selectedSaleGroup.invoice_number}`
            : "Sale Invoice Details"
        }
        open={isSaleDetailsModalOpen}
        onCancel={() => setIsSaleDetailsModalOpen(false)}
        width={1000}
        footer={null}
      >
        {selectedSaleGroup && (
          <div className="space-y-4">
            {/* Invoice Header Info */}
            <div className="grid grid-cols-2 gap-4 pb-3 border-b">
              <div>
                <p className="text-xs text-gray-600">Invoice Number</p>
                <p className="text-sm font-medium">
                  {selectedSaleGroup.invoice_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Invoice Date</p>
                <p className="text-sm font-medium">
                  {formateDate(selectedSaleGroup.invoice_date)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Trade Name</p>
                <p className="text-sm font-medium">
                  {selectedSaleGroup.seller_name}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">TIN Number</p>
                <p className="text-sm font-medium">
                  {selectedSaleGroup.seller_tin}
                </p>
              </div>
            </div>

            {/* Invoice Details Table */}
            <div className="overflow-x-auto">
              <UITable>
                <TableHeader>
                  <TableRow className="bg-gray-100">
                    <TableHead className="p-2 text-xs font-medium">
                      S.No
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium">
                      Commodity
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      Quantity
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      Amount (₹)
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      VAT (₹)
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      Total (₹)
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedSaleGroup.records.map((record, index) => (
                    <TableRow key={index}>
                      <TableCell className="p-2 text-xs">{index + 1}</TableCell>
                      <TableCell className="p-2 text-xs">
                        {record.commodity}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right">
                        {formatIndianNumber(record.quantity)}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right">
                        {formatIndianNumber(record.amount)}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right">
                        {formatIndianNumber(record.vat_amount)}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right font-medium">
                        {formatIndianNumber(record.total_amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </UITable>
            </div>

            {/* Summary */}
            <div className="bg-gray-50 p-3 rounded flex justify-end gap-8">
              <div>
                <p className="text-xs text-gray-600">Total Quantity</p>
                <p className="text-sm font-bold">
                  {formatIndianNumber(selectedSaleGroup.totalQuantity)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Total Amount</p>
                <p className="text-sm font-bold">
                  ₹ {formatIndianNumber(selectedSaleGroup.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Total VAT</p>
                <p className="text-sm font-bold">
                  ₹ {formatIndianNumber(selectedSaleGroup.totalVatAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Invoice Total</p>
                <p className="text-sm font-bold text-purple-600">
                  ₹ {formatIndianNumber(selectedSaleGroup.totalInvoiceValue)}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Purchase Invoice Details Modal */}
      <Modal
        title={
          selectedPurchaseGroup
            ? `Purchase Invoice Details - ${selectedPurchaseGroup.invoice_number}`
            : "Purchase Invoice Details"
        }
        open={isPurchaseDetailsModalOpen}
        onCancel={() => setIsPurchaseDetailsModalOpen(false)}
        width={1000}
        footer={null}
      >
        {selectedPurchaseGroup && (
          <div className="space-y-4">
            {/* Invoice Header Info */}
            <div className="grid grid-cols-2 gap-4 pb-3 border-b">
              <div>
                <p className="text-xs text-gray-600">Invoice Number</p>
                <p className="text-sm font-medium">
                  {selectedPurchaseGroup.invoice_number}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Invoice Date</p>
                <p className="text-sm font-medium">
                  {formateDate(selectedPurchaseGroup.invoice_date)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Trade Name</p>
                <p className="text-sm font-medium">
                  {selectedPurchaseGroup.seller_name}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">TIN Number</p>
                <p className="text-sm font-medium">
                  {selectedPurchaseGroup.seller_tin}
                </p>
              </div>
            </div>

            {/* Invoice Details Table */}
            <div className="overflow-x-auto">
              <UITable>
                <TableHeader>
                  <TableRow className="bg-gray-100">
                    <TableHead className="p-2 text-xs font-medium">
                      S.No
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium">
                      Commodity
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      Quantity
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      Amount (₹)
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      VAT (₹)
                    </TableHead>
                    <TableHead className="p-2 text-xs font-medium text-right">
                      Total (₹)
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {selectedPurchaseGroup.records.map((record, index) => (
                    <TableRow key={index}>
                      <TableCell className="p-2 text-xs">{index + 1}</TableCell>
                      <TableCell className="p-2 text-xs">
                        {record.commodity}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right">
                        {formatIndianNumber(record.quantity)}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right">
                        {formatIndianNumber(record.amount)}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right">
                        {formatIndianNumber(record.vat_amount)}
                      </TableCell>
                      <TableCell className="p-2 text-xs text-right font-medium">
                        {formatIndianNumber(record.total_amount)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </UITable>
            </div>

            {/* Summary */}
            <div className="bg-gray-50 p-3 rounded flex justify-end gap-8">
              <div>
                <p className="text-xs text-gray-600">Total Quantity</p>
                <p className="text-sm font-bold">
                  {formatIndianNumber(selectedPurchaseGroup.totalQuantity)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Total Amount</p>
                <p className="text-sm font-bold">
                  ₹ {formatIndianNumber(selectedPurchaseGroup.totalAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Total VAT</p>
                <p className="text-sm font-bold">
                  ₹ {formatIndianNumber(selectedPurchaseGroup.totalVatAmount)}
                </p>
              </div>
              <div>
                <p className="text-xs text-gray-600">Invoice Total</p>
                <p className="text-sm font-bold text-green-600">
                  ₹{" "}
                  {formatIndianNumber(selectedPurchaseGroup.totalInvoiceValue)}
                </p>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

export default SalePurchaseReportPage;
