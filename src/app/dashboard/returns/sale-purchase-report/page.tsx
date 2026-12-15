"use client";

import { formateDate } from "@/utils/methods";
import getSalePurchaseReport from "@/action/report/getsalepurchasereport";
import { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { Table, Button, Spin, Input, Tabs, Card } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { TabsProps } from "antd/es/tabs";
import { ArrowLeftOutlined } from "@ant-design/icons";
import { useRouter } from "next/navigation";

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
  const [saleLoading, setSaleLoading] = useState<boolean>(false);
  const [purchaseLoading, setPurchaseLoading] = useState<boolean>(false);
  const [dataFetched, setDataFetched] = useState<boolean>(false);

  // Sale filters
  const [searchSaleInvoice, setSearchSaleInvoice] = useState<string>("");
  const [searchSaleSeller, setSearchSaleSeller] = useState<string>("");

  // Purchase filters
  const [searchPurchaseInvoice, setSearchPurchaseInvoice] = useState<string>("");
  const [searchPurchaseSeller, setSearchPurchaseSeller] = useState<string>("");

  // Load data once on component mount
  useEffect(() => {
    const fetchData = async () => {
      try {
        setLoading(true);
        const response = await getSalePurchaseReport();

        if (!response.status || !response.data) {
          toast.info(response.message || "No data found");
          setSaleData([]);
          setPurchaseData([]);
          setDataFetched(true);
          return;
        }

        setSaleData(response.data.sale);
        setPurchaseData(response.data.purchase);
        setDataFetched(true);
      } catch (error) {
        console.error("Error fetching data:", error);
        toast.error("Failed to load sale purchase report");
        setSaleData([]);
        setPurchaseData([]);
        setDataFetched(true);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, []);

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
      width: 110,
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
      width: 110,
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

  // Sale Tab Content
  const SaleTabContent = () => (
    <div className="space-y-2">
      {/* Filter Section */}
      <Card className="border-0 shadow-sm !p-2">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Invoice Number
            </label>
            <Input
              placeholder="Search..."
              value={searchSaleInvoice}
              onChange={(e) => setSearchSaleInvoice(e.target.value)}
              allowClear
              size="small"
              style={{ padding: "2px 8px", height: "28px", fontSize: "12px" }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Seller Name
            </label>
            <Input
              placeholder="Search..."
              value={searchSaleSeller}
              onChange={(e) => setSearchSaleSeller(e.target.value)}
              allowClear
              size="small"
              style={{ padding: "2px 8px", height: "28px", fontSize: "12px" }}
            />
          </div>
        </div>
      </Card>

      {/* Stats Section */}
      {saleData.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center">
              <p className="text-xs text-gray-600 mb-1">Total Records</p>
              <p className="text-lg font-bold text-blue-600">{saleData.length}</p>
            </div>
          </Card>
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center">
              <p className="text-xs text-gray-600 mb-1">Total Quantity</p>
              <p className="text-lg font-bold text-green-600">
                {saleData.reduce((sum, item) => sum + item.quantity, 0)}
              </p>
            </div>
          </Card>
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center">
              <p className="text-xs text-gray-600 mb-1">Total Amount</p>
              <p className="text-lg font-bold text-purple-600">
                ₹ {formatIndianNumber(
                  saleData.reduce((sum, item) => sum + parseFloat(item.amount || "0"), 0)
                )}
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* Table Section */}
      {saleData.length > 0 ? (
        <Card className="border-0 shadow-sm !p-2">
          <div className="overflow-x-auto text-xs">
            <Table
              columns={saleColumns}
              dataSource={filteredSaleData}
              pagination={{ pageSize: 15, showSizeChanger: false, size: "small" }}
              scroll={{ x: 1200 }}
              size="small"
              bordered
              loading={saleLoading}
            />
          </div>
        </Card>
      ) : (
        <Card className="border-0 shadow-sm !p-2">
          <div className="text-center py-2">
            <p className="text-xs text-gray-500">No sale records found</p>
          </div>
        </Card>
      )}
    </div>
  );

  // Purchase Tab Content
  const PurchaseTabContent = () => (
    <div className="space-y-2">
      {/* Filter Section */}
      <Card className="border-0 shadow-sm !p-2">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Invoice Number
            </label>
            <Input
              placeholder="Search..."
              value={searchPurchaseInvoice}
              onChange={(e) => setSearchPurchaseInvoice(e.target.value)}
              allowClear
              size="small"
              style={{ padding: "2px 8px", height: "28px", fontSize: "12px" }}
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">
              Seller Name
            </label>
            <Input
              placeholder="Search..."
              value={searchPurchaseSeller}
              onChange={(e) => setSearchPurchaseSeller(e.target.value)}
              allowClear
              size="small"
              style={{ padding: "2px 8px", height: "28px", fontSize: "12px" }}
            />
          </div>
        </div>
      </Card>

      {/* Stats Section */}
      {purchaseData.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center">
              <p className="text-xs text-gray-600 mb-1">Total Records</p>
              <p className="text-lg font-bold text-blue-600">{purchaseData.length}</p>
            </div>
          </Card>
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center">
              <p className="text-xs text-gray-600 mb-1">Total Quantity</p>
              <p className="text-lg font-bold text-green-600">
                {purchaseData.reduce((sum, item) => sum + item.quantity, 0)}
              </p>
            </div>
          </Card>
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center">
              <p className="text-xs text-gray-600 mb-1">Total Amount</p>
              <p className="text-lg font-bold text-purple-600">
                ₹ {formatIndianNumber(
                  purchaseData.reduce((sum, item) => sum + parseFloat(item.amount || "0"), 0)
                )}
              </p>
            </div>
          </Card>
        </div>
      )}

      {/* Table Section */}
      {purchaseData.length > 0 ? (
        <Card className="border-0 shadow-sm !p-2">
          <div className="overflow-x-auto text-xs">
            <Table
              columns={purchaseColumns}
              dataSource={filteredPurchaseData}
              pagination={{ pageSize: 15, showSizeChanger: false, size: "small" }}
              scroll={{ x: 1200 }}
              size="small"
              bordered
              loading={purchaseLoading}
            />
          </div>
        </Card>
      ) : (
        <Card className="border-0 shadow-sm !p-2">
          <div className="text-center py-2">
            <p className="text-xs text-gray-500">No purchase records found</p>
          </div>
        </Card>
      )}
    </div>
  );

  const tabItems: TabsProps["items"] = [
    {
      key: "sale",
      label: (
        <span>
          <span className="font-medium">Sale Report</span>
          {saleData.length > 0 && (
            <span className="ml-2 bg-blue-100 text-blue-700 px-2 py-1 rounded text-xs">
              {saleData.length}
            </span>
          )}
        </span>
      ),
      children: <SaleTabContent />,
    },
    {
      key: "purchase",
      label: (
        <span>
          <span className="font-medium">Purchase Report</span>
          {purchaseData.length > 0 && (
            <span className="ml-2 bg-green-100 text-green-700 px-2 py-1 rounded text-xs">
              {purchaseData.length}
            </span>
          )}
        </span>
      ),
      children: <PurchaseTabContent />,
    },
  ];

  return (
    <div className="min-h-screen bg-gray-50 py-2 md:py-3">
      <div className="max-w-7xl mx-auto px-3 md:px-4 space-y-3">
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
          <Card className="border-0 shadow-sm !p-2">
            <div className="flex justify-center items-center py-3">
              <Spin size="small" tip="Loading..." />
            </div>
          </Card>
        ) : !dataFetched || (saleData.length === 0 && purchaseData.length === 0) ? (
          <Card className="border-0 shadow-sm !p-2">
            <div className="text-center py-2">
              <p className="text-gray-500 text-xs">
                No sale or purchase records found
              </p>
            </div>
          </Card>
        ) : (
          /* Tabs Section */
          <Card className="border-0 shadow-sm !p-2">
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
    </div>
  );
};

export default SalePurchaseReportPage;
